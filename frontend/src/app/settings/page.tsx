"use client";

import { useRef, useState } from "react";
import { Badge, Button, Card, Dot, ErrorMsg, Field, Input, Loading, Modal, PageHeader, Select } from "@/components/ui";
import { api, refrescarTodo, useCategorias, useConfig, useMonedas, useTasas } from "@/lib/api";
import { fechaCorta, hoyISO } from "@/lib/format";
import type { Categoria, CategoriaIn, Moneda } from "@/lib/types";

export default function AjustesPage() {
  return (
    <>
      <PageHeader title="Ajustes" />
      <div className="grid gap-5 lg:grid-cols-2">
        <MonedasCard />
        <CategoriasCard />
        <DatosCard />
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ Monedas */

function MonedasCard() {
  const { data: monedas } = useMonedas();
  const { data: config } = useConfig();
  const [historial, setHistorial] = useState<Moneda | null>(null);
  const [nueva, setNueva] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!monedas || !config) return <Card title="Monedas y tasas"><Loading /></Card>;
  const base = config.moneda_base;

  async function cambiarBase(codigo: string) {
    if (!confirm(`¿Usar ${codigo} como moneda principal? Todas las tasas se recalcularán respecto a ${codigo}.`)) return;
    try {
      await api("/config", { method: "PUT", json: { moneda_base: codigo } });
      await refrescarTodo();
    } catch (e) {
      setError(e);
    }
  }

  async function borrar(codigo: string) {
    if (!confirm(`¿Borrar la moneda ${codigo}?`)) return;
    try {
      await api(`/monedas/${codigo}`, { method: "DELETE" });
      await refrescarTodo();
    } catch (e) {
      setError(e);
    }
  }

  return (
    <Card title="Monedas y tasas de cambio" actions={<Button size="sm" onClick={() => setNueva(true)}>+ Moneda</Button>}>
      <Field label="Moneda principal" hint="Todos los totales, análisis y proyecciones se expresan en esta moneda.">
        <Select value={base} onChange={(e) => cambiarBase(e.target.value)}>
          {monedas.map((m) => <option key={m.codigo} value={m.codigo}>{m.codigo} — {m.nombre}</option>)}
        </Select>
      </Field>
      <p className="mt-3 mb-2 text-xs text-muted">
        La tasa indica cuántas unidades de cada moneda equivalen a <b>1 {base}</b>. Cuando cambie (por ejemplo, la tasa
        informal), registra una nueva: los movimientos pasados conservan la tasa de su fecha.
      </p>
      <ErrorMsg error={error} />
      <div className="mt-2">
        {monedas.map((m) => (
          <TasaRow key={`${m.codigo}-${m.tasa_actual}`} m={m} base={base} onHistorial={() => setHistorial(m)} onBorrar={() => borrar(m.codigo)} />
        ))}
      </div>
      <Modal open={!!historial} onClose={() => setHistorial(null)} title={`Historial de tasas · ${historial?.codigo}`}>
        {historial && <HistorialTasas m={historial} base={base} />}
      </Modal>
      <Modal open={nueva} onClose={() => setNueva(false)} title="Nueva moneda">
        {nueva && <NuevaMonedaForm base={base} onDone={() => setNueva(false)} />}
      </Modal>
    </Card>
  );
}

function TasaRow({ m, base, onHistorial, onBorrar }: { m: Moneda; base: string; onHistorial: () => void; onBorrar: () => void }) {
  const [valor, setValor] = useState(String(m.tasa_actual));
  const [guardado, setGuardado] = useState(false);
  const cambiado = Number(valor) !== m.tasa_actual && Number(valor) > 0;

  async function guardar() {
    await api(`/monedas/${m.codigo}/tasas`, { method: "POST", json: { fecha: hoyISO(), tasa: Number(valor) } });
    await refrescarTodo();
    setGuardado(true);
    setTimeout(() => setGuardado(false), 1500);
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line py-2.5 last:border-0">
      <div className="w-28">
        <div className="font-semibold">{m.codigo} {m.es_base && <Badge>principal</Badge>}</div>
        <div className="truncate text-xs text-muted">{m.nombre}</div>
      </div>
      {m.es_base ? (
        <span className="flex-1 text-sm text-muted">1 {base} = 1 {base}</span>
      ) : (
        <>
          <span className="text-sm text-muted">1 {base} =</span>
          <Input type="number" step="any" min="0" value={valor} onChange={(e) => setValor(e.target.value)} className="w-28" />
          <span className="text-sm text-muted">{m.codigo}</span>
          {cambiado && <Button size="sm" variant="primary" onClick={guardar}>Guardar</Button>}
          {guardado && <span className="text-xs text-pos">✓ Guardado</span>}
          <span className="ml-auto flex gap-1">
            <Button size="sm" variant="ghost" onClick={onHistorial} title={m.fecha_tasa ? `Última: ${fechaCorta(m.fecha_tasa)}` : ""}>Historial</Button>
            <Button size="sm" variant="ghost" onClick={onBorrar}>✕</Button>
          </span>
        </>
      )}
    </div>
  );
}

function HistorialTasas({ m, base }: { m: Moneda; base: string }) {
  const { data: tasas } = useTasas(m.codigo);
  const [fecha, setFecha] = useState(hoyISO());
  const [tasa, setTasa] = useState("");
  const [error, setError] = useState<unknown>(null);

  async function agregar(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api(`/monedas/${m.codigo}/tasas`, { method: "POST", json: { fecha, tasa: Number(tasa) } });
      setTasa("");
      await refrescarTodo();
    } catch (err) {
      setError(err);
    }
  }
  async function borrar(id: number) {
    try {
      await api(`/tasas/${id}`, { method: "DELETE" });
      await refrescarTodo();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        Cada movimiento se convierte con la tasa vigente en su fecha. Puedes añadir tasas de fechas pasadas para que el
        historial sea exacto.
      </p>
      <form onSubmit={agregar} className="flex flex-wrap items-end gap-2">
        <Field label="Fecha"><Input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} /></Field>
        <Field label={`1 ${base} = ? ${m.codigo}`}><Input type="number" step="any" min="0" required value={tasa} onChange={(e) => setTasa(e.target.value)} className="w-32" /></Field>
        <Button type="submit" variant="primary">Añadir</Button>
      </form>
      <ErrorMsg error={error} />
      <div className="max-h-72 overflow-y-auto">
        {tasas?.map((t) => (
          <div key={t.id} className="flex items-center gap-3 border-b border-line py-1.5 text-sm last:border-0">
            <span className="flex-1">{fechaCorta(t.fecha)}</span>
            <span className="num font-medium">{t.tasa} {m.codigo}</span>
            <Button size="sm" variant="ghost" onClick={() => borrar(t.id)}>✕</Button>
          </div>
        ))}
      </div>
    </div>
  );
}

