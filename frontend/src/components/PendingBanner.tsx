"use client";

import { useState } from "react";
import { api, refreshAll, useAccounts, usePending } from "@/lib/api";
import { shortDate } from "@/lib/format";
import { Button, Money } from "./ui";
import { useT } from "@/lib/i18n";

/** Notifies about recurring expenses/income that are due and lets you record them with one click. */
export function PendingBanner() {
  const t = useT();
  const { data: pending } = usePending();
  const { data: accounts } = useAccounts();
  const [busy, setBusy] = useState<number | null>(null);
  if (!pending?.length) return null;

  async function action(id: number, type: "record" | "skip") {
    setBusy(id);
    try {
      await api(`/recurring/${id}/${type}`, { method: "POST", json: type === "record" ? {} : undefined });
      await refreshAll();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mb-5 rounded-xl border border-warn/50 bg-warn/10 p-4">
      <div className="mb-2 text-sm font-semibold">{t("pending.recurring_transactions_pending_to_record")}</div>
      <div className="space-y-2">
        {pending.map((r) => {
          const c = accounts?.find((x) => x.id === r.account_id);
          return (
            <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="flex-1">
                <b>{r.name}</b> <span className="text-muted">· {shortDate(r.next_date)} · {c?.name}</span>
              </span>
              <Money value={r.amount} currency={c?.currency_code} signed={r.type === "expense" ? "neg" : "pos"} className="font-semibold" />
              <Button size="sm" variant="primary" disabled={busy === r.id} onClick={() => action(r.id, "record")}>
                {t("pending.record")}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy === r.id} onClick={() => action(r.id, "skip")}>
                {t("pending.skip")}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
