"use client";

import Link from "next/link";
import { CategoriasDonut, TendenciaChart } from "@/components/charts";
import { TransactionItem, useMapas } from "@/components/TransactionItem";
import { useNuevoMovimiento } from "@/components/TransactionProvider";
import { PendingBanner } from "@/components/PendingBanner";
import { Button, Card, Delta, Dot, Empty, Loading, Money, PageHeader, Stat } from "@/components/ui";
import { useCategorias, useCuentas, useMovimientos, useResumen } from "@/lib/api";
import { dinero, nombreMes, TIPOS_CUENTA, variacion } from "@/lib/format";

export default function ResumenPage() {
  const { data: r } = useResumen();
  const { data: cuentas } = useCuentas();
  const { data: categorias } = useCategorias();
  const { data: ultimos } = useMovimientos({ limit: 8 });
  const { cuentasMap, categoriasMap } = useMapas(cuentas, categorias);
  const nuevo = useNuevoMovimiento();

  if (!r || !cuentas) return <Loading />;
  const base = r.moneda_base;
  const activas = cuentas.filter((c) => !c.archivada);

  if (!cuentas.length) {
    return (
      <div className="mx-auto mt-16 max-w-md text-center">
        <div className="text-5xl">💰</div>
        <h1 className="mt-4 text-2xl font-bold">Bienvenido a Mis Cuentas</h1>
        <p className="mt-2 text-muted">
          Empieza creando tus cuentas: efectivo, tarjetas, ahorros… cada una en su moneda. Luego revisa las tasas de cambio
          en Ajustes.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/accounts"><Button variant="primary">Crear mi primera cuenta</Button></Link>
          <Link href="/settings"><Button>Configurar monedas</Button></Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <PageHeader title="Resumen">
        <Button variant="primary" onClick={() => nuevo()}>+ Nuevo movimiento</Button>
      </PageHeader>

      <PendingBanner />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Patrimonio total" value={dinero(r.patrimonio, base)} sub={`Todas las cuentas en ${base}`} />
        <Stat
          label={`Ingresos · ${nombreMes(r.mes, true)}`}
          value={dinero(r.ingresos_mes, base)}
          tone="pos"
          sub={<><Delta pct={variacion(r.ingresos_mes, r.ingresos_mes_anterior)} subirEsMalo={false} /> vs mes anterior</>}
        />
        <Stat
          label={`Gastos · ${nombreMes(r.mes, true)}`}
          value={dinero(r.gastos_mes, base)}
          tone="neg"
          sub={<><Delta pct={variacion(r.gastos_mes, r.gastos_mes_anterior)} /> vs mes anterior</>}
        />
        <Stat
          label="Balance del mes"
          value={dinero(r.ahorro_mes, base)}
          tone={r.ahorro_mes >= 0 ? "pos" : "neg"}
          sub={r.ingresos_mes > 0 ? `Ahorras el ${((r.ahorro_mes / r.ingresos_mes) * 100).toFixed(0)}% de lo que ingresas` : " "}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <Card title="Mis cuentas" className="lg:col-span-3" actions={<Link href="/accounts" className="text-sm text-primary">Gestionar →</Link>}>
          {r.por_moneda.map((pm) => (
            <div key={pm.moneda} className="mb-3 last:mb-0">
              <div className="mb-1 flex items-baseline justify-between border-b border-line pb-1 text-xs font-semibold text-muted">
                <span>{pm.moneda}</span>
                <span className="num">
                  {dinero(pm.total, pm.moneda)}
                  {pm.moneda !== base && <> ≈ {dinero(pm.total_base, base)}</>}
                </span>
              </div>
              {activas
                .filter((c) => c.moneda_codigo === pm.moneda && c.incluir_en_total)
                .map((c) => (
                  <div key={c.id} className="flex items-center gap-2 px-1 py-1.5 text-sm">
                    <Dot color={c.color} />
                    <span className="flex-1 truncate">{c.nombre}</span>
                    <span className="text-xs text-muted">{TIPOS_CUENTA[c.tipo]}</span>
                    <Money value={c.saldo} moneda={c.moneda_codigo} className={c.saldo < 0 ? "text-neg" : "font-medium"} />
                  </div>
                ))}
            </div>
          ))}
          {activas.some((c) => !c.incluir_en_total) && (
            <p className="mt-2 text-xs text-muted">Algunas cuentas no se suman al patrimonio (configurable en Cuentas).</p>
          )}
        </Card>

        <Card title="¿En qué gasto este mes?" className="lg:col-span-2" actions={<Link href="/analysis" className="text-sm text-primary">Análisis →</Link>}>
          {r.top_categorias.length ? (
            <>
              <CategoriasDonut data={r.top_categorias} moneda={base} height={180} />
              <div className="mt-2 space-y-1.5">
                {r.top_categorias.map((c) => (
                  <div key={c.categoria_id} className="flex items-center gap-2 text-sm">
                    <Dot color={c.color} />
                    <span className="flex-1 truncate">{c.icono} {c.nombre}</span>
                    <span className="text-xs text-muted">{c.porcentaje.toFixed(0)}%</span>
                    <Money value={c.total} moneda={base} className="font-medium" />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <Empty>Aún no hay gastos este mes.</Empty>
          )}
        </Card>

        <Card title="Últimos 6 meses" className="lg:col-span-3">
          <TendenciaChart data={r.tendencia} moneda={base} height={240} />
        </Card>

        <Card title="Últimos movimientos" className="lg:col-span-2" actions={<Link href="/transactions" className="text-sm text-primary">Ver todos →</Link>}>
          {ultimos?.items.length ? (
            <div className="-mx-2">
              {ultimos.items.map((m) => (
                <TransactionItem key={m.id} m={m} cuentas={cuentasMap} categorias={categoriasMap} base={base} />
              ))}
            </div>
          ) : (
            <Empty>Sin movimientos todavía.</Empty>
          )}
        </Card>
      </div>
    </>
  );
}
