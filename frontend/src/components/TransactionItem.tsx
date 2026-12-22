"use client";

import type { Category, Account, Transaction } from "@/lib/types";
import { formatMoney, shortDate } from "@/lib/format";
import { useNewTransaction } from "./TransactionProvider";
import { Money } from "./ui";
import { useT, useTx } from "@/lib/i18n";

export function TransactionItem({
  m,
  accounts,
  categories,
  base,
  showDate = true,
}: {
  m: Transaction;
  accounts: Map<number, Account>;
  categories: Map<number, Category>;
  base: string;
  showDate?: boolean;
}) {
  const t = useT();
  const tx = useTx();
  const openForm = useNewTransaction();
  const c = accounts.get(m.account_id);
  const currency = c?.currency_code ?? "";
  let icon: string, title: string, color: string, detail: string;

  if (m.type === "transfer") {
    const d = accounts.get(m.destination_account_id ?? -1);
    const exchange = d && c && d.currency_code !== c.currency_code;
    icon = exchange ? "💱" : "⇄";
    title = `${c?.name ?? "?"} → ${d?.name ?? "?"}`;
    color = "var(--primary)";
    detail = exchange ? t("transactionItem.exchange_received", { amount: formatMoney(m.destination_amount ?? 0, d!.currency_code) }) : t("common.transfer");
  } else {
    const cat = categories.get(m.category_id ?? -1);
    icon = cat?.icon || "•";
    title = (m.note ? tx("data", m.note) : "") || (cat ? tx("data", cat.name) : "") || t("transactionItem.no_category");
    color = cat?.color ?? "#888";
    detail = `${m.note ? `${cat ? tx("data", cat.name) : ""} · ` : ""}${c?.name ?? "?"}`;
  }

  return (
    <button
      onClick={() => openForm(m)}
      className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 text-left transition hover:bg-surface-2"
    >
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-full text-base"
        style={{ background: `color-mix(in srgb, ${color} 18%, transparent)` }}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{title}</span>
        <span className="block truncate text-xs text-muted">
          {detail}
          {showDate && ` · ${shortDate(m.date)}`}
          {m.recurring_id ? " · 🔁" : ""}
        </span>
      </span>
      <span className="text-right">
        <Money
          value={m.amount}
          currency={currency}
          signed={m.type === "expense" ? "neg" : m.type === "income" ? "pos" : undefined}
          className="block text-sm font-semibold"
        />
        {m.type !== "transfer" && currency !== base && (
          <span className="num block text-xs text-muted">≈ {formatMoney(m.base_value, base)}</span>
        )}
      </span>
    </button>
  );
}

export function useMaps(accounts?: Account[], categories?: Category[]) {
  return {
    accountsMap: new Map((accounts ?? []).map((c) => [c.id, c])),
    categoriesMap: new Map((categories ?? []).map((c) => [c.id, c])),
  };
}
