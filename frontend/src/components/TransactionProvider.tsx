"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { api, refrescarTodo, useCategorias, useCuentas, useMonedas } from "@/lib/api";
import { dinero, hoyISO } from "@/lib/format";
import type { Movimiento, MovimientoIn, TipoMovimiento } from "@/lib/types";
import { Button, cx, ErrorMsg, Field, Input, Modal, Select } from "./ui";

type Abrir = (mov?: Movimiento | Partial<MovimientoIn>) => void;
const Ctx = createContext<Abrir>(() => {});

/** Hook para abrir el formulario de movimiento desde cualquier parte. */
export const useNuevoMovimiento = () => useContext(Ctx);

export function TransactionProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<{ open: boolean; mov?: Movimiento | Partial<MovimientoIn>; key: number }>({
    open: false,
    key: 0,
  });
  const abrir = useCallback<Abrir>((mov) => setEstado((s) => ({ open: true, mov, key: s.key + 1 })), []);
  const cerrar = () => setEstado((s) => ({ ...s, open: false }));
  return (
    <Ctx.Provider value={abrir}>
      {children}
      <Modal
        open={estado.open}
        onClose={cerrar}
        title={estado.mov && "id" in estado.mov ? "Editar movimiento" : "Nuevo movimiento"}
      >
        <MovimientoForm key={estado.key} inicial={estado.mov} onDone={cerrar} />
      </Modal>
    </Ctx.Provider>
  );
}

