"use client";

import { useState } from "react";
import { PendingBanner } from "@/components/PendingBanner";
import { Badge, Button, Card, Empty, ErrorMsg, Field, Input, Loading, Modal, Money, PageHeader, Select } from "@/components/ui";
import { api, refrescarTodo, useCategorias, useConfig, useCuentas, useRecurrentes } from "@/lib/api";
import { dinero, fechaCorta, FRECUENCIAS, hoyISO } from "@/lib/format";
import type { Recurrente, RecurrenteIn } from "@/lib/types";

export default function RecurrentesPage() {
  const { data: recurrentes } = useRecurrentes();
  const { data: cuentas } = useCuentas();
  const { data: categorias } = useCategorias();
  const { data: config } = useConfig();
  const [editando, setEditando] = useState<Recurrente | "nuevo" | null>(null);
  const base = config?.moneda_base ?? "";

  const gastoMensual = recurrentes?.filter((r) => r.activo && r.tipo === "gasto").reduce((s, r) => s + r.monto_mensual_base, 0) ?? 0;
  const ingresoMensual = recurrentes?.filter((r) => r.activo && r.tipo === "ingreso").reduce((s, r) => s + r.monto_mensual_base, 0) ?? 0;

  return (
    <>
      <PageHeader title="Recurrentes">
        <Button variant="primary" onClick={() => setEditando("nuevo")}>+ Nuevo recurrente</Button>
      </PageHeader>
      <p className="mb-4 text-sm text-muted">
        Gastos e ingresos que se repiten: alquiler, internet, salario, una remesa mensual… Cuando llegue la fecha te
        avisaremos para registrarlos con un clic, y se usan para afinar las proyecciones.
      </p>
      <PendingBanner />
      <div className="mb-5 grid grid-cols-2 gap-3">
        <Card><div className="text-sm text-muted">Gastos fijos al mes</div><div className="num mt-1 text-xl font-semibold text-neg">{dinero(gastoMensual, base)}</div></Card>
        <Card><div className="text-sm text-muted">Ingresos fijos al mes</div><div className="num mt-1 text-xl font-semibold text-pos">{dinero(ingresoMensual, base)}</div></Card>
      </div>
      <Card>
        {!recurrentes ? (
          <Loading />
        ) : !recurrentes.length ? (
          <Empty>No tienes movimientos recurrentes.</Empty>
        ) : (
          recurrentes.map((r) => {
            const c = cuentas?.find((x) => x.id === r.cuenta_id);
            const cat = categorias?.find((x) => x.id === r.categoria_id);
            return (
              <button
                key={r.id}
                onClick={() => setEditando(r)}
                className={`flex w-full cursor-pointer flex-wrap items-center gap-3 border-b border-line px-1 py-3 text-left last:border-0 hover:bg-surface-2 ${r.activo ? "" : "opacity-50"}`}
              >
                <span className="text-xl">{cat?.icono || "🔁"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{r.nombre} {!r.activo && <Badge>Pausado</Badge>}</span>
                  <span className="block text-xs text-muted">
                    {FRECUENCIAS[r.frecuencia]} · {cat?.nombre} · {c?.nombre} · próximo: {fechaCorta(r.proxima_fecha)}
                  </span>
                </span>
                <Money value={r.monto} moneda={c?.moneda_codigo} signed={r.tipo === "gasto" ? "neg" : "pos"} className="font-semibold" />
              </button>
            );
          })
        )}
      </Card>
      <Modal open={!!editando} onClose={() => setEditando(null)} title={editando === "nuevo" ? "Nuevo recurrente" : "Editar recurrente"}>
        {editando && <RecurrenteForm r={editando === "nuevo" ? null : editando} onDone={() => setEditando(null)} />}
      </Modal>
    </>
  );
}

function RecurrenteForm({ r, onDone }: { r: Recurrente | null; onDone: () => void }) {
  const { data: cuentas = [] } = useCuentas();
  const { data: categorias = [] } = useCategorias();
  const [f, setF] = useState<RecurrenteIn>(
    r ?? {
      nombre: "",
      tipo: "gasto",
      cuenta_id: cuentas.find((c) => !c.archivada)?.id ?? 0,
      categoria_id: 0,
      monto: 0,
      frecuencia: "mensual",
      proxima_fecha: hoyISO(),
      activo: true,
      nota: "",
    },
  );
  const [error, setError] = useState<unknown>(null);
  const set = <K extends keyof RecurrenteIn>(k: K, v: RecurrenteIn[K]) => setF((x) => ({ ...x, [k]: v }));
  const cats = categorias.filter((c) => c.tipo === f.tipo && !c.archivada);
  const catEf = cats.some((c) => c.id === f.categoria_id) ? f.categoria_id : (cats[0]?.id ?? 0);
  const cuentaEf = f.cuenta_id || cuentas[0]?.id || 0;
  const moneda = cuentas.find((c) => c.id === cuentaEf)?.moneda_codigo;

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const body = { ...f, categoria_id: catEf, cuenta_id: cuentaEf };
    try {
      if (r) await api(`/recurrentes/${r.id}`, { method: "PUT", json: body });
      else await api("/recurrentes", { method: "POST", json: body });
      await refrescarTodo();
      onDone();
    } catch (err) {
      setError(err);
    }
  }
  async function borrar() {
    if (!r || !confirm("¿Borrar este recurrente? Los movimientos ya registrados se conservan.")) return;
    await api(`/recurrentes/${r.id}`, { method: "DELETE" });
    await refrescarTodo();
    onDone();
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-line text-sm">
        {(["gasto", "ingreso"] as const).map((t) => (
          <button
            type="button"
            key={t}
            onClick={() => set("tipo", t)}
            className={`cursor-pointer py-2 font-medium ${f.tipo === t ? (t === "gasto" ? "bg-neg text-white" : "bg-pos text-white") : "text-muted"}`}
          >
            {t === "gasto" ? "Gasto" : "Ingreso"}
          </button>
        ))}
      </div>
      <Field label="Nombre">
        <Input required autoFocus value={f.nombre} onChange={(e) => set("nombre", e.target.value)} placeholder="Ej: Internet, Alquiler, Salario" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Monto${moneda ? ` (${moneda})` : ""}`}>
          <Input type="number" step="0.01" min="0.01" required value={f.monto || ""} onChange={(e) => set("monto", Number(e.target.value))} />
        </Field>
        <Field label="Frecuencia">
          <Select value={f.frecuencia} onChange={(e) => set("frecuencia", e.target.value as RecurrenteIn["frecuencia"])}>
            {Object.entries(FRECUENCIAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Cuenta">
          <Select value={cuentaEf} onChange={(e) => set("cuenta_id", Number(e.target.value))}>
            {cuentas.filter((c) => !c.archivada || c.id === f.cuenta_id).map((c) => <option key={c.id} value={c.id}>{c.nombre} ({c.moneda_codigo})</option>)}
          </Select>
        </Field>
        <Field label="Categoría">
          <Select value={catEf} onChange={(e) => set("categoria_id", Number(e.target.value))}>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.icono} {c.nombre}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Próxima fecha">
        <Input type="date" required value={f.proxima_fecha} onChange={(e) => set("proxima_fecha", e.target.value)} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.activo} onChange={(e) => set("activo", e.target.checked)} /> Activo
      </label>
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary">Guardar</Button>
        <Button type="button" onClick={onDone}>Cancelar</Button>
        {r && <Button type="button" variant="danger" className="ml-auto" onClick={borrar}>Borrar</Button>}
      </div>
    </form>
  );
}
