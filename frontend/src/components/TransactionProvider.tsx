"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { api, refreshAll, useAccounts, useCategories, useCurrencies, useRules } from "@/lib/api";
import { matchRule } from "@/lib/rules";
import { formatMoney, todayISO } from "@/lib/format";
import type { Transaction, TransactionIn, TransactionType } from "@/lib/types";
import { Button, cx, ErrorMsg, Field, Input, Modal, Select } from "./ui";
import { useT, useTx } from "@/lib/i18n";

type OpenForm = (txn?: Transaction | Partial<TransactionIn>) => void;
const Ctx = createContext<OpenForm>(() => {});

/** Hook to open the transaction form from anywhere. */
export const useNewTransaction = () => useContext(Ctx);

export function TransactionProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [formState, setFormState] = useState<{ open: boolean; txn?: Transaction | Partial<TransactionIn>; key: number }>({
    open: false,
    key: 0,
  });
  const openForm = useCallback<OpenForm>((txn) => setFormState((s) => ({ open: true, txn, key: s.key + 1 })), []);
  const close = () => setFormState((s) => ({ ...s, open: false }));
  return (
    <Ctx.Provider value={openForm}>
      {children}
      <Modal
        open={formState.open}
        onClose={close}
        title={formState.txn && "id" in formState.txn ? t("transactionForm.edit_transaction") : t("common.new_transaction_2")}
      >
        <TransactionForm key={formState.key} initial={formState.txn} onDone={close} />
      </Modal>
    </Ctx.Provider>
  );
}