function NuevaMonedaForm({ base, onDone }: { base: string; onDone: () => void }) {
  const [codigo, setCodigo] = useState("");
  const [nombre, setNombre] = useState("");
  const [tasa, setTasa] = useState("");
  const [error, setError] = useState<unknown>(null);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/monedas", { method: "POST", json: { codigo, nombre, tasa: Number(tasa) } });
      await refrescarTodo();
      onDone();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Código"><Input required maxLength={10} value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="MLC, MXN, BTC…" /></Field>
        <Field label="Nombre"><Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Moneda libremente convertible" /></Field>
      </div>
      <Field label={`Tasa: 1 ${base} = ? ${codigo || "…"}`}>
        <Input type="number" step="any" min="0" required value={tasa} onChange={(e) => setTasa(e.target.value)} />
      </Field>
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary">Crear</Button>
        <Button type="button" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  );
}

/* --------------------------------------------------------------- Categorías */

function CategoriasCard() {
  const { data: categorias } = useCategorias();
  const [editando, setEditando] = useState<Categoria | "nueva" | null>(null);
  if (!categorias) return <Card title="Categorías"><Loading /></Card>;

  return (
    <Card title="Categorías" actions={<Button size="sm" onClick={() => setEditando("nueva")}>+ Categoría</Button>}>
      {(["gasto", "ingreso"] as const).map((tipo) => (
        <div key={tipo} className="mb-3">
          <div className="mb-1 text-xs font-semibold text-muted">{tipo === "gasto" ? "Gastos" : "Ingresos"}</div>
          <div className="flex flex-wrap gap-1.5">
            {categorias.filter((c) => c.tipo === tipo).map((c) => (
              <button
                key={c.id}
                onClick={() => setEditando(c)}
                className={`flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs hover:bg-surface-2 ${c.archivada ? "opacity-50" : ""}`}
              >
                <Dot color={c.color} /> {c.icono} {c.nombre}
              </button>
            ))}
          </div>
        </div>
      ))}
      <Modal open={!!editando} onClose={() => setEditando(null)} title={editando === "nueva" ? "Nueva categoría" : "Editar categoría"}>
        {editando && <CategoriaForm c={editando === "nueva" ? null : editando} todas={categorias} onDone={() => setEditando(null)} />}
      </Modal>
    </Card>
  );
}

