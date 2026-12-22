"use client";

import { useState } from "react";
import { api, refrescarTodo, useCuentas, usePendientes } from "@/lib/api";
import { fechaCorta } from "@/lib/format";
import { Button, Money } from "./ui";

/** Avisa de los gastos/ingresos recurrentes que ya tocan y permite registrarlos con un clic. */
export function PendingBanner() {
  const { data: pendientes } = usePendientes();
  const { data: cuentas } = useCuentas();
  const [ocupado, setOcupado] = useState<number | null>(null);
  if (!pendientes?.length) return null;

  async function accion(id: number, tipo: "registrar" | "saltar") {
    setOcupado(id);
    try {
      await api(`/recurrentes/${id}/${tipo}`, { method: "POST", json: tipo === "registrar" ? {} : undefined });
      await refrescarTodo();
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className="mb-5 rounded-xl border border-warn/50 bg-warn/10 p-4">
      <div className="mb-2 text-sm font-semibold">🔁 Movimientos recurrentes pendientes de registrar</div>
      <div className="space-y-2">
        {pendientes.map((r) => {
          const c = cuentas?.find((x) => x.id === r.cuenta_id);
          return (
            <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="flex-1">
                <b>{r.nombre}</b> <span className="text-muted">· {fechaCorta(r.proxima_fecha)} · {c?.nombre}</span>
              </span>
              <Money value={r.monto} moneda={c?.moneda_codigo} signed={r.tipo === "gasto" ? "neg" : "pos"} className="font-semibold" />
              <Button size="sm" variant="primary" disabled={ocupado === r.id} onClick={() => accion(r.id, "registrar")}>
                Registrar
              </Button>
              <Button size="sm" variant="ghost" disabled={ocupado === r.id} onClick={() => accion(r.id, "saltar")}>
                Omitir
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
