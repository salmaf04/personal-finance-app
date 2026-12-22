"use client";

import { useState } from "react";
import { Badge, Button, Card, Dot, Empty, ErrorMsg, Field, Input, Loading, Modal, Money, PageHeader, Select } from "@/components/ui";
import { api, refrescarTodo, useConfig, useCuentas, useMonedas } from "@/lib/api";
import { dinero, TIPOS_CUENTA } from "@/lib/format";
import type { Cuenta, CuentaIn } from "@/lib/types";

const COLORES = ["#3d6df2", "#18a058", "#e8590c", "#9b51e0", "#d6336c", "#0ca5b0", "#e2b93b", "#6b7280"];

export default function CuentasPage() {
  const { data: cuentas } = useCuentas();
  const { data: config } = useConfig();
  const [editando, setEditando] = useState<Cuenta | "nueva" | null>(null);
  const [ajustando, setAjustando] = useState<Cuenta | null>(null);
  const base = config?.moneda_base ?? "";

  if (!cuentas) return <Loading />;
  const activas = cuentas.filter((c) => !c.archivada);
  const archivadas = cuentas.filter((c) => c.archivada);

  const fila = (c: Cuenta) => (
    <div key={c.id} className="flex flex-wrap items-center gap-3 border-b border-line py-3 last:border-0">
      <Dot color={c.color} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 font-medium">
          {c.nombre} <Badge>{c.moneda_codigo}</Badge> <Badge>{TIPOS_CUENTA[c.tipo]}</Badge>
          {!c.incluir_en_total && <Badge>No suma al total</Badge>}
        </div>
        <div className="text-xs text-muted">
          {c.num_movimientos} movimientos · saldo inicial {dinero(c.saldo_inicial, c.moneda_codigo)}
        </div>
      </div>
      <div className="text-right">
        <Money value={c.saldo} moneda={c.moneda_codigo} className={c.saldo < 0 ? "font-semibold text-neg" : "font-semibold"} />
        {c.moneda_codigo !== base && <div className="num text-xs text-muted">≈ {dinero(c.saldo_base, base)}</div>}
      </div>
      <div className="flex gap-1">
        <Button size="sm" onClick={() => setAjustando(c)} title="Corregir el saldo con lo que realmente tienes">Ajustar saldo</Button>
        <Button size="sm" onClick={() => setEditando(c)}>Editar</Button>
      </div>
    </div>
  );

  return (
    <>
      <PageHeader title="Cuentas">
        <Button variant="primary" onClick={() => setEditando("nueva")}>+ Nueva cuenta</Button>
      </PageHeader>
      <p className="mb-4 text-sm text-muted">
        Cada cuenta tiene una sola moneda. Si guardas ahorros en USD y en EUR, crea una cuenta para cada una (por ejemplo,
        «Ahorro USD» y «Ahorro EUR»). Puedes tener efectivo, tarjetas, bancos, inversiones… como prefieras organizarte.
      </p>
      <Card className="mb-5">
        {activas.length ? activas.map(fila) : <Empty>No tienes cuentas todavía.</Empty>}
      </Card>
      {archivadas.length > 0 && (
        <Card title="Archivadas">{archivadas.map(fila)}</Card>
      )}

      <Modal open={!!editando} onClose={() => setEditando(null)} title={editando === "nueva" ? "Nueva cuenta" : "Editar cuenta"}>
        {editando && <CuentaForm cuenta={editando === "nueva" ? null : editando} onDone={() => setEditando(null)} />}
      </Modal>
      <Modal open={!!ajustando} onClose={() => setAjustando(null)} title="Ajustar saldo">
        {ajustando && <AjusteForm cuenta={ajustando} onDone={() => setAjustando(null)} />}
      </Modal>
    </>
  );
}