function CategoriaForm({ c, todas, onDone }: { c: Categoria | null; todas: Categoria[]; onDone: () => void }) {
  const [f, setF] = useState<CategoriaIn>(
    c ?? { nombre: "", tipo: "gasto", color: "#3d6df2", icono: "", excluir_de_analisis: false, archivada: false },
  );
  const [moverA, setMoverA] = useState<number | "">("");
  const [error, setError] = useState<unknown>(null);
  const set = <K extends keyof CategoriaIn>(k: K, v: CategoriaIn[K]) => setF((x) => ({ ...x, [k]: v }));
  const alternativas = todas.filter((x) => x.tipo === f.tipo && x.id !== c?.id);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (c) await api(`/categorias/${c.id}`, { method: "PUT", json: f });
      else await api("/categorias", { method: "POST", json: f });
      await refrescarTodo();
      onDone();
    } catch (err) {
      setError(err);
    }
  }
  async function borrar() {
    if (!c || !confirm(`¿Borrar «${c.nombre}»?`)) return;
    try {
      await api(`/categorias/${c.id}${moverA ? `?mover_a=${moverA}` : ""}`, { method: "DELETE" });
      await refrescarTodo();
      onDone();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3">
      <div className="grid grid-cols-[1fr_auto_auto] gap-3">
        <Field label="Nombre"><Input required autoFocus value={f.nombre} onChange={(e) => set("nombre", e.target.value)} /></Field>
        <Field label="Icono"><Input value={f.icono} maxLength={4} onChange={(e) => set("icono", e.target.value)} className="w-16 text-center" placeholder="🙂" /></Field>
        <Field label="Color"><Input type="color" value={f.color} onChange={(e) => set("color", e.target.value)} className="h-[38px] w-14 p-1" /></Field>
      </div>
      <Field label="Tipo">
        <Select value={f.tipo} onChange={(e) => set("tipo", e.target.value as CategoriaIn["tipo"])}>
          <option value="gasto">Gasto</option>
          <option value="ingreso">Ingreso</option>
        </Select>
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.excluir_de_analisis} onChange={(e) => set("excluir_de_analisis", e.target.checked)} />
        Excluir del análisis (por ejemplo, ajustes o movimientos que no son gasto real)
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.archivada} onChange={(e) => set("archivada", e.target.checked)} />
        Archivada (no aparece al registrar movimientos)
      </label>
      {c && (
        <Field label="Al borrar, mover sus movimientos a" hint="Solo necesario si la categoría tiene movimientos.">
          <Select value={moverA} onChange={(e) => setMoverA(e.target.value ? Number(e.target.value) : "")}>
            <option value="">—</option>
            {alternativas.map((x) => <option key={x.id} value={x.id}>{x.icono} {x.nombre}</option>)}
          </Select>
        </Field>
      )}
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary">Guardar</Button>
        <Button type="button" onClick={onDone}>Cancelar</Button>
        {c && <Button type="button" variant="danger" className="ml-auto" onClick={borrar}>Borrar</Button>}
      </div>
    </form>
  );
}

/* -------------------------------------------------------------------- Datos */

function DatosCard() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function exportar() {
    const data = await api("/datos/exportar");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `mis-cuentas-${hoyISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importar(file: File) {
    setError(null);
    setMsg(null);
    try {
      const data = JSON.parse(await file.text());
      if (!confirm("Esto reemplazará TODOS tus datos actuales por los del respaldo. ¿Continuar?")) return;
      const r = await api<{ movimientos: number }>("/datos/importar", { method: "POST", json: data });
      await refrescarTodo();
      setMsg(`Respaldo importado (${r.movimientos} movimientos).`);
    } catch (e) {
      setError(e);
    }
  }

  async function borrarTodo() {
    if (!confirm("¿Borrar TODOS los datos? Exporta un respaldo antes si lo necesitas.")) return;
    if (prompt('Escribe "BORRAR" para confirmar') !== "BORRAR") return;
    await api("/datos/todo", { method: "DELETE" });
    await refrescarTodo();
    setMsg("Datos borrados.");
  }

  return (
    <Card title="Datos y respaldo" className="lg:col-span-2">
      <p className="mb-3 text-sm text-muted">
        Tus datos se guardan en una base de datos SQLite en tu computadora (<code>backend/cuentas.db</code>). Exporta un
        respaldo de vez en cuando.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={exportar}>⬇️ Exportar respaldo (JSON)</Button>
        <Button onClick={() => fileRef.current?.click()}>⬆️ Importar respaldo</Button>
        <a href="/api/datos/movimientos.csv"><Button>📄 Exportar movimientos (CSV)</Button></a>
        <Button variant="danger" onClick={borrarTodo} className="ml-auto">Borrar todo</Button>
        <input
          ref={fileRef}
          type="file"
          accept=".json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importar(f);
            e.target.value = "";
          }}
        />
      </div>
      {msg && <p className="mt-3 text-sm text-pos">{msg}</p>}
      <div className="mt-3"><ErrorMsg error={error} /></div>
    </Card>
  );
}
