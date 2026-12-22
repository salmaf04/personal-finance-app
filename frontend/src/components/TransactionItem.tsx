"use client";

import type { Categoria, Cuenta, Movimiento } from "@/lib/types";
import { dinero, fechaCorta } from "@/lib/format";
import { useNuevoMovimiento } from "./TransactionProvider";
import { Money } from "./ui";

export function TransactionItem({
  m,
  cuentas,
  categorias,
  base,
  mostrarFecha = true,
}: {
  m: Movimiento;
  cuentas: Map<number, Cuenta>;
  categorias: Map<number, Categoria>;
  base: string;
  mostrarFecha?: boolean;
}) {
  const abrir = useNuevoMovimiento();
  const c = cuentas.get(m.cuenta_id);
  const moneda = c?.moneda_codigo ?? "";
  let icono: string, titulo: string, color: string, detalle: string;

  if (m.tipo === "transferencia") {
    const d = cuentas.get(m.cuenta_destino_id ?? -1);
    const cambio = d && c && d.moneda_codigo !== c.moneda_codigo;
    icono = cambio ? "💱" : "⇄";
    titulo = `${c?.nombre ?? "?"} → ${d?.nombre ?? "?"}`;
    color = "var(--primary)";
    detalle = cambio ? `Cambio · recibido ${dinero(m.monto_destino ?? 0, d!.moneda_codigo)}` : "Transferencia";
  } else {
    const cat = categorias.get(m.categoria_id ?? -1);
    icono = cat?.icono || "•";
    titulo = m.nota || cat?.nombre || "Sin categoría";
    color = cat?.color ?? "#888";
    detalle = `${m.nota ? `${cat?.nombre ?? ""} · ` : ""}${c?.nombre ?? "?"}`;
  }

  return (
    <button
      onClick={() => abrir(m)}
      className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 text-left transition hover:bg-surface-2"
    >
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-full text-base"
        style={{ background: `color-mix(in srgb, ${color} 18%, transparent)` }}
      >
        {icono}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{titulo}</span>
        <span className="block truncate text-xs text-muted">
          {detalle}
          {mostrarFecha && ` · ${fechaCorta(m.fecha)}`}
          {m.recurrente_id ? " · 🔁" : ""}
        </span>
      </span>
      <span className="text-right">
        <Money
          value={m.monto}
          moneda={moneda}
          signed={m.tipo === "gasto" ? "neg" : m.tipo === "ingreso" ? "pos" : undefined}
          className="block text-sm font-semibold"
        />
        {m.tipo !== "transferencia" && moneda !== base && (
          <span className="num block text-xs text-muted">≈ {dinero(m.valor_base, base)}</span>
        )}
      </span>
    </button>
  );
}

export function useMapas(cuentas?: Cuenta[], categorias?: Categoria[]) {
  return {
    cuentasMap: new Map((cuentas ?? []).map((c) => [c.id, c])),
    categoriasMap: new Map((categorias ?? []).map((c) => [c.id, c])),
  };
}
