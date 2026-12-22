"""Cálculos de saldos, totales y análisis. Todo se expresa en la moneda principal."""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal

from sqlalchemy import BigInteger, func, select, type_coerce
from sqlalchemy.orm import Session

from ..db import MONEY_SCALE
from ..models import Categoria, Cuenta, Movimiento, Presupuesto, Recurrente
from .converter import Conversor
from .dates import VECES_POR_MES, dias_mes, mes_key, rango_mes, siguiente_fecha, sumar_meses

CERO = Decimal(0)


# ---------------------------------------------------------------- saldos
def saldos(db: Session) -> dict[int, Decimal]:
    """Saldo actual de cada cuenta, en su propia moneda."""
    res: dict[int, Decimal] = {c.id: c.saldo_inicial for c in db.scalars(select(Cuenta))}
    raw = type_coerce(Movimiento.monto, BigInteger)
    raw_dest = type_coerce(Movimiento.monto_destino, BigInteger)

    for cuenta_id, tipo, total in db.execute(
        select(Movimiento.cuenta_id, Movimiento.tipo, func.sum(raw)).group_by(Movimiento.cuenta_id, Movimiento.tipo)
    ):
        v = Decimal(total) / MONEY_SCALE
        res[cuenta_id] = res.get(cuenta_id, CERO) + (v if tipo == "ingreso" else -v)

    for cuenta_id, total in db.execute(
        select(Movimiento.cuenta_destino_id, func.sum(raw_dest))
        .where(Movimiento.tipo == "transferencia")
        .group_by(Movimiento.cuenta_destino_id)
    ):
        res[cuenta_id] = res.get(cuenta_id, CERO) + Decimal(total) / MONEY_SCALE
    return res


def patrimonio(db: Session, conv: Conversor, sal: dict[int, Decimal] | None = None) -> Decimal:
    sal = sal if sal is not None else saldos(db)
    total = CERO
    for c in db.scalars(select(Cuenta).where(Cuenta.incluir_en_total.is_(True))):
        total += conv.a_base(sal.get(c.id, CERO), c.moneda_codigo)
    return total


def valor_base(m: Movimiento, conv: Conversor, monedas: dict[int, str]) -> Decimal:
    return conv.a_base(m.monto, monedas.get(m.cuenta_id, conv.base), m.fecha)


def monedas_por_cuenta(db: Session) -> dict[int, str]:
    return dict(db.execute(select(Cuenta.id, Cuenta.moneda_codigo)).all())


# ---------------------------------------------------------------- flujos
@dataclass
class Totales:
    ingresos: Decimal = CERO
    gastos: Decimal = CERO
    gastos_recurrentes: Decimal = CERO
    por_categoria: dict[int, Decimal] = field(default_factory=lambda: defaultdict(lambda: CERO))
    por_dia: dict[date, Decimal] = field(default_factory=lambda: defaultdict(lambda: CERO))
    movimientos: int = 0

    @property
    def ahorro(self) -> Decimal:
        return self.ingresos - self.gastos


