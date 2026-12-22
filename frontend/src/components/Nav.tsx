"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePending } from "@/lib/api";
import { useNewTransaction } from "./TransactionProvider";
import { cx } from "./ui";
import { useT } from "@/lib/i18n";

const LINKS = [
  { href: "/", label: "nav.summary", icon: "🏠" },
  { href: "/transactions", label: "nav.transactions", icon: "📋" },
  { href: "/accounts", label: "nav.accounts", icon: "💳" },
  { href: "/analysis", label: "nav.analysis", icon: "📊" },
  { href: "/projection", label: "nav.projection", icon: "🔮" },
  { href: "/budgets", label: "nav.budgets", icon: "🎯" },
  { href: "/recurring", label: "nav.recurring", icon: "🔁" },
  { href: "/settings", label: "nav.settings", icon: "⚙️" },
];

export function Nav() {
  const t = useT();
  const path = usePathname();
  const newTransaction = useNewTransaction();
  const { data: pending } = usePending();
  return (
    <aside className="sticky top-0 z-10 flex shrink-0 flex-col gap-1 border-b border-line bg-surface p-3 md:h-screen md:w-56 md:border-r md:border-b-0">
      <div className="mb-2 hidden items-center gap-2 px-2 py-1 md:flex">
        <span className="text-2xl">💰</span>
        <span className="text-lg font-bold">{t("nav.personal_finance")}</span>
      </div>
      <button
        onClick={() => newTransaction()}
        className="mb-2 hidden cursor-pointer rounded-lg bg-primary px-3 py-2.5 text-sm font-semibold text-primary-fg hover:brightness-110 md:block"
      >
        {t("common.new_transaction")}
      </button>
      <nav className="flex gap-1 overflow-x-auto md:flex-col">
        {LINKS.map((l) => {
          const active = l.href === "/" ? path === "/" : path.startsWith(l.href);
          const badge = l.href === "/recurring" && pending?.length ? pending.length : 0;
          return (
            <Link
              key={l.href}
              href={l.href}
              className={cx(
                "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition",
                active ? "bg-primary/12 text-primary" : "text-muted hover:bg-surface-2 hover:text-fg",
              )}
            >
              <span>{l.icon}</span>
              <span>{t(l.label)}</span>
              {badge > 0 && (
                <span className="ml-auto rounded-full bg-warn px-1.5 text-[11px] font-bold text-black">{badge}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <button
        onClick={() => newTransaction()}
        aria-label={t("common.new_transaction_2")}
        className="fixed right-5 bottom-5 z-20 flex size-14 cursor-pointer items-center justify-center rounded-full bg-primary text-3xl text-primary-fg shadow-lg md:hidden"
      >
        +
      </button>
    </aside>
  );
}
