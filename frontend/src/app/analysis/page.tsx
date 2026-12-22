"use client";

import { useState } from "react";
import { RitmoChart, TendenciaChart } from "@/components/charts";
import { Button, Card, Delta, Dot, Empty, Input, Loading, Money, PageHeader, Progress, Stat } from "@/components/ui";
import { useAnalisisMes, useConfig, useTendencia } from "@/lib/api";
import { dinero, mesActual, nombreMes, sumarMes, variacion } from "@/lib/format";

export default function AnalisisPage() {
  const [mes, setMes] = useState(mesActual());
  const { data: a } = useAnalisisMes(mes);
  const { data: tendencia } = useTendencia(12, mes);
  const { data: config } = useConfig();
  const base = config?.moneda_base ?? "";

  const [y, m] = mes.split("-").map(Number);
  const diasMes = new Date(y, m, 0).getDate();
  const esActual = mes === mesActual();
  const dias = a?.diario.length || diasMes;
  const promTendencia = tendencia
    ? (() => {
        const previos = tendencia.slice(0, -1).filter((t) => t.gastos > 0).slice(-3);
        return previos.length ? previos.reduce((s, t) => s + t.gastos, 0) / previos.length : null;
      })()
    : null;
  const maxCat = a?.categorias[0]?.total ?? 1;

  return (
    <>
      <PageHeader title="Análisis">
        <Button variant="ghost" onClick={() => setMes(sumarMes(mes, -1))}>‹</Button>
        <Input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} className="w-44" />
        <Button variant="ghost" onClick={() => setMes(sumarMes(mes, 1))}>›</Button>
      </PageHeader>

      {!a ? (
        <Loading />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label={`Gastos${esActual ? " hasta hoy" : ""}`}
              value={dinero(a.gastos, base)}
              tone="neg"
              sub={<><Delta pct={variacion(a.gastos, a.gastos_mes_anterior)} /> vs {nombreMes(sumarMes(mes, -1))}</>}
            />
            <Stat
              label="Ingresos"
              value={dinero(a.ingresos, base)}
              tone="pos"
              sub={<><Delta pct={variacion(a.ingresos, a.ingresos_mes_anterior)} subirEsMalo={false} /> vs {nombreMes(sumarMes(mes, -1))}</>}
            />
            <Stat label="Gasto medio por día" value={dinero(a.gastos / dias, base)} sub={`${dias} de ${diasMes} días`} />
            <Stat
              label="Tasa de ahorro"
              value={a.tasa_ahorro === null ? "—" : `${a.tasa_ahorro.toFixed(0)}%`}
              tone={a.ahorro >= 0 ? "pos" : "neg"}
              sub={`Ahorro: ${dinero(a.ahorro, base)}`}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title={`¿En qué gasté en ${nombreMes(mes, true).toLowerCase()}?`}>
              {a.categorias.length ? (
                <div className="space-y-3.5">
                  {a.categorias.map((c) => (
                    <div key={c.categoria_id}>
                      <div className="mb-1 flex items-center gap-2 text-sm">
                        <Dot color={c.color} />
                        <span className="flex-1 truncate">{c.icono} {c.nombre} <span className="text-muted">{c.porcentaje.toFixed(0)}%</span></span>
                        <Money value={c.total} moneda={base} className="font-semibold" />
                      </div>
                      <Progress pct={(c.total / maxCat) * 100} color={c.color} />
                      <div className="mt-1 flex gap-4 text-xs text-muted">
                        <span>Mes anterior: {dinero(c.mes_anterior, base)} <Delta pct={variacion(c.total, c.mes_anterior)} /></span>
                        {c.promedio_3m !== null && (
                          <span>Promedio 3m: {dinero(c.promedio_3m, base)} <Delta pct={variacion(c.total, c.promedio_3m)} /></span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty>No hay gastos en este mes.</Empty>
              )}
            </Card>

            <Card title="Ritmo de gasto acumulado">
              <RitmoChart actual={a.diario} anterior={a.diario_mes_anterior} promedio={promTendencia} diasMes={diasMes} moneda={base} />
              <p className="mt-2 text-xs text-muted">
                Compara cuánto llevas gastado cada día del mes con el mes anterior y con tu ritmo promedio. Si la línea roja
                va por encima, estás gastando más rápido de lo habitual.
              </p>
            </Card>

            <Card title="Últimos 12 meses" className="lg:col-span-2">
              {tendencia ? <TendenciaChart data={tendencia} moneda={base} height={280} /> : <Loading />}
              {tendencia && (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted">
                      <tr>
                        <th className="py-1 font-medium">Mes</th>
                        <th className="py-1 text-right font-medium">Ingresos</th>
                        <th className="py-1 text-right font-medium">Gastos</th>
                        <th className="py-1 text-right font-medium">Ahorro</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...tendencia].reverse().filter((t) => t.ingresos || t.gastos).map((t) => (
                        <tr key={t.mes} className="cursor-pointer border-t border-line hover:bg-surface-2" onClick={() => setMes(t.mes)}>
                          <td className="py-1.5">{nombreMes(t.mes, true)}</td>
                          <td className="num py-1.5 text-right text-pos">{dinero(t.ingresos)}</td>
                          <td className="num py-1.5 text-right text-neg">{dinero(t.gastos)}</td>
                          <td className={`num py-1.5 text-right font-medium ${t.ahorro < 0 ? "text-neg" : ""}`}>{dinero(t.ahorro)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