function MovimientoForm({ inicial, onDone }: { inicial?: Movimiento | Partial<MovimientoIn>; onDone: () => void }) {
  const { data: cuentas = [], isLoading: cargandoCuentas } = useCuentas();
  const { data: categorias = [] } = useCategorias();
  const { data: monedas = [] } = useMonedas();
  const editando = inicial && "id" in inicial ? (inicial as Movimiento) : null;
  const activas = cuentas.filter((c) => !c.archivada || c.id === inicial?.cuenta_id || c.id === inicial?.cuenta_destino_id);

  const [tipo, setTipo] = useState<TipoMovimiento>(inicial?.tipo ?? "gasto");
  const [fecha, setFecha] = useState(inicial?.fecha ?? hoyISO());
  const [cuentaId, setCuentaId] = useState<number | "">(inicial?.cuenta_id ?? activas[0]?.id ?? "");
  const [destinoId, setDestinoId] = useState<number | "">(inicial?.cuenta_destino_id ?? activas[1]?.id ?? "");
  const [monto, setMonto] = useState(inicial?.monto ? String(inicial.monto) : "");
  const [montoDestino, setMontoDestino] = useState(inicial?.monto_destino ? String(inicial.monto_destino) : "");
  const [destinoManual, setDestinoManual] = useState(!!editando);
  const [categoriaId, setCategoriaId] = useState<number | "">(inicial?.categoria_id ?? "");
  const [nota, setNota] = useState(inicial?.nota ?? "");
  const [error, setError] = useState<unknown>(null);
  const [guardando, setGuardando] = useState(false);

  // Si las cuentas llegaron después de montar el formulario, usar valores por defecto.
  const cuentaEf = cuentaId === "" ? (activas[0]?.id ?? "") : cuentaId;
  const destinoEf = destinoId === "" ? (activas.find((c) => c.id !== cuentaEf)?.id ?? "") : destinoId;
  const cuenta = cuentas.find((c) => c.id === cuentaEf);
  const destino = cuentas.find((c) => c.id === destinoEf);
  const cats = categorias.filter((c) => c.tipo === tipo && (!c.archivada || c.id === categoriaId));
  const catSel = cats.some((c) => c.id === categoriaId) ? categoriaId : (cats[0]?.id ?? "");
  const cambio = tipo === "transferencia" && cuenta && destino && cuenta.moneda_codigo !== destino.moneda_codigo;

  // Monto destino sugerido según las tasas actuales.
  const sugerido = useMemo(() => {
    if (!cuenta || !destino || !monto) return "";
    const t = (cod: string) => monedas.find((m) => m.codigo === cod)?.tasa_actual ?? 1;
    const v = (Number(monto) / t(cuenta.moneda_codigo)) * t(destino.moneda_codigo);
    return String(Math.round(v * 100) / 100);
  }, [cuenta, destino, monto, monedas]);
  const montoDestinoFinal = destinoManual ? montoDestino : sugerido;

  if (cargandoCuentas) return <div className="py-6 text-center text-sm text-muted">Cargando…</div>;
  if (!cuentas.length) {
    return (
      <div className="space-y-4 text-sm">
        <p>Primero necesitas crear al menos una cuenta.</p>
        <Link href="/accounts" className="font-medium text-primary underline" onClick={onDone}>
          Ir a Cuentas →
        </Link>
      </div>
    );
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    const body: MovimientoIn = {
      tipo,
      fecha,
      cuenta_id: Number(cuentaEf),
      monto: Number(monto),
      nota,
      ...(tipo === "transferencia"
        ? { cuenta_destino_id: Number(destinoEf), monto_destino: Number(montoDestinoFinal) || null }
        : { categoria_id: Number(catSel) }),
    };
    try {
      if (editando) await api(`/movimientos/${editando.id}`, { method: "PUT", json: body });
      else await api("/movimientos", { method: "POST", json: body });
      await refrescarTodo();
      onDone();
    } catch (err) {
      setError(err);
    } finally {
      setGuardando(false);
    }
  }

  async function eliminar() {
    if (!editando || !confirm("¿Eliminar este movimiento?")) return;
    await api(`/movimientos/${editando.id}`, { method: "DELETE" });
    await refrescarTodo();
    onDone();
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3">
      <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-line text-sm">
        {(["gasto", "ingreso", "transferencia"] as const).map((t) => (
          <button
            type="button"
            key={t}
            onClick={() => setTipo(t)}
            className={cx(
              "cursor-pointer py-2 font-medium",
              tipo === t
                ? t === "gasto"
                  ? "bg-neg text-white"
                  : t === "ingreso"
                    ? "bg-pos text-white"
                    : "bg-primary text-primary-fg"
                : "text-muted hover:bg-surface-2",
            )}
          >
            {t === "gasto" ? "Gasto" : t === "ingreso" ? "Ingreso" : "Transferencia"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label={`Monto${cuenta ? ` (${cuenta.moneda_codigo})` : ""}`}>
          <Input
            type="number"
            step="0.01"
            min="0.01"
            required
            autoFocus
            inputMode="decimal"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            className="text-lg font-semibold"
          />
        </Field>
        <Field label="Fecha">
          <Input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Field>
      </div>

      <Field label={tipo === "transferencia" ? "Desde la cuenta" : "Cuenta"}>
        <Select value={cuentaEf} onChange={(e) => setCuentaId(Number(e.target.value))} required>
          {activas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre} · {dinero(c.saldo, c.moneda_codigo)}
            </option>
          ))}
        </Select>
      </Field>

      {tipo === "transferencia" ? (
        <>
          <Field label="Hacia la cuenta">
            <Select value={destinoEf} onChange={(e) => { setDestinoId(Number(e.target.value)); setDestinoManual(false); }} required>
              {activas.map((c) => (
                <option key={c.id} value={c.id} disabled={c.id === cuentaEf}>
                  {c.nombre} ({c.moneda_codigo})
                </option>
              ))}
            </Select>
          </Field>
          {cambio && (
            <Field
              label={`Monto recibido (${destino!.moneda_codigo})`}
              hint="Calculado con tu tasa actual. Cámbialo si recibiste otra cantidad (la tasa real del cambio)."
            >
              <Input
                type="number"
                step="0.01"
                min="0.01"
                value={montoDestinoFinal}
                onChange={(e) => { setDestinoManual(true); setMontoDestino(e.target.value); }}
              />
              {monto && montoDestinoFinal && (
                <span className="text-xs text-muted">
                  Tasa efectiva: 1 {cuenta!.moneda_codigo} = {(Number(montoDestinoFinal) / Number(monto)).toFixed(4)}{" "}
                  {destino!.moneda_codigo}
                </span>
              )}
            </Field>
          )}
        </>
      ) : (
        <Field label="Categoría" grupo>
          <div className="flex flex-wrap gap-1.5">
            {cats.map((c) => (
              <button
                type="button"
                key={c.id}
                onClick={() => setCategoriaId(c.id)}
                className={cx(
                  "cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition",
                  catSel === c.id ? "text-white" : "border-line text-fg hover:bg-surface-2",
                )}
                style={catSel === c.id ? { background: c.color, borderColor: c.color } : undefined}
              >
                {c.icono} {c.nombre}
              </button>
            ))}
          </div>
        </Field>
      )}

      <Field label="Nota (opcional)">
        <Input value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} placeholder="Ej: mercado, gasolina, regalo…" />
      </Field>

      <ErrorMsg error={error} />

      <div className="mt-1 flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar"}
        </Button>
        <Button type="button" onClick={onDone}>Cancelar</Button>
        {editando && (
          <Button type="button" variant="danger" className="ml-auto" onClick={eliminar}>
            Eliminar
          </Button>
        )}
      </div>
    </form>
  );
}