function CuentaForm({ cuenta, onDone }: { cuenta: Cuenta | null; onDone: () => void }) {
  const { data: monedas = [] } = useMonedas();
  const [f, setF] = useState<CuentaIn>(
    cuenta ?? {
      nombre: "",
      tipo: "efectivo",
      moneda_codigo: monedas.find((m) => m.es_base)?.codigo ?? "USD",
      saldo_inicial: 0,
      color: COLORES[0],
      incluir_en_total: true,
      archivada: false,
      orden: 0,
    },
  );
  const [error, setError] = useState<unknown>(null);
  const set = <K extends keyof CuentaIn>(k: K, v: CuentaIn[K]) => setF((x) => ({ ...x, [k]: v }));

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (cuenta) await api(`/cuentas/${cuenta.id}`, { method: "PUT", json: f });
      else await api("/cuentas", { method: "POST", json: f });
      await refrescarTodo();
      onDone();
    } catch (err) {
      setError(err);
    }
  }

  async function borrar() {
    if (!cuenta) return;
    const msg = cuenta.num_movimientos
      ? `Esta cuenta tiene ${cuenta.num_movimientos} movimientos que también se borrarán. Si solo ya no la usas, mejor archívala. ¿Borrar de todos modos?`
      : "¿Borrar esta cuenta?";
    if (!confirm(msg)) return;
    await api(`/cuentas/${cuenta.id}`, { method: "DELETE" });
    await refrescarTodo();
    onDone();
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3">
      <Field label="Nombre">
        <Input required autoFocus value={f.nombre} onChange={(e) => set("nombre", e.target.value)} placeholder="Ej: Tarjeta CUP, Efectivo USD, Ahorro EUR" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tipo">
          <Select value={f.tipo} onChange={(e) => set("tipo", e.target.value as CuentaIn["tipo"])}>
            {Object.entries(TIPOS_CUENTA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Moneda" hint={cuenta?.num_movimientos ? "No se puede cambiar: tiene movimientos" : undefined}>
          <Select value={f.moneda_codigo} disabled={!!cuenta?.num_movimientos} onChange={(e) => set("moneda_codigo", e.target.value)}>
            {monedas.map((m) => <option key={m.codigo} value={m.codigo}>{m.codigo} — {m.nombre}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Saldo inicial" hint="Lo que tenías en esta cuenta al empezar a usar la app.">
        <Input type="number" step="0.01" value={f.saldo_inicial} onChange={(e) => set("saldo_inicial", Number(e.target.value))} />
      </Field>
      <Field label="Color" grupo>
        <div className="flex gap-2">
          {COLORES.map((c) => (
            <button
              type="button"
              key={c}
              onClick={() => set("color", c)}
              className="size-7 cursor-pointer rounded-full border-2"
              style={{ background: c, borderColor: f.color === c ? "var(--fg)" : "transparent" }}
              aria-label={c}
            />
          ))}
        </div>
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.incluir_en_total} onChange={(e) => set("incluir_en_total", e.target.checked)} />
        Sumar al patrimonio total
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.archivada} onChange={(e) => set("archivada", e.target.checked)} />
        Archivada (ya no la uso, pero conservo su historial)
      </label>
      <ErrorMsg error={error} />
      <div className="mt-1 flex gap-2">
        <Button type="submit" variant="primary">Guardar</Button>
        <Button type="button" onClick={onDone}>Cancelar</Button>
        {cuenta && <Button type="button" variant="danger" className="ml-auto" onClick={borrar}>Borrar</Button>}
      </div>
    </form>
  );
}

function AjusteForm({ cuenta, onDone }: { cuenta: Cuenta; onDone: () => void }) {
  const [real, setReal] = useState(String(Math.round(cuenta.saldo * 100) / 100));
  const [error, setError] = useState<unknown>(null);
  const diff = Number(real) - cuenta.saldo;

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api(`/cuentas/${cuenta.id}/ajustar`, { method: "POST", json: { saldo_real: Number(real) } });
      await refrescarTodo();
      onDone();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3 text-sm">
      <p>
        Saldo según la app en <b>{cuenta.nombre}</b>: <Money value={cuenta.saldo} moneda={cuenta.moneda_codigo} className="font-semibold" />
      </p>
      <Field label={`¿Cuánto tienes realmente? (${cuenta.moneda_codigo})`}>
        <Input type="number" step="0.01" autoFocus value={real} onChange={(e) => setReal(e.target.value)} />
      </Field>
      {Math.abs(diff) >= 0.005 && (
        <p className="text-muted">
          Se registrará un ajuste de <Money value={Math.abs(diff)} moneda={cuenta.moneda_codigo} signed={diff > 0 ? "pos" : "neg"} />. Los
          ajustes no cuentan en el análisis de gastos.
        </p>
      )}
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={Math.abs(diff) < 0.005}>Ajustar</Button>
        <Button type="button" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  );
}
