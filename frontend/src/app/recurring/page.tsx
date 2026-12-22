"use client";

import { useState } from "react";
import { PendingBanner } from "@/components/PendingBanner";
import { Badge, Button, Card, Empty, ErrorMsg, Field, Input, Loading, Modal, Money, PageHeader, Select } from "@/components/ui";
import { api, refreshAll, useCategories, useConfig, useAccounts, useRecurring } from "@/lib/api";
import { formatMoney, shortDate, FREQUENCIES, todayISO } from "@/lib/format";
import type { Recurring, RecurringIn } from "@/lib/types";
import { useT, useTx } from "@/lib/i18n";

export default function RecurringPage() {
  const t = useT();
  const tx = useTx();
  const { data: recurring } = useRecurring();
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const { data: config } = useConfig();
  const [editing, setEditing] = useState<Recurring | "new" | null>(null);
  const base = config?.base_currency ?? "";

  const expenseMonthly = recurring?.filter((r) => r.active && r.type === "expense").reduce((s, r) => s + r.base_monthly_amount, 0) ?? 0;
  const incomeMonthly = recurring?.filter((r) => r.active && r.type === "income").reduce((s, r) => s + r.base_monthly_amount, 0) ?? 0;

  return (
    <>
      <PageHeader title={t("recurring.recurring")}>
        <Button variant="primary" onClick={() => setEditing("new")}>{t("recurring.new_recurring_item")}</Button>
      </PageHeader>
      <p className="mb-4 text-sm text-muted">
        {t("recurring.intro")}
      </p>
      <PendingBanner />
      <div className="mb-5 grid grid-cols-2 gap-3">
        <Card><div className="text-sm text-muted">{t("recurring.fixed_expenses_per_month")}</div><div className="num mt-1 text-xl font-semibold text-neg">{formatMoney(expenseMonthly, base)}</div></Card>
        <Card><div className="text-sm text-muted">{t("recurring.fixed_income_per_month")}</div><div className="num mt-1 text-xl font-semibold text-pos">{formatMoney(incomeMonthly, base)}</div></Card>
      </div>
      <Card>
        {!recurring ? (
          <Loading />
        ) : !recurring.length ? (
          <Empty>{t("recurring.you_have_no_recurring_transactions")}</Empty>
        ) : (
          recurring.map((r) => {
            const c = accounts?.find((x) => x.id === r.account_id);
            const cat = categories?.find((x) => x.id === r.category_id);
            return (
              <button
                key={r.id}
                onClick={() => setEditing(r)}
                className={`flex w-full cursor-pointer flex-wrap items-center gap-3 border-b border-line px-1 py-3 text-left last:border-0 hover:bg-surface-2 ${r.active ? "" : "opacity-50"}`}
              >
                <span className="text-xl">{cat?.icon || "🔁"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{r.name} {!r.active && <Badge>{t("recurring.paused")}</Badge>}</span>
                  <span className="block text-xs text-muted">
                    {t(FREQUENCIES[r.frequency])} · {cat ? tx("data", cat.name) : ""} · {c?.name} · {t("recurring.next", { date: shortDate(r.next_date) })}
                  </span>
                </span>
                <Money value={r.amount} currency={c?.currency_code} signed={r.type === "expense" ? "neg" : "pos"} className="font-semibold" />
              </button>
            );
          })
        )}
      </Card>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? t("recurring.new_recurring_item_2") : t("recurring.edit_recurring_item")}>
        {editing && <RecurringForm r={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  );
}

function RecurringForm({ r, onDone }: { r: Recurring | null; onDone: () => void }) {
  const t = useT();
  const tx = useTx();
  const { data: accounts = [] } = useAccounts();
  const { data: categories = [] } = useCategories();
  const [f, setF] = useState<RecurringIn>(
    r ?? {
      name: "",
      type: "expense",
      account_id: accounts.find((c) => !c.archived)?.id ?? 0,
      category_id: 0,
      amount: 0,
      frequency: "monthly",
      next_date: todayISO(),
      active: true,
      note: "",
    },
  );
  const [error, setError] = useState<unknown>(null);
  const set = <K extends keyof RecurringIn>(k: K, v: RecurringIn[K]) => setF((x) => ({ ...x, [k]: v }));
  const cats = categories.filter((c) => c.type === f.type && !c.archived);
  const catEffective = cats.some((c) => c.id === f.category_id) ? f.category_id : (cats[0]?.id ?? 0);
  const accountEffective = f.account_id || accounts[0]?.id || 0;
  const currency = accounts.find((c) => c.id === accountEffective)?.currency_code;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const body = { ...f, category_id: catEffective, account_id: accountEffective };
    try {
      if (r) await api(`/recurring/${r.id}`, { method: "PUT", json: body });
      else await api("/recurring", { method: "POST", json: body });
      await refreshAll();
      onDone();
    } catch (err) {
      setError(err);
    }
  }
  async function remove() {
    if (!r || !confirm(t("recurring.delete_this_recurring_item_transactions"))) return;
    await api(`/recurring/${r.id}`, { method: "DELETE" });
    await refreshAll();
    onDone();
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-line text-sm">
        {(["expense", "income"] as const).map((kind) => (
          <button
            type="button"
            key={kind}
            onClick={() => set("type", kind)}
            className={`cursor-pointer py-2 font-medium ${f.type === kind ? (kind === "expense" ? "bg-neg text-white" : "bg-pos text-white") : "text-muted"}`}
          >
            {kind === "expense" ? t("common.expense") : t("common.income_one")}
          </button>
        ))}
      </div>
      <Field label={t("common.name")}>
        <Input required autoFocus value={f.name} onChange={(e) => set("name", e.target.value)} placeholder={t("recurring.e_g_internet_rent_salary")} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={currency ? t("common.amount_2", { currency }) : t("common.amount")}>
          <Input type="number" step="0.01" min="0.01" required value={f.amount || ""} onChange={(e) => set("amount", Number(e.target.value))} />
        </Field>
        <Field label={t("recurring.frequency")}>
          <Select value={f.frequency} onChange={(e) => set("frequency", e.target.value as RecurringIn["frequency"])}>
            {Object.entries(FREQUENCIES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("common.account")}>
          <Select value={accountEffective} onChange={(e) => set("account_id", Number(e.target.value))}>
            {accounts.filter((c) => !c.archived || c.id === f.account_id).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.currency_code})</option>)}
          </Select>
        </Field>
        <Field label={t("common.category")}>
          <Select value={catEffective} onChange={(e) => set("category_id", Number(e.target.value))}>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.icon} {tx("data", c.name)}</option>)}
          </Select>
        </Field>
      </div>
      <Field label={t("recurring.next_date")}>
        <Input type="date" required value={f.next_date} onChange={(e) => set("next_date", e.target.value)} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.active} onChange={(e) => set("active", e.target.checked)} /> {t("recurring.active")}
      </label>
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary">{t("common.save")}</Button>
        <Button type="button" onClick={onDone}>{t("common.cancel")}</Button>
        {r && <Button type="button" variant="danger" className="ml-auto" onClick={remove}>{t("common.delete")}</Button>}
      </div>
    </form>
  );
}