function TransactionForm({ initial, onDone }: { initial?: Transaction | Partial<TransactionIn>; onDone: () => void }) {
  const t = useT();
  const tx = useTx();
  const { data: accounts = [], isLoading: loadingAccounts } = useAccounts();
  const { data: categories = [] } = useCategories();
  const { data: currencies = [] } = useCurrencies();
  const { data: rules = [] } = useRules();
  const editing = initial && "id" in initial ? (initial as Transaction) : null;
  const active = accounts.filter((c) => !c.archived || c.id === initial?.account_id || c.id === initial?.destination_account_id);

  const [type, setType] = useState<TransactionType>(initial?.type ?? "expense");
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [accountId, setAccountId] = useState<number | "">(initial?.account_id ?? active[0]?.id ?? "");
  const [destinationId, setDestinationId] = useState<number | "">(initial?.destination_account_id ?? active[1]?.id ?? "");
  const [amount, setAmount] = useState(initial?.amount ? String(initial.amount) : "");
  const [destinationAmount, setDestinationAmount] = useState(initial?.destination_amount ? String(initial.destination_amount) : "");
  const [destinationManual, setDestinationManual] = useState(!!editing);
  const [categoryId, setCategoryId] = useState<number | "">(initial?.category_id ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  // If the accounts arrived after the form mounted, use default values.
  const accountEffective = accountId === "" ? (active[0]?.id ?? "") : accountId;
  const destinationEffective = destinationId === "" ? (active.find((c) => c.id !== accountEffective)?.id ?? "") : destinationId;
  const account = accounts.find((c) => c.id === accountEffective);
  const destination = accounts.find((c) => c.id === destinationEffective);
  const cats = categories.filter((c) => c.type === type && (!c.archived || c.id === categoryId));
  // A rule matching the note picks the category until the user chooses one by hand.
  const ruleCategory = !editing && !categoryTouched ? matchRule(rules, note, type, categories) : null;
  const catSel = ruleCategory ?? (cats.some((c) => c.id === categoryId) ? categoryId : "");
  const exchange = type === "transfer" && account && destination && account.currency_code !== destination.currency_code;

  // Suggested destination amount based on current rates.
  const suggested = useMemo(() => {
    if (!account || !destination || !amount) return "";
    const rateOf = (code: string) => currencies.find((m) => m.code === code)?.current_rate ?? 1;
    const v = (Number(amount) / rateOf(account.currency_code)) * rateOf(destination.currency_code);
    return String(Math.round(v * 100) / 100);
  }, [account, destination, amount, currencies]);
  const finalDestinationAmount = destinationManual ? destinationAmount : suggested;

  if (loadingAccounts) return <div className="py-6 text-center text-sm text-muted">{t("common.loading")}</div>;
  if (!accounts.length) {
    return (
      <div className="space-y-4 text-sm">
        <p>{t("transactionForm.you_first_need_to_create")}</p>
        <Link href="/accounts" className="font-medium text-primary underline" onClick={onDone}>
          {t("transactionForm.go_to_accounts")}
        </Link>
      </div>
    );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (type !== "transfer" && catSel === "") {
      setError(new Error(t("transactionForm.choose_a_category")));
      return;
    }
    setSaving(true);
    const body: TransactionIn = {
      type,
      date,
      account_id: Number(accountEffective),
      amount: Number(amount),
      note,
      ...(type === "transfer"
        ? { destination_account_id: Number(destinationEffective), destination_amount: Number(finalDestinationAmount) || null }
        : { category_id: Number(catSel) }),
    };
    try {
      if (editing) await api(`/transactions/${editing.id}`, { method: "PUT", json: body });
      else await api("/transactions", { method: "POST", json: body });
      await refreshAll();
      onDone();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!editing || !confirm(t("transactionForm.delete_this_transaction"))) return;
    await api(`/transactions/${editing.id}`, { method: "DELETE" });
    await refreshAll();
    onDone();
  }

  const noteField = (
    <Field label={t("transactionForm.note_optional")}>
      <Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder={t("transactionForm.e_g_groceries_gas_gift")} />
    </Field>
  );

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-line text-sm">
        {(["expense", "income", "transfer"] as const).map((kind) => (
          <button
            type="button"
            key={kind}
            onClick={() => setType(kind)}
            className={cx(
              "cursor-pointer py-2 font-medium",
              type === kind
                ? kind === "expense"
                  ? "bg-neg text-white"
                  : kind === "income"
                    ? "bg-pos text-white"
                    : "bg-primary text-primary-fg"
                : "text-muted hover:bg-surface-2",
            )}
          >
            {kind === "expense" ? t("common.expense") : kind === "income" ? t("common.income_one") : t("common.transfer")}
        </button>
      ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label={account ? t("common.amount_2", { currency: account.currency_code }) : t("common.amount")}>
          <Input
            type="number"
            step="0.01"
            min="0.01"
            required
            autoFocus
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="text-lg font-semibold"
          />
        </Field>
        <Field label={t("common.date")}>
          <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>

      <Field label={type === "transfer" ? t("transactionForm.from_account") : t("common.account")}>
        <Select value={accountEffective} onChange={(e) => setAccountId(Number(e.target.value))} required>
          {active.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {formatMoney(c.balance, c.currency_code)}
            </option>
          ))}
        </Select>
      </Field>

      {type !== "transfer" && noteField}

      {type === "transfer" ? (
        <>
          <Field label={t("transactionForm.to_account")}>
            <Select value={destinationEffective} onChange={(e) => { setDestinationId(Number(e.target.value)); setDestinationManual(false); }} required>
              {active.map((c) => (
                <option key={c.id} value={c.id} disabled={c.id === accountEffective}>
                  {c.name} ({c.currency_code})
                </option>
              ))}
            </Select>
          </Field>
          {exchange && (
            <Field
              label={t("transactionForm.received_amount", { currency: destination!.currency_code })}
              hint={t("transactionForm.calculated_with_your_current_rate")}
            >
              <Input
                type="number"
                step="0.01"
                min="0.01"
                value={finalDestinationAmount}
                onChange={(e) => { setDestinationManual(true); setDestinationAmount(e.target.value); }}
              />
              {amount && finalDestinationAmount && (
                <span className="text-xs text-muted">
                  {t("transactionForm.effective_rate_1")} {account!.currency_code} = {(Number(finalDestinationAmount) / Number(amount)).toFixed(4)}{" "}
                  {destination!.currency_code}
                </span>
              )}
            </Field>
          )}
        </>
      ) : (
        <Field label={t("common.category")} group hint={ruleCategory ? t("transactionForm.chosen_by_rule") : undefined}>
          <div className="flex flex-wrap gap-1.5">
            {cats.map((c) => (
              <button
                type="button"
                key={c.id}
                onClick={() => { setCategoryId(c.id); setCategoryTouched(true); }}
                className={cx(
                  "cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition",
                  catSel === c.id ? "text-white" : "border-line text-fg hover:bg-surface-2",
                )}
                style={catSel === c.id ? { background: c.color, borderColor: c.color } : undefined}
              >
                {c.icon} {tx("data", c.name)}
              </button>
            ))}
          </div>
        </Field>
      )}

      {type === "transfer" && noteField}

      <ErrorMsg error={error} />

      <div className="mt-1 flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? t("transactionForm.saving") : t("common.save")}
        </Button>
        <Button type="button" onClick={onDone}>{t("common.cancel")}</Button>
        {editing && (
          <Button type="button" variant="danger" className="ml-auto" onClick={remove}>
            {t("common.delete")}
          </Button>
        )}
      </div>
    </form>
  );
}
