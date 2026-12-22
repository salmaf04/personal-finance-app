"use client";

import { useState } from "react";
import { Badge, Button, Card, Dot, Empty, ErrorMsg, Field, Input, Loading, Modal, Money, PageHeader, Select } from "@/components/ui";
import { api, refreshAll, useConfig, useAccounts, useCurrencies } from "@/lib/api";
import { formatMoney, ACCOUNT_TYPES } from "@/lib/format";
import type { Account, AccountIn } from "@/lib/types";

const COLORS = ["#3d6df2", "#18a058", "#e8590c", "#9b51e0", "#d6336c", "#0ca5b0", "#e2b93b", "#6b7280"];

export default function AccountsPage() {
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
          {c.name} <Badge>{c.currency_code}</Badge> <Badge>{ACCOUNT_TYPES[c.type]}</Badge>
          {!c.include_in_total && <Badge>Not counted in total</Badge>}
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
        <Button size="sm" onClick={() => setAdjusting(c)} title="Fix the balance to match what you really have">Adjust balance</Button>
        <Button size="sm" onClick={() => setEditing(c)}>Edit</Button>
      </div>
    </div>
  );

  return (
    <>
      <PageHeader title="Accounts">
        <Button variant="primary" onClick={() => setEditing("new")}>+ New account</Button>
      </PageHeader>
      <p className="mb-4 text-sm text-muted">
        Each account has a single currency. If you keep savings in USD and EUR, create one account for each (for example,
        “Savings USD” and “Savings EUR”). You can have cash, cards, banks, investments… organized however you prefer.
      </p>
      <Card className="mb-5">
        {active.length ? active.map(row) : <Empty>You have no accounts yet.</Empty>}
      </Card>
      {archived.length > 0 && (
        <Card title="Archived">{archived.map(row)}</Card>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "New account" : "Edit account"}>
        {editing && <AccountForm account={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </Modal>
      <Modal open={!!adjusting} onClose={() => setAdjusting(null)} title="Adjust balance">
        {adjusting && <AdjustmentForm account={adjusting} onDone={() => setAdjusting(null)} />}
      </Modal>
    </>
  );
}

function AccountForm({ account, onDone }: { account: Account | null; onDone: () => void }) {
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
      ? `This account has ${account.transaction_count} transactions that will also be deleted. If you just don't use it anymore, archive it instead. Delete anyway?`
      : "Delete this account?";
    if (!confirm(msg)) return;
    await api(`/accounts/${account.id}`, { method: "DELETE" });
    await refreshAll();
    onDone();
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <Field label="Name">
        <Input required autoFocus value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="E.g. CUP card, USD cash, EUR savings" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <Select value={f.type} onChange={(e) => set("type", e.target.value as AccountIn["type"])}>
            {Object.entries(ACCOUNT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Currency" hint={account?.transaction_count ? "Can't be changed: it has transactions" : undefined}>
          <Select value={f.currency_code} disabled={!!account?.transaction_count} onChange={(e) => set("currency_code", e.target.value)}>
            {currencies.map((m) => <option key={m.code} value={m.code}>{m.code} — {m.name}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Initial balance" hint="What you had in this account when you started using the app.">
        <Input type="number" step="0.01" value={f.initial_balance} onChange={(e) => set("initial_balance", Number(e.target.value))} />
      </Field>
      <Field label="Color" group>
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
        Add to total net worth
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.archived} onChange={(e) => set("archived", e.target.checked)} />
        Archived (I no longer use it, but I keep its history)
      </label>
      <ErrorMsg error={error} />
      <div className="mt-1 flex gap-2">
        <Button type="submit" variant="primary">Save</Button>
        <Button type="button" onClick={onDone}>Cancel</Button>
        {account && <Button type="button" variant="danger" className="ml-auto" onClick={remove}>Delete</Button>}
      </div>
    </form>
  );
}

function AdjustmentForm({ account, onDone }: { account: Account; onDone: () => void }) {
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
        Balance according to the app in <b>{account.name}</b>: <Money value={account.balance} currency={account.currency_code} className="font-semibold" />
      </p>
      <Field label={`How much do you really have? (${account.currency_code})`}>
        <Input type="number" step="0.01" autoFocus value={real} onChange={(e) => setReal(e.target.value)} />
      </Field>
      {Math.abs(diff) >= 0.005 && (
        <p className="text-muted">
          An adjustment will be recorded for <Money value={Math.abs(diff)} currency={account.currency_code} signed={diff > 0 ? "pos" : "neg"} />. Adjustments
          don&apos;t count in the spending analysis.
        </p>
      )}
      <ErrorMsg error={error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={Math.abs(diff) < 0.005}>Adjust</Button>
        <Button type="button" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}
