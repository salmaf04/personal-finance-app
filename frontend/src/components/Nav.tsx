"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePendientes } from "@/lib/api";
import { useNuevoMovimiento } from "./TransactionProvider";
import { cx } from "./ui";

const LINKS = [
  { href: "/", label: "Resumen", icon: "🏠" },
  { href: "/transactions", label: "Movimientos", icon: "📋" },
  { href: "/accounts", label: "Cuentas", icon: "💳" },
  { href: "/analysis", label: "Análisis", icon: "📊" },
  { href: "/projection", label: "Proyección", icon: "🔮" },
  { href: "/budgets", label: "Presupuestos", icon: "🎯" },
  { href: "/recurring", label: "Recurrentes", icon: "🔁" },
  { href: "/settings", label: "Ajustes", icon: "⚙️" },
];

export function Nav() {
  const path = usePathname();
  const nuevo = useNuevoMovimiento();
  const { data: pendientes } = usePendientes();
  return (
    <aside className="sticky top-0 z-10 flex shrink-0 flex-col gap-1 border-b border-line bg-surface p-3 md:h-screen md:w-56 md:border-r md:border-b-0">
      <div className="mb-2 hidden items-center gap-2 px-2 py-1 md:flex">
        <span className="text-2xl">💰</span>
        <span className="text-lg font-bold">Mis Cuentas</span>
      </div>
      <button
        onClick={() => nuevo()}
        className="mb-2 hidden cursor-pointer rounded-lg bg-primary px-3 py-2.5 text-sm font-semibold text-primary-fg hover:brightness-110 md:block"
      >
        + Nuevo movimiento
      </button>
      <nav className="flex gap-1 overflow-x-auto md:flex-col">
        {LINKS.map((l) => {
          const activo = l.href === "/" ? path === "/" : path.startsWith(l.href);
          const badge = l.href === "/recurring" && pendientes?.length ? pendientes.length : 0;
          return (
            <Link
              key={l.href}
              href={l.href}
              className={cx(
                "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition",
                activo ? "bg-primary/12 text-primary" : "text-muted hover:bg-surface-2 hover:text-fg",
              )}
            >
              <span>{l.icon}</span>
              <span>{l.label}</span>
              {badge > 0 && (
                <span className="ml-auto rounded-full bg-warn px-1.5 text-[11px] font-bold text-black">{badge}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <button
        onClick={() => nuevo()}
        aria-label="Nuevo movimiento"
        className="fixed right-5 bottom-5 z-20 flex size-14 cursor-pointer items-center justify-center rounded-full bg-primary text-3xl text-primary-fg shadow-lg md:hidden"
      >
        +
      </button>
    </aside>
  );
}
