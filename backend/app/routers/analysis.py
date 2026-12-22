from collections import defaultdict
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Cuenta
from ..services.dates import parse_mes, sumar_meses
from ..services.finance import Analizador, patrimonio, saldos

router = APIRouter(prefix="/analisis", tags=["analisis"])


def _analizador(db: Session, hoy: date | None) -> Analizador:
    return Analizador(db, hoy=hoy)


@router.get("/resumen")
def resumen(hoy: date | None = None, db: Session = Depends(get_db)):
    """Datos del panel principal: patrimonio, saldos por moneda y totales del mes."""
    a = _analizador(db, hoy)
    sal = saldos(db)
    por_moneda: dict[str, dict] = defaultdict(lambda: {"total": Decimal(0), "total_base": Decimal(0)})
    for c in db.scalars(select(Cuenta).where(Cuenta.archivada.is_(False), Cuenta.incluir_en_total.is_(True))):
        s = sal.get(c.id, c.saldo_inicial)
        por_moneda[c.moneda_codigo]["total"] += s
        por_moneda[c.moneda_codigo]["total_base"] += a.conv.a_base(s, c.moneda_codigo)
    primero = a.hoy.replace(day=1)
    t, prev = a.mes(primero), a.mes(sumar_meses(primero, -1))
    return {
        "moneda_base": a.conv.base,
        "patrimonio": patrimonio(db, a.conv, sal),
        "por_moneda": [{"moneda": k, **v} for k, v in sorted(por_moneda.items(), key=lambda x: -x[1]["total_base"])],
        "mes": primero.strftime("%Y-%m"),
        "ingresos_mes": t.ingresos,
        "gastos_mes": t.gastos,
        "ahorro_mes": t.ahorro,
        "ingresos_mes_anterior": prev.ingresos,
        "gastos_mes_anterior": prev.gastos,
        "tendencia": a.tendencia(primero, 6),
        "top_categorias": a.categorias_mes(primero)[:5],
    }


@router.get("/mes")
def mes(mes: str | None = None, hoy: date | None = None, db: Session = Depends(get_db)):
    """Detalle de un mes: totales, categorías y gasto diario acumulado."""
    a = _analizador(db, hoy)
    primero = parse_mes(mes) if mes else a.hoy.replace(day=1)
    t = a.mes(primero)
    prev = a.mes(sumar_meses(primero, -1))
    return {
        "mes": primero.strftime("%Y-%m"),
        "ingresos": t.ingresos,
        "gastos": t.gastos,
        "ahorro": t.ahorro,
        "tasa_ahorro": float(t.ahorro / t.ingresos * 100) if t.ingresos else None,
        "ingresos_mes_anterior": prev.ingresos,
        "gastos_mes_anterior": prev.gastos,
        "categorias": a.categorias_mes(primero),
        "diario": a.gasto_diario(primero),
        "diario_mes_anterior": a.gasto_diario(sumar_meses(primero, -1)),
    }


@router.get("/tendencia")
def tendencia(meses: int = 12, hasta: str | None = None, hoy: date | None = None, db: Session = Depends(get_db)):
    a = _analizador(db, hoy)
    fin = parse_mes(hasta) if hasta else a.hoy.replace(day=1)
    return a.tendencia(fin, max(1, min(meses, 60)))


@router.get("/proyeccion")
def proyeccion(hoy: date | None = None, db: Session = Depends(get_db)):
    return _analizador(db, hoy).proyeccion()
