"use client";

import { PatrimonioChart } from "@/components/charts";
import { Card, cx, Delta, Dot, Empty, Loading, Money, PageHeader, Progress, Stat } from "@/components/ui";
import { useProyeccion } from "@/lib/api";
import { dinero, nombreMes, variacion } from "@/lib/format";
import { useConfig } from "@/lib/api";

function Linea({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-line py-2 last:border-0">
      <span className="text-sm">
        {label}
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <span className="num font-semibold whitespace-nowrap">{value}</span>
    </div>
  );
}

export default function ProyeccionPage() {
  const { data: p } = useProyeccion();
  const { data: config } = useConfig();
  if (!p || !config) return <Loading />;
  const base = config.moneda_base;
  const avancePct = (p.dias_transcurridos / p.dias_mes) * 100;
  const pctGastado = p.proyeccion_fin_mes > 0 ? (p.gastado / p.proyeccion_fin_mes) * 100 : 0;
  const final = p.serie_patrimonio[p.serie_patrimonio.length - 1];

  return (
    <>
      <PageHeader title="Proyección" />

      {p.alertas.length > 0 && (
        <div className="mb-5 space-y-2">
          {p.alertas.map((a, i) => (
            <div
              key={i}
              className={cx(
                "rounded-lg border px-4 py-2.5 text-sm",
                a.nivel === "aviso" && "border-warn/50 bg-warn/10",
                a.nivel === "bien" && "border-pos/40 bg-pos/10",
                a.nivel === "info" && "border-primary/30 bg-primary/8",
              )}
            >
              {a.nivel === "aviso" ? "⚠️ " : a.nivel === "bien" ? "👍 " : "💡 "}
              {a.texto}
            </div>
          ))}
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label={`Gasto estimado de ${nombreMes(p.mes, true).toLowerCase()}`}
          value={dinero(p.proyeccion_fin_mes, base)}
          tone="neg"
          sub={p.gasto_promedio_3m !== null ? <><Delta pct={variacion(p.proyeccion_fin_mes, p.gasto_promedio_3m)} /> vs tu promedio</> : "Sin historial aún"}
        />
        <Stat label="Ahorro mensual esperado" value={dinero(p.ahorro_mensual_esperado, base)} tone={p.ahorro_mensual_esperado >= 0 ? "pos" : "neg"} sub="Ingreso esperado − gasto esperado" />
        <Stat label="Patrimonio en 12 meses" value={dinero(final.patrimonio, base)} sub={<>Hoy: {dinero(p.patrimonio_actual, base)}</>} />
        <Stat
          label="Autonomía"
          value={p.meses_de_autonomia === null ? "—" : `${p.meses_de_autonomia.toLocaleString("es", { maximumFractionDigits: 1 })} meses`}
          sub="Lo que te durarían tus ahorros sin ingresos"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Este mes">
          <div className="mb-1 flex justify-between text-xs text-muted">
            <span>Gastado: {dinero(p.gastado, base)}</span>
            <span>Estimado: {dinero(p.proyeccion_fin_mes, base)}</span>
          </div>
          <Progress pct={pctGastado} color="var(--neg)" />
          <div className="mt-1 mb-3 text-xs text-muted">
            Día {p.dias_transcurridos} de {p.dias_mes} ({avancePct.toFixed(0)}% del mes)
          </div>
          <Linea label="Gastado hasta hoy" value={dinero(p.gastado, base)} />
          <Linea
            label="Ritmo de gasto variable"
            hint="Gasto diario sin contar los recurrentes"
            value={`${dinero(p.ritmo_diario_variable, base)}/día`}
          />
          <Linea label="Recurrentes que faltan por pagar" value={dinero(p.gastos_recurrentes_pendientes, base)} />
          <Linea
            label="Si sigues a este ritmo, gastarás"
            hint="Gastado + recurrentes pendientes + ritmo variable × días restantes"
            value={<span className="text-neg">{dinero(p.proyeccion_fin_mes, base)}</span>}
          />
          <Linea label="Ingresado este mes" value={<span className="text-pos">{dinero(p.ingresado, base)}</span>} />
          {p.ingresos_recurrentes_pendientes > 0 && (
            <Linea label="Ingresos recurrentes por llegar" value={dinero(p.ingresos_recurrentes_pendientes, base)} />
          )}
        </Card>

        <Card title="A largo plazo">
          {p.gasto_promedio_3m !== null ? (
            <>
              <Linea label={`Gasto promedio mensual (últimos ${Math.min(3, p.meses_con_historia)} meses)`} value={dinero(p.gasto_promedio_3m, base)} />
              {p.gasto_promedio_6m !== null && p.meses_con_historia > 3 && (
                <Linea label={`Gasto promedio (últimos ${p.meses_con_historia} meses)`} value={dinero(p.gasto_promedio_6m, base)} />
              )}
              <Linea label="Ingreso promedio mensual" value={dinero(p.ingreso_promedio_3m, base)} />
              {p.tendencia_mensual !== null && (
                <Linea
                  label="Tendencia del gasto"
                  hint="Cuánto sube o baja tu gasto cada mes (regresión lineal)"
                  value={
                    <span className={p.tendencia_mensual > 0 ? "text-neg" : "text-pos"}>
                      {p.tendencia_mensual > 0 ? "▲ +" : "▼ "}
                      {dinero(p.tendencia_mensual, base)}/mes
                    </span>
                  }
                />
              )}
            </>
          ) : (
            <p className="mb-2 text-sm text-muted">
              Aún no hay meses completos anteriores; las estimaciones usan solo el mes actual. Con 3 o más meses de datos
              serán mucho más fiables.
            </p>
          )}
          <Linea label="Gasto estimado en 12 meses" value={dinero(p.gasto_12_meses, base)} />
          <Linea
            label="Ahorro estimado en 12 meses"
            value={<span className={p.ahorro_12_meses < 0 ? "text-neg" : "text-pos"}>{dinero(p.ahorro_12_meses, base)}</span>}
          />
          <Linea label="Gastos fijos (recurrentes) al mes" value={dinero(p.compromisos_mensuales_gasto, base)} />
          <Linea label="Ingresos fijos (recurrentes) al mes" value={dinero(p.compromisos_mensuales_ingreso, base)} />
        </Card>

        <Card title="Patrimonio proyectado (12 meses)" className="lg:col-span-2">
          <PatrimonioChart data={p.serie_patrimonio} moneda={base} />
          <p className="mt-2 text-xs text-muted">
            Suponiendo que cada mes ingresas {dinero(p.ingreso_mensual_esperado, base)} y gastas{" "}
            {dinero(p.gasto_mensual_esperado, base)}. Se calcula con las tasas de cambio actuales.
          </p>
        </Card>

        <Card title="Proyección por categoría (este mes)" className="lg:col-span-2">
          {p.categorias.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-1 font-medium">Categoría</th>
                    <th className="py-1 text-right font-medium">Llevas</th>
                    <th className="py-1 text-right font-medium">A este ritmo</th>
                    <th className="py-1 text-right font-medium">Promedio 3m</th>
                    <th className="py-1 text-right font-medium">Diferencia</th>
                  </tr>
                </thead>
                <tbody>
                  {p.categorias.map((c) => (
                    <tr key={c.categoria_id} className="border-t border-line">
                      <td className="py-2"><span className="flex items-center gap-2"><Dot color={c.color} />{c.icono} {c.nombre}</span></td>
                      <td className="py-2 text-right"><Money value={c.total} /></td>
                      <td className="py-2 text-right font-medium"><Money value={c.proyectado} /></td>
                      <td className="py-2 text-right text-muted">{c.promedio_3m !== null ? <Money value={c.promedio_3m} /> : "—"}</td>
                      <td className="py-2 text-right"><Delta pct={variacion(c.proyectado, c.promedio_3m)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>No hay gastos este mes todavía.</Empty>
          )}
        </Card>
      </div>
    </>
  );
}
