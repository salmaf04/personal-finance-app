"use client";

import { useState } from "react";
import { TransactionItem, useMapas } from "@/components/TransactionItem";
import { useNuevoMovimiento } from "@/components/TransactionProvider";
import { Button, Card, Empty, Field, Input, Loading, Money, PageHeader, Select } from "@/components/ui";
import { useCategorias, useConfig, useCuentas, useMovimientos } from "@/lib/api";
import { fechaLarga, mesActual, nombreMes, rangoMes, sumarMes } from "@/lib/format";
import type { Movimiento } from "@/lib/types";

const POR_PAGINA = 100;

export default function MovimientosPage() {
  const [mes, setMes] = useState(mesActual());
  const [cuenta, setCuenta] = useState("");
  const [categoria, setCategoria] = useState("");
  const [tipo, setTipo] = useState("");
  const [q, setQ] = useState("");
  const [limite, setLimite] = useState(POR_PAGINA);

  const { data: config } = useConfig();
  const { data: cuentas } = useCuentas();
  const { data: categorias } = useCategorias();
  const rango = mes ? rangoMes(mes) : { desde: undefined, hasta: undefined };
  const { data, isLoading } = useMovimientos({
    ...rango,
    cuenta_id: cuenta,
    categoria_id: categoria,
    tipo,
    q,
    limit: limite,
  });
  const { cuentasMap, categoriasMap } = useMapas(cuentas, categorias);
  const nuevo = useNuevoMovimiento();
  const base = config?.moneda_base ?? "";

  // Agrupar por día
  const grupos: [string, Movimiento[]][] = [];
  for (const m of data?.items ?? []) {
    const g = grupos[grupos.length - 1];
    if (g && g[0] === m.fecha) g[1].push(m);
    else grupos.push([m.fecha, [m]]);
  }

  return (
    <>
      <PageHeader title="Movimientos">
        <Button variant="primary" onClick={() => nuevo()}>+ Nuevo movimiento</Button>
      </PageHeader>

      <Card className="mb-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Field label="Mes">
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => setMes(sumarMes(mes || mesActual(), -1))} aria-label="Mes anterior">‹</Button>
              <Input type="month" value={mes} onChange={(e) => setMes(e.target.value)} />
              <Button size="sm" variant="ghost" onClick={() => setMes(sumarMes(mes || mesActual(), 1))} aria-label="Mes siguiente">›</Button>
            </div>
          </Field>
          <Field label="Cuenta">
            <Select value={cuenta} onChange={(e) => setCuenta(e.target.value)}>
              <option value="">Todas</option>
              {cuentas?.map((c) => <option key={c.id} value={c.id}>{c.nombre} ({c.moneda_codigo})</option>)}
            </Select>
          </Field>
          <Field label="Categoría">
            <Select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option value="">Todas</option>
              {categorias?.map((c) => <option key={c.id} value={c.id}>{c.icono} {c.nombre}</option>)}
            </Select>
          </Field>
          <Field label="Tipo">
            <Select value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Todos</option>
              <option value="gasto">Gastos</option>
              <option value="ingreso">Ingresos</option>
              <option value="transferencia">Transferencias</option>
            </Select>
          </Field>
          <Field label="Buscar en notas">
            <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ej: gasolina" />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          <span className="text-muted">
            {mes ? nombreMes(mes, true) : "Todas las fechas"} · {data?.total ?? 0} movimientos
          </span>
          <span>Ingresos <Money value={data?.total_ingresos_base ?? 0} moneda={base} className="font-semibold text-pos" /></span>
          <span>Gastos <Money value={data?.total_gastos_base ?? 0} moneda={base} className="font-semibold text-neg" /></span>
          {mes && <button className="cursor-pointer text-primary" onClick={() => setMes("")}>Ver todas las fechas</button>}
        </div>
      </Card>

      <Card>
        {isLoading && !data ? (
          <Loading />
        ) : grupos.length ? (
          <>
            {grupos.map(([fecha, movs]) => (
              <div key={fecha} className="mb-2">
                <div className="px-2 pt-2 pb-1 text-xs font-semibold text-muted">{fechaLarga(fecha)}</div>
                {movs.map((m) => (
                  <TransactionItem key={m.id} m={m} cuentas={cuentasMap} categorias={categoriasMap} base={base} mostrarFecha={false} />
                ))}
              </div>
            ))}
            {data && data.total > data.items.length && (
              <div className="mt-3 text-center">
                <Button onClick={() => setLimite((l) => l + POR_PAGINA)}>Cargar más ({data.total - data.items.length} restantes)</Button>
              </div>
            )}
          </>
        ) : (
          <Empty>No hay movimientos con estos filtros.</Empty>
        )}
      </Card>
    </>
  );
}
