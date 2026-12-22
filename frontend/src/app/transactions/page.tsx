"use client";

import { useState } from "react";
import { TransactionItem, useMaps } from "@/components/TransactionItem";
import { useNewTransaction } from "@/components/TransactionProvider";
import { Button, Card, Empty, Field, Input, Loading, Money, PageHeader, Select } from "@/components/ui";
import { useCategories, useConfig, useAccounts, useTransactions } from "@/lib/api";
import { longDate, currentMonth, monthName, monthRange, addMonths } from "@/lib/format";
import type { Transaction } from "@/lib/types";

const PAGE_SIZE = 100;

export default function TransactionsPage() {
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
      <PageHeader title="Transactions">
        <Button variant="primary" onClick={() => newTransaction()}>+ New transaction</Button>
      </PageHeader>

      <Card className="mb-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Field label="Month">
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => setMonth(addMonths(month || currentMonth(), -1))} aria-label="Previous month">‹</Button>
              <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
              <Button size="sm" variant="ghost" onClick={() => setMonth(addMonths(month || currentMonth(), 1))} aria-label="Next month">›</Button>
            </div>
          </Field>
          <Field label="Account">
            <Select value={account} onChange={(e) => setAccount(e.target.value)}>
              <option value="">All</option>
              {accounts?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.currency_code})</option>)}
            </Select>
          </Field>
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All</option>
              {categories?.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
            </Select>
          </Field>
          <Field label="Type">
            <Select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">All</option>
              <option value="expense">Expenses</option>
              <option value="income">Income</option>
              <option value="transfer">Transfers</option>
            </Select>
          </Field>
          <Field label="Search notes">
            <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="E.g. gas" />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          <span className="text-muted">
            {month ? monthName(month, true) : "All dates"} · {data?.total ?? 0} transactions
          </span>
          <span>Income <Money value={data?.total_income_base ?? 0} currency={base} className="font-semibold text-pos" /></span>
          <span>Expenses <Money value={data?.total_expenses_base ?? 0} currency={base} className="font-semibold text-neg" /></span>
          {month && <button className="cursor-pointer text-primary" onClick={() => setMonth("")}>View all dates</button>}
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
                <Button onClick={() => setLimit((l) => l + PAGE_SIZE)}>Load more ({data.total - data.items.length} remaining)</Button>
              </div>
            )}
          </>
        ) : (
          <Empty>No transactions match these filters.</Empty>
        )}
      </Card>
    </>
  );
}
