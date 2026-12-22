"use client";

import { useState } from "react";
import { Badge, Button, Card, Dot, Empty, ErrorMsg, Field, Input, Loading, Modal, Money, PageHeader, Select } from "@/components/ui";
import { api, refreshAll, useConfig, useAccounts, useCurrencies } from "@/lib/api";
import { formatMoney, ACCOUNT_TYPES } from "@/lib/format";
import type { Account, AccountIn } from "@/lib/types";
import { useT, useTx } from "@/lib/i18n";

const COLORS = ["#3d6df2", "#18a058", "#e8590c", "#9b51e0", "#d6336c", "#0ca5b0", "#e2b93b", "#6b7280"];

export default function AccountsPage() {
  const t = useT();
  const { data: accounts } = useAccounts();
  const { data: config } = useConfig();
  const [editing, setEditing] = useState<Account | "new" | null>(null);
  const [adjusting, setAdjusting] = useState<Account | null>(null);
  const base = config?.base_currency ?? "";

  if (!accounts) return <Loading />;
  const active = accounts.filter((c) => !c.archived);
  const archived = accounts.filter((c) => c.archived);

  const row = (c: Account) => (
    <div key={c.id} className="flex flex-wrap items-center gap-3 border-b border-line py-3 last:border-0">
      <Dot color={c.color} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 font-medium">
          {c.name} <Badge>{c.currency_code}</Badge> <Badge>{t(ACCOUNT_TYPES[c.type])}</Badge>
          {!c.include_in_total && <Badge>{t("accounts.not_counted_in_total")}</Badge>}
        </div>
        <div className="text-xs text-muted">
          {c.transaction_count} transactions · initial balance {formatMoney(c.initial_balance, c.currency_code)}
        </div>
      </div>
      <div className="text-right">
        <Money value={c.balance} currency={c.currency_code} className={c.balance < 0 ? "font-semibold text-neg" : "font-semibold"} />
        {c.currency_code !== base && <div className="num text-xs text-muted">≈ {formatMoney(c.base_balance, base)}</div>}
      </div>
      <div className="flex gap-1">
        <Button size="sm" onClick={() => setAdjusting(c)} title={t("accounts.fix_the_balance_to_match")}>{t("accounts.adjust_balance")}</Button>
        <Button size="sm" onClick={() => setEditing(c)}>{t("common.edit")}</Button>
      </div>
    </div>
  );

  return (
    <>
      <PageHeader title={t("accounts.accounts")}>
        <Button variant="primary" onClick={() => setEditing("new")}>{t("accounts.new_account")}</Button>
      </PageHeader>
      <p className="mb-4 text-sm text-muted">
        {t("accounts.each_account_has_a_single")}
      </p>
      <Card className="mb-5">
        {active.length ? active.map(row) : <Empty>{t("accounts.you_have_no_accounts_yet")}</Empty>}
      </Card>
      {archived.length > 0 && (
        <Card title={t("accounts.archived")}>{archived.map(row)}</Card>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "New account" : "Edit account"}>
        {editing && <AccountForm account={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </Modal>
      <Modal open={!!adjusting} onClose={() => setAdjusting(null)} title={t("accounts.adjust_balance")}>
        {adjusting && <AdjustmentForm account={adjusting} onDone={() => setAdjusting(null)} />}
      </Modal>
    </>
  );
}

function AccountForm({ account, onDone }: { account: Account | null; onDone: () => void }) {
  const t = useT();
  const tx = useTx();
  const { data: currencies = [] } = useCurrencies();
  const [f, setF] = useState<AccountIn>(
    account ?? {
      name: "",
      type: "cash",
      currency_code: currencies.find((m) => m.is_base)?.code ?? "USD",
      initial_balance: 0,
      color: COLORS[0],
      include_in_total: true,
      archived: false,
      sort_order: 0,
    },
  );
  const [error, setError] = useState<unknown>(null);
  const set = <K extends keyof AccountIn>(k: K, v: AccountIn[K]) => setF((x) => ({ ...x, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (account) await api(`/accounts/${account.id}`, { method: "PUT", json: f });
      else await api("/accounts", { method: "POST", json: f });
      await refreshAll();
      onDone();
    } catch (err) {
      setError(err);
    }
  }

  async function remove() {
    if (!account) return;
    const msg = account.transaction_count
      ? t("accounts.this_account_has_transactions_that", { n: account.transaction_count })
      : t("accounts.delete_this_account");
    if (!confirm(msg)) return;
    await api(`/accounts/${account.id}`, { method: "DELETE" });
    await refreshAll();
    onDone();
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <Field label={t("common.name")}>
        <Input required autoFocus value={f.name} onChange={(e) => set("name", e.target.value)} placeholder={t("accounts.e_g_cup_card_usd")} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("common.type")}>
          <Select value={f.type} onChange={(e) => set("type", e.target.value as AccountIn["type"])}>
            {Object.entries(ACCOUNT_TYPES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
          </Select>
        </Field>
        <Field label={t("accounts.currency")} hint={account?.transaction_count ? t("accounts.can_t_be_changed_it") : undefined}>
          <Select value={f.currency_code} disabled={!!account?.transaction_count} onChange={(e) => set("currency_code", e.target.value)}>
            {currencies.map((m) => <option key={m.code} value={m.code}>{m.code} — {tx("data", m.name)}</option>)}
          </Select>
        </Field>
      </div>
      <Field label={t("accounts.initial_balance")} hint={t("accounts.what_you_had_in_this")}>
        <Input type="number" step="0.01" value={f.initial_balance} onChange={(e) => set("initial_balance", Number(e.target.value))} />
      </Field>
      <Field label={t("common.color")} group>
        <div className="flex gap-2">
          {COLORS.map((c) => (
            <button
              type="button"
              key={c}
              onClick={() => set("color", c)}
              className="size-7 cursor-pointer rounded-full border-2"
              style={{ background: c, borderColor: f.color === c ? "var(--fg)" : "transparent" }}
              aria-label={c}
            />
          ))}
        </div>
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.include_in_total} onChange={(e) => set("include_in_total", e.target.checked)} />
        {t("accounts.add_to_total_net_worth")}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.archived} onChange={(e) => set("archived", e.target.checked)} />
        {t("accounts.archived_i_no_longer_use")}
      </label>
      <ErrorMsg error={error} />
      <div className="mt-1 flex gap-2">
        <Button type="submit" variant="primary">{t("common.save")}</Button>
        <Button type="button" onClick={onDone}>{t("common.cancel")}</Button>
        {account && <Button type="button" variant="danger" className="ml-auto" onClick={remove}>{t("common.delete")}</Button>}
      </div>
    </form>
  );
}

function AdjustmentForm({ account, onDone }: { account: Account; onDone: () => void }) {
  const t = useT();
  const [real, setReal] = useState(String(Math.round(account.balance * 100) / 100));
  const [error, setError] = useState<unknown>(null);
  const diff = Number(real) - account.balance;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api(`/accounts/${account.id}/adjust`, { method: "POST", json: { actual_balance: Number(real) } });
      await refreshAll();
      onDone();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3 text-sm">
      <p>
        {t("accounts.balance_according_to_the_app")} <b>{account.name}</b>: <Money value={account.balance} currency={account.currency_code} className="font-semibold" />
      </p>
      <Field label={t("accounts.how_much_do_you_really", { currency: account.currency_code })}>
        <Input type="number" step="0.01" autoFocus value={real} onChange={(e) => setReal(e.target.value)} />
      </Field>
      {Math.abs(diff) >= 0.005 && (
        <p className="text-muted">
          {t("accounts.an_adjustment_will_be_recorded")} <Money value={Math.abs(diff)} currency={account.currency_code} signed={diff > 0 ? "pos" : "neg"} />. {t("accounts.adjustments_dont_count")}
        </p>
      )}
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={Math.abs(diff) < 0.005}>{t("accounts.adjust")}</Button>
        <Button type="button" onClick={onDone}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}