class Analizador:
    """Carga los flujos (ingresos/gastos) una sola vez y responde preguntas sobre ellos."""

    def __init__(self, db: Session, hoy: date | None = None):
        self.db = db
        self.hoy = hoy or date.today()
        self.conv = Conversor(db)
        self.monedas = monedas_por_cuenta(db)
        self.categorias = {c.id: c for c in db.scalars(select(Categoria))}
        excluidas = {c.id for c in self.categorias.values() if c.excluir_de_analisis}

        self.por_mes: dict[str, Totales] = defaultdict(Totales)
        q = select(Movimiento).where(Movimiento.tipo.in_(("gasto", "ingreso")))
        for m in self.db.scalars(q):
            if m.categoria_id in excluidas:
                continue
            v = valor_base(m, self.conv, self.monedas)
            t = self.por_mes[mes_key(m.fecha)]
            t.movimientos += 1
            if m.tipo == "ingreso":
                t.ingresos += v
            else:
                t.gastos += v
                t.por_categoria[m.categoria_id] += v
                t.por_dia[m.fecha] += v
                if m.recurrente_id is not None:
                    t.gastos_recurrentes += v

    def mes(self, primero: date) -> Totales:
        return self.por_mes.get(mes_key(primero), Totales())

    def meses_previos_con_datos(self, primero: date, n: int) -> list[Totales]:
        """Hasta n meses completos anteriores a `primero` que tengan movimientos."""
        res = []
        for i in range(1, 25):
            t = self.por_mes.get(mes_key(sumar_meses(primero, -i)))
            if t and t.movimientos:
                res.append(t)
                if len(res) == n:
                    break
        return res

    # ------------------------------------------------ tendencia
    def tendencia(self, hasta: date, n: int = 12) -> list[dict]:
        out = []
        for i in range(n - 1, -1, -1):
            k = mes_key(sumar_meses(hasta, -i))
            t = self.por_mes.get(k, Totales())
            out.append({"mes": k, "ingresos": t.ingresos, "gastos": t.gastos, "ahorro": t.ahorro})
        return out

    # ------------------------------------------------ categorías
    def categorias_mes(self, primero: date) -> list[dict]:
        t = self.mes(primero)
        prev = self.mes(sumar_meses(primero, -1))
        previos = self.meses_previos_con_datos(primero, 3)
        out = []
        for cid, v in sorted(t.por_categoria.items(), key=lambda x: x[1], reverse=True):
            c = self.categorias.get(cid)
            prom = sum((p.por_categoria.get(cid, CERO) for p in previos), CERO) / len(previos) if previos else None
            out.append(
                {
                    "categoria_id": cid,
                    "nombre": c.nombre if c else "Sin categoría",
                    "color": c.color if c else "#888888",
                    "icono": c.icono if c else "",
                    "total": v,
                    "porcentaje": float(v / t.gastos * 100) if t.gastos else 0.0,
                    "mes_anterior": prev.por_categoria.get(cid, CERO),
                    "promedio_3m": prom,
                }
            )
        return out

    def gasto_diario(self, primero: date) -> list[dict]:
        """Gasto por día del mes y acumulado (para la gráfica de ritmo)."""
        t = self.mes(primero)
        acum, out = CERO, []
        for d in range(1, dias_mes(primero) + 1):
            f = primero.replace(day=d)
            if f > self.hoy:
                break
            v = t.por_dia.get(f, CERO)
            acum += v
            out.append({"dia": d, "gasto": v, "acumulado": acum})
        return out

    # ------------------------------------------------ proyección
    def recurrentes_activos(self) -> list[Recurrente]:
        return list(self.db.scalars(select(Recurrente).where(Recurrente.activo.is_(True))))

    def recurrente_mensual_base(self, r: Recurrente) -> Decimal:
        v = self.conv.a_base(r.monto, self.monedas.get(r.cuenta_id, self.conv.base))
        return v * Decimal(str(VECES_POR_MES.get(r.frecuencia, 1)))

    def proyeccion(self) -> dict:
        hoy = self.hoy
        primero = hoy.replace(day=1)
        _, ultimo = rango_mes(primero)
        n_dias = dias_mes(primero)
        transcurridos = hoy.day
        restantes = n_dias - transcurridos
        t = self.mes(primero)

        # Recurrentes que aún faltan este mes (ya conocidos, no hay que estimarlos).
        pend_gasto = pend_ingreso = CERO
        recurrentes = self.recurrentes_activos()
        for r in recurrentes:
            f = r.proxima_fecha
            while f <= ultimo:
                if f >= primero:
                    v = self.conv.a_base(r.monto, self.monedas.get(r.cuenta_id, self.conv.base))
                    if r.tipo == "gasto":
                        pend_gasto += v
                    else:
                        pend_ingreso += v
                f = siguiente_fecha(f, r.frecuencia)

        # Ritmo del gasto "variable" (sin contar los recurrentes ya pagados).
        variable = t.gastos - t.gastos_recurrentes
        ritmo_diario = variable / transcurridos if transcurridos else CERO
        proy_mes = t.gastos + pend_gasto + ritmo_diario * restantes
        proy_simple = (t.gastos / transcurridos * n_dias) if transcurridos else CERO

        previos = self.meses_previos_con_datos(primero, 6)
        prom3 = previos[:3]
        gasto_prom = sum((p.gastos for p in prom3), CERO) / len(prom3) if prom3 else None
        ingreso_prom = sum((p.ingresos for p in prom3), CERO) / len(prom3) if prom3 else None
        gasto_prom6 = sum((p.gastos for p in previos), CERO) / len(previos) if previos else None

        # Tendencia lineal (mínimos cuadrados) de los gastos de los meses previos.
        pendiente = None
        if len(previos) >= 3:
            ys = [float(p.gastos) for p in reversed(previos)]
            xs = list(range(len(ys)))
            mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
            den = sum((x - mx) ** 2 for x in xs)
            pendiente = Decimal(str(sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / den)) if den else None

        # Flujo mensual esperado: promedio histórico; si no hay historia, el mes actual proyectado.
        gasto_esperado = gasto_prom if gasto_prom is not None else proy_mes
        ingreso_esperado = ingreso_prom if ingreso_prom is not None else (t.ingresos + pend_ingreso)
        neto = ingreso_esperado - gasto_esperado

        pat = patrimonio(self.db, self.conv)
        serie = []
        for i in range(0, 13):
            serie.append({"mes": mes_key(sumar_meses(primero, i)), "patrimonio": pat + neto * i})

        runway = (pat / gasto_esperado) if gasto_esperado > 0 else None

        # Proyección por categoría (ritmo del mes actual vs promedio).
        cats = []
        for c in self.categorias_mes(primero):
            proy = c["total"] / transcurridos * n_dias if transcurridos else c["total"]
            cats.append({**c, "proyectado": proy})

        compromisos_gasto = sum(
            (self.recurrente_mensual_base(r) for r in recurrentes if r.tipo == "gasto"), CERO
        )
        compromisos_ingreso = sum(
            (self.recurrente_mensual_base(r) for r in recurrentes if r.tipo == "ingreso"), CERO
        )

        alertas = self._alertas(t, proy_mes, gasto_prom, cats, transcurridos, neto, runway)

        return {
            "mes": mes_key(primero),
            "dias_mes": n_dias,
            "dias_transcurridos": transcurridos,
            "gastado": t.gastos,
            "ingresado": t.ingresos,
            "gastos_recurrentes_pendientes": pend_gasto,
            "ingresos_recurrentes_pendientes": pend_ingreso,
            "ritmo_diario_variable": ritmo_diario,
            "proyeccion_fin_mes": proy_mes,
            "proyeccion_simple": proy_simple,
            "gasto_promedio_3m": gasto_prom,
            "gasto_promedio_6m": gasto_prom6,
            "ingreso_promedio_3m": ingreso_prom,
            "meses_con_historia": len(previos),
            "tendencia_mensual": pendiente,
            "gasto_mensual_esperado": gasto_esperado,
            "ingreso_mensual_esperado": ingreso_esperado,
            "ahorro_mensual_esperado": neto,
            "gasto_12_meses": gasto_esperado * 12,
            "ahorro_12_meses": neto * 12,
            "patrimonio_actual": pat,
            "meses_de_autonomia": runway,
            "compromisos_mensuales_gasto": compromisos_gasto,
            "compromisos_mensuales_ingreso": compromisos_ingreso,
            "serie_patrimonio": serie,
            "categorias": cats,
            "alertas": alertas,
        }

    def _alertas(self, t, proy_mes, gasto_prom, cats, transcurridos, neto, runway) -> list[dict]:
        out = []
        if gasto_prom and transcurridos >= 5:
            d = (proy_mes - gasto_prom) / gasto_prom
            if d > Decimal("0.1"):
                out.append({"nivel": "aviso", "texto": f"Vas camino a gastar un {d * 100:.0f}% más que tu promedio mensual."})
            elif d < Decimal("-0.1"):
                out.append({"nivel": "bien", "texto": f"Vas camino a gastar un {-d * 100:.0f}% menos que tu promedio mensual."})
        for c in cats:
            prom = c["promedio_3m"]
            if not prom or not gasto_prom or transcurridos < 7:
                continue
            # Solo avisar si crece >30% y la diferencia es relevante (>3% del gasto mensual).
            if c["proyectado"] > prom * Decimal("1.3") and c["proyectado"] - prom > gasto_prom * Decimal("0.03"):
                out.append(
                    {"nivel": "aviso", "texto": f"{c['nombre']}: a este ritmo gastarás {c['proyectado'] / prom * 100 - 100:.0f}% más que tu promedio."}
                )
        if cats:
            top = cats[0]
            out.append({"nivel": "info", "texto": f"Tu mayor gasto del mes es {top['nombre']} ({top['porcentaje']:.0f}% del total)."})
        if neto < 0:
            out.append({"nivel": "aviso", "texto": "Al ritmo actual gastas más de lo que ingresas: tu patrimonio irá bajando."})
        if runway is not None and runway < 3:
            out.append({"nivel": "aviso", "texto": f"Tu dinero actual cubre solo {runway:.1f} meses de gastos."})
        for p in self.presupuestos_estado(self.hoy.replace(day=1)):
            if p["estado"] == "excedido":
                out.append({"nivel": "aviso", "texto": f"Superaste el presupuesto de {p['categoria']}."})
            elif p["estado"] == "en_camino_a_exceder":
                out.append({"nivel": "aviso", "texto": f"Vas camino a superar el presupuesto de {p['categoria']}."})
        return out

    # ------------------------------------------------ presupuestos
    def presupuestos_estado(self, primero: date) -> list[dict]:
        t = self.mes(primero)
        es_actual = primero == self.hoy.replace(day=1)
        n_dias = dias_mes(primero)
        transcurridos = self.hoy.day if es_actual else n_dias
        out = []
        for p in self.db.scalars(select(Presupuesto)):
            c = self.categorias.get(p.categoria_id)
            gastado = t.por_categoria.get(p.categoria_id, CERO)
            proy = gastado / transcurridos * n_dias if transcurridos else gastado
            pct = float(gastado / p.monto_mensual * 100) if p.monto_mensual else 0.0
            if gastado > p.monto_mensual:
                estado = "excedido"
            elif es_actual and proy > p.monto_mensual and transcurridos >= 5:
                estado = "en_camino_a_exceder"
            elif pct >= 80:
                estado = "cerca"
            else:
                estado = "ok"
            out.append(
                {
                    "id": p.id,
                    "categoria_id": p.categoria_id,
                    "categoria": c.nombre if c else "?",
                    "color": c.color if c else "#888888",
                    "limite": p.monto_mensual,
                    "gastado": gastado,
                    "proyectado": proy,
                    "porcentaje": pct,
                    "estado": estado,
                }
            )
        return sorted(out, key=lambda x: -x["porcentaje"])
