"use client";

import { useState } from "react";
import { Badge, Button, Card, Dot, Empty, ErrorMsg, Field, Input, Loading, Modal, Money, PageHeader, Progress, Select } from "@/components/ui";
import { api, refrescarTodo, useCategorias, useConfig, usePresupuestos } from "@/lib/api";
import { dinero, mesActual, nombreMes, sumarMes } from "@/lib/format";
import type { PresupuestoEstado } from "@/lib/types";

const ESTADOS: Record<PresupuestoEstado["estado"], { label: string; color: string }> = {
  ok: { label: "Bien", color: "var(--pos)" },
  cerca: { label: "Cerca del límite", color: "var(--warn)" },
  en_camino_a_exceder: { label: "En camino a pasarte", color: "var(--warn)" },
  excedido: { label: "Excedido", color: "var(--neg)" },
};

export default function PresupuestosPage() {
  const [mes, setMes] = useState(mesActual());
  const { data: estados } = usePresupuestos(mes);
  const { data: config } = useConfig();
  const [editando, setEditando] = useState<PresupuestoEstado | "nuevo" | null>(null);
  const base = config?.moneda_base ?? "";
  const totalLimite = estados?.reduce((s, p) => s + p.limite, 0) ?? 0;
  const totalGastado = estados?.reduce((s, p) => s + p.gastado, 0) ?? 0;

  return (
    <>
      <PageHeader title="Presupuestos">
        <Button variant="ghost" onClick={() => setMes(sumarMes(mes, -1))}>‹</Button>
        <span className="min-w-36 text-center text-sm font-medium">{nombreMes(mes, true)}</span>
        <Button variant="ghost" onClick={() => setMes(sumarMes(mes, 1))}>›</Button>
        <Button variant="primary" onClick={() => setEditando("nuevo")}>+ Nuevo presupuesto</Button>
      </PageHeader>
      <p className="mb-4 text-sm text-muted">
        Ponle un límite mensual a las categorías que quieras controlar. Los montos están en tu moneda principal ({base}) y
        suman gastos de todas tus cuentas, en cualquier moneda.
      </p>

      {!estados ? (
        <Loading />
      ) : !estados.length ? (
        <Card><Empty>No tienes presupuestos. Crea uno para empezar a controlar tus gastos.</Empty></Card>
      ) : (
        <>
          <Card className="mb-5">
            <div className="mb-1 flex justify-between text-sm">
              <span className="font-medium">Total presupuestado</span>
              <span><Money value={totalGastado} moneda={base} className="font-semibold" /> <span className="text-muted">de {dinero(totalLimite, base)}</span></span>
            </div>
            <Progress pct={totalLimite ? (totalGastado / totalLimite) * 100 : 0} color={totalGastado > totalLimite ? "var(--neg)" : "var(--primary)"} />
          </Card>
          <div className="grid gap-4 md:grid-cols-2">
            {estados.map((p) => {
              const e = ESTADOS[p.estado];
              return (
                <Card key={p.id}>
                  <div className="mb-2 flex items-center gap-2">
                    <Dot color={p.color} />
                    <span className="flex-1 font-semibold">{p.categoria}</span>
                    <Badge className="!text-[11px]" >
                      <span style={{ color: e.color }}>{e.label}</span>
                    </Badge>
                    <Button size="sm" variant="ghost" onClick={() => setEditando(p)}>Editar</Button>
                  </div>
                  <div className="mb-1 flex justify-between text-sm">
                    <Money value={p.gastado} moneda={base} className="font-semibold" />
                    <span className="text-muted">de {dinero(p.limite, base)} ({p.porcentaje.toFixed(0)}%)</span>
                  </div>
                  <Progress pct={p.porcentaje} color={e.color} />
                  <div className="mt-2 text-xs text-muted">
                    {p.gastado <= p.limite ? <>Te quedan {dinero(p.limite - p.gastado, base)}</> : <>Te pasaste {dinero(p.gastado - p.limite, base)}</>}
                    {mes === mesActual() && <> · a este ritmo terminarás en {dinero(p.proyectado, base)}</>}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      <Modal open={!!editando} onClose={() => setEditando(null)} title={editando === "nuevo" ? "Nuevo presupuesto" : "Editar presupuesto"}>
        {editando && <PresupuestoForm p={editando === "nuevo" ? null : editando} base={base} usadas={estados?.map((x) => x.categoria_id) ?? []} onDone={() => setEditando(null)} />}
      </Modal>
    </>
  );
}

function PresupuestoForm({ p, base, usadas, onDone }: { p: PresupuestoEstado | null; base: string; usadas: number[]; onDone: () => void }) {
  const { data: categorias = [] } = useCategorias();
  const opciones = categorias.filter((c) => c.tipo === "gasto" && !c.archivada && (p ? c.id === p.categoria_id : !usadas.includes(c.id)));
  const [cat, setCat] = useState<number | "">(p?.categoria_id ?? "");
  const [monto, setMonto] = useState(p ? String(p.limite) : "");
  const [error, setError] = useState<unknown>(null);
  const catEf = cat === "" ? (opciones[0]?.id ?? "") : cat;

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/presupuestos", { method: "PUT", json: { categoria_id: Number(catEf), monto_mensual: Number(monto) } });
      await refrescarTodo();
      onDone();
    } catch (err) {
      setError(err);
    }
  }
  async function borrar() {
    if (!p || !confirm("¿Borrar este presupuesto?")) return;
    await api(`/presupuestos/${p.id}`, { method: "DELETE" });
    await refrescarTodo();
    onDone();
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3">
      <Field label="Categoría">
        <Select value={catEf} disabled={!!p} onChange={(e) => setCat(Number(e.target.value))}>
          {opciones.map((c) => <option key={c.id} value={c.id}>{c.icono} {c.nombre}</option>)}
        </Select>
      </Field>
      <Field label={`Límite mensual (${base})`}>
        <Input type="number" step="0.01" min="0.01" required autoFocus value={monto} onChange={(e) => setMonto(e.target.value)} />
      </Field>
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={!opciones.length}>Guardar</Button>
        <Button type="button" onClick={onDone}>Cancelar</Button>
        {p && <Button type="button" variant="danger" className="ml-auto" onClick={borrar}>Borrar</Button>}
      </div>
    </form>
  );
}
