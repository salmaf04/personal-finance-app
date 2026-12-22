"use client";

import { useState } from "react";
import { TransactionItem, useMaps } from "@/components/TransactionItem";
import { useNewTransaction } from "@/components/TransactionProvider";
import { Button, Card, Empty, Field, Input, Loading, Money, PageHeader, Select } from "@/components/ui";
import { useCategories, useConfig, useAccounts, useTransactions } from "@/lib/api";
import { longDate, currentMonth, monthName, monthRange, addMonths } from "@/lib/format";
import type { Transaction } from "@/lib/types";
import { useT, useTx } from "@/lib/i18n";

const PAGE_SIZE = 100;

export default function TransactionsPage() {
  const t = useT();
  const tx = useTx();
  const [month, setMonth] = useState(currentMonth());
  const [account, setAccount] = useState("");
  const [category, setCategory] = useState("");
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);

  const { data: config } = useConfig();
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const range = month ? monthRange(month) : { since: undefined, until: undefined };
  const { data, isLoading } = useTransactions({
    ...range,
    account_id: account,
    category_id: category,
    type,
    q,
    limit: limit,
  });
  const { accountsMap, categoriesMap } = useMaps(accounts, categories);
  const newTransaction = useNewTransaction();
  const base = config?.base_currency ?? "";

  // Group by day
  const groups: [string, Transaction[]][] = [];
  for (const m of data?.items ?? []) {
    const g = groups[groups.length - 1];
    if (g && g[0] === m.date) g[1].push(m);
    else groups.push([m.date, [m]]);
  }

  return (
    <>
      <PageHeader title={t("transactions.transactions")}>
        <Button variant="primary" onClick={() => newTransaction()}>{t("common.new_transaction")}</Button>
      </PageHeader>

      <Card className="mb-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Field label={t("common.month")}>
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => setMonth(addMonths(month || currentMonth(), -1))} aria-label={t("transactions.previous_month")}>‹</Button>
              <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
              <Button size="sm" variant="ghost" onClick={() => setMonth(addMonths(month || currentMonth(), 1))} aria-label={t("transactions.next_month")}>›</Button>
            </div>
          </Field>
          <Field label={t("common.account")}>
            <Select value={account} onChange={(e) => setAccount(e.target.value)}>
              <option value="">{t("transactions.all")}</option>
              {accounts?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.currency_code})</option>)}
            </Select>
          </Field>
          <Field label={t("common.category")}>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">{t("transactions.all")}</option>
              {categories?.map((c) => <option key={c.id} value={c.id}>{c.icon} {tx("data", c.name)}</option>)}
            </Select>
          </Field>
          <Field label={t("common.type")}>
            <Select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">{t("transactions.all")}</option>
              <option value="expense">{t("common.expenses")}</option>
              <option value="income">{t("common.income")}</option>
              <option value="transfer">{t("transactions.transfers")}</option>
            </Select>
          </Field>
          <Field label={t("transactions.search_notes")}>
            <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("transactions.e_g_gas")} />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          <span className="text-muted">
            {month ? monthName(month, true) : t("transactions.all_dates")} · {t("transactions.transactions_2", { n: data?.total ?? 0 })}
          </span>
          <span>{t("common.income")} <Money value={data?.total_income_base ?? 0} currency={base} className="font-semibold text-pos" /></span>
          <span>{t("common.expenses")} <Money value={data?.total_expenses_base ?? 0} currency={base} className="font-semibold text-neg" /></span>
          {month && <button className="cursor-pointer text-primary" onClick={() => setMonth("")}>{t("transactions.view_all_dates")}</button>}
        </div>
      </Card>

      <Card>
        {isLoading && !data ? (
          <Loading />
        ) : groups.length ? (
          <>
            {groups.map(([date, txns]) => (
              <div key={date} className="mb-2">
                <div className="px-2 pt-2 pb-1 text-xs font-semibold text-muted">{longDate(date)}</div>
                {txns.map((m) => (
                  <TransactionItem key={m.id} m={m} accounts={accountsMap} categories={categoriesMap} base={base} showDate={false} />
                ))}
              </div>
            ))}
            {data && data.total > data.items.length && (
              <div className="mt-3 text-center">
                <Button onClick={() => setLimit((l) => l + PAGE_SIZE)}>{t("transactions.load_more_remaining", { n: data.total - data.items.length })}</Button>
              </div>
            )}
          </>
        ) : (
          <Empty>{t("transactions.no_transactions_match_these_filters")}</Empty>
        )}
      </Card>
    </>
  );
}
