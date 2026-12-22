"use client";

import { useState } from "react";
import { Badge, Button, Card, Dot, Empty, ErrorMsg, Field, Input, Loading, Modal, Money, PageHeader, Progress, Select } from "@/components/ui";
import { api, refreshAll, useCategories, useConfig, useBudgets } from "@/lib/api";
import { formatMoney, currentMonth, monthName, addMonths } from "@/lib/format";
import type { BudgetStatus } from "@/lib/types";
import { useT, useTx } from "@/lib/i18n";

const STATUSES: Record<BudgetStatus["status"], { label: string; color: string }> = {
  ok: { label: "budgetStatus.ok", color: "var(--pos)" },
  near_limit: { label: "budgetStatus.near_limit", color: "var(--warn)" },
  on_track_to_exceed: { label: "budgetStatus.on_track_to_exceed", color: "var(--warn)" },
  exceeded: { label: "budgetStatus.exceeded", color: "var(--neg)" },
};

export default function BudgetsPage() {
  const t = useT();
  const tx = useTx();
  const [month, setMonth] = useState(currentMonth());
  const { data: statuses } = useBudgets(month);
  const { data: config } = useConfig();
  const [editing, setEditing] = useState<BudgetStatus | "new" | null>(null);
  const base = config?.base_currency ?? "";
  const totalLimit = statuses?.reduce((s, p) => s + p.limit, 0) ?? 0;
  const totalSpent = statuses?.reduce((s, p) => s + p.spent, 0) ?? 0;

  return (
    <>
      <PageHeader title={t("budgets.budgets")}>
        <Button variant="ghost" onClick={() => setMonth(addMonths(month, -1))}>‹</Button>
        <span className="min-w-36 text-center text-sm font-medium">{monthName(month, true)}</span>
        <Button variant="ghost" onClick={() => setMonth(addMonths(month, 1))}>›</Button>
        <Button variant="primary" onClick={() => setEditing("new")}>{t("budgets.new_budget")}</Button>
      </PageHeader>
      <p className="mb-4 text-sm text-muted">
        {t("budgets.set_a_monthly_limit_on", { currency: base })}
      </p>

      {!statuses ? (
        <Loading />
      ) : !statuses.length ? (
        <Card><Empty>{t("budgets.you_have_no_budgets_create")}</Empty></Card>
      ) : (
        <>
          <Card className="mb-5">
            <div className="mb-1 flex justify-between text-sm">
              <span className="font-medium">{t("budgets.total_budgeted")}</span>
              <span><Money value={totalSpent} currency={base} className="font-semibold" /> <span className="text-muted">{t("budgets.of")} {formatMoney(totalLimit, base)}</span></span>
            </div>
            <Progress pct={totalLimit ? (totalSpent / totalLimit) * 100 : 0} color={totalSpent > totalLimit ? "var(--neg)" : "var(--primary)"} />
          </Card>
          <div className="grid gap-4 md:grid-cols-2">
            {statuses.map((p) => {
              const e = STATUSES[p.status];
              return (
                <Card key={p.id}>
                  <div className="mb-2 flex items-center gap-2">
                    <Dot color={p.color} />
                    <span className="flex-1 font-semibold">{tx("data", p.category)}</span>
                    <Badge className="!text-[11px]" >
                      <span style={{ color: e.color }}>{t(e.label)}</span>
                    </Badge>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(p)}>{t("common.edit")}</Button>
                  </div>
                  <div className="mb-1 flex justify-between text-sm">
                    <Money value={p.spent} currency={base} className="font-semibold" />
                    <span className="text-muted">{t("budgets.of")} {formatMoney(p.limit, base)} ({p.percentage.toFixed(0)}%)</span>
                  </div>
                  <Progress pct={p.percentage} color={e.color} />
                  <div className="mt-2 text-xs text-muted">
                    {p.spent <= p.limit ? <>{t("budgets.you_have_left")} {formatMoney(p.limit - p.spent, base)}</> : <>{t("budgets.you_went_over_by")} {formatMoney(p.spent - p.limit, base)}</>}
                    {month === currentMonth() && <> · {t("budgets.pace_end", { amount: formatMoney(p.projected, base) })}</>}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "New budget" : "Edit budget"}>
        {editing && <BudgetForm p={editing === "new" ? null : editing} base={base} used={statuses?.map((x) => x.category_id) ?? []} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  );
}

function BudgetForm({ p, base, used, onDone }: { p: BudgetStatus | null; base: string; used: number[]; onDone: () => void }) {
  const t = useT();
  const tx = useTx();
  const { data: categories = [] } = useCategories();
  const options = categories.filter((c) => c.type === "expense" && !c.archived && (p ? c.id === p.category_id : !used.includes(c.id)));
  const [cat, setCat] = useState<number | "">(p?.category_id ?? "");
  const [amount, setAmount] = useState(p ? String(p.limit) : "");
  const [error, setError] = useState<unknown>(null);
  const catEffective = cat === "" ? (options[0]?.id ?? "") : cat;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/budgets", { method: "PUT", json: { category_id: Number(catEffective), monthly_amount: Number(amount) } });
      await refreshAll();
      onDone();
    } catch (err) {
      setError(err);
    }
  }
  async function remove() {
    if (!p || !confirm(t("budgets.delete_this_budget"))) return;
    await api(`/budgets/${p.id}`, { method: "DELETE" });
    await refreshAll();
    onDone();
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <Field label={t("common.category")}>
        <Select value={catEffective} disabled={!!p} onChange={(e) => setCat(Number(e.target.value))}>
          {options.map((c) => <option key={c.id} value={c.id}>{c.icon} {tx("data", c.name)}</option>)}
        </Select>
      </Field>
      <Field label={t("budgets.monthly_limit", { currency: base })}>
        <Input type="number" step="0.01" min="0.01" required autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={!options.length}>{t("common.save")}</Button>
        <Button type="button" onClick={onDone}>{t("common.cancel")}</Button>
        {p && <Button type="button" variant="danger" className="ml-auto" onClick={remove}>{t("common.delete")}</Button>}
      </div>
    </form>
  );
}
