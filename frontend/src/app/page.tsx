"use client";

import Link from "next/link";
import { CategoryDonut, TrendChart } from "@/components/charts";
import { TransactionItem, useMaps } from "@/components/TransactionItem";
import { useNewTransaction } from "@/components/TransactionProvider";
import { PendingBanner } from "@/components/PendingBanner";
import { Button, Card, Delta, Dot, Empty, Loading, Money, PageHeader, Stat } from "@/components/ui";
import { useCategories, useAccounts, useTransactions, useSummary } from "@/lib/api";
import { formatMoney, monthName, ACCOUNT_TYPES, variation } from "@/lib/format";
import { useT, useTx } from "@/lib/i18n";

export default function SummaryPage() {
  const t = useT();
  const tx = useTx();
  const { data: r } = useSummary();
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const { data: latest } = useTransactions({ limit: 8 });
  const { accountsMap, categoriesMap } = useMaps(accounts, categories);
  const newTransaction = useNewTransaction();

  if (!r || !accounts) return <Loading />;
  const base = r.base_currency;
  const active = accounts.filter((c) => !c.archived);

  if (!accounts.length) {
    return (
      <div className="mx-auto mt-16 max-w-md text-center">
        <div className="text-5xl">💰</div>
        <h1 className="mt-4 text-2xl font-bold">{t("overview.welcome_to_personal_finance")}</h1>
        <p className="mt-2 text-muted">
          {t("overview.start_by_creating_your_accounts")}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/accounts"><Button variant="primary">{t("overview.create_my_first_account")}</Button></Link>
          <Link href="/settings"><Button>{t("overview.set_up_currencies")}</Button></Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <PageHeader title={t("overview.summary")}>
        <Button variant="primary" onClick={() => newTransaction()}>{t("common.new_transaction")}</Button>
      </PageHeader>

      <PendingBanner />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("overview.total_net_worth")} value={formatMoney(r.net_worth, base)} sub={t("overview.all_accounts_in", { currency: base })} />
        <Stat
          label={t("overview.income", { month: monthName(r.month, true) })}
          value={formatMoney(r.month_income, base)}
          tone="pos"
          sub={<><Delta pct={variation(r.month_income, r.previous_month_income)} upIsBad={false} /> {t("overview.vs_previous_month")}</>}
        />
        <Stat
          label={t("overview.expenses", { month: monthName(r.month, true) })}
          value={formatMoney(r.month_expenses, base)}
          tone="neg"
          sub={<><Delta pct={variation(r.month_expenses, r.previous_month_expenses)} /> {t("overview.vs_previous_month")}</>}
        />
        <Stat
          label={t("overview.month_balance")}
          value={formatMoney(r.month_savings, base)}
          tone={r.month_savings >= 0 ? "pos" : "neg"}
          sub={r.month_income > 0 ? t("overview.you_save_of_what_you", { pct: ((r.month_savings / r.month_income) * 100).toFixed(0) }) : " "}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <Card title={t("overview.my_accounts")} className="lg:col-span-3" actions={<Link href="/accounts" className="text-sm text-primary">{t("overview.manage")}</Link>}>
          {r.by_currency.map((pm) => (
            <div key={pm.currency} className="mb-3 last:mb-0">
              <div className="mb-1 flex items-baseline justify-between border-b border-line pb-1 text-xs font-semibold text-muted">
                <span>{pm.currency}</span>
                <span className="num">
                  {formatMoney(pm.total, pm.currency)}
                  {pm.currency !== base && <> ≈ {formatMoney(pm.total_base, base)}</>}
                </span>
              </div>
              {active
                .filter((c) => c.currency_code === pm.currency && c.include_in_total)
                .map((c) => (
                  <div key={c.id} className="flex items-center gap-2 px-1 py-1.5 text-sm">
                    <Dot color={c.color} />
                    <span className="flex-1 truncate">{c.name}</span>
                    <span className="text-xs text-muted">{t(ACCOUNT_TYPES[c.type])}</span>
                    <Money value={c.balance} currency={c.currency_code} className={c.balance < 0 ? "text-neg" : "font-medium"} />
                  </div>
                ))}
            </div>
          ))}
          {active.some((c) => !c.include_in_total) && (
            <p className="mt-2 text-xs text-muted">{t("overview.some_accounts_are_not_added")}</p>
          )}
        </Card>

        <Card title={t("overview.where_am_i_spending_this")} className="lg:col-span-2" actions={<Link href="/analysis" className="text-sm text-primary">{t("overview.analysis")}</Link>}>
          {r.top_categories.length ? (
            <>
              <CategoryDonut data={r.top_categories} currency={base} height={180} />
              <div className="mt-2 space-y-1.5">
                {r.top_categories.map((c) => (
                  <div key={c.category_id} className="flex items-center gap-2 text-sm">
                    <Dot color={c.color} />
                    <span className="flex-1 truncate">{c.icon} {tx("data", c.name)}</span>
                    <span className="text-xs text-muted">{c.percentage.toFixed(0)}%</span>
                    <Money value={c.total} currency={base} className="font-medium" />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <Empty>{t("overview.no_expenses_yet_this_month")}</Empty>
          )}
        </Card>

        <Card title={t("overview.last_6_months")} className="lg:col-span-3">
          <TrendChart data={r.trend} currency={base} height={240} />
        </Card>

        <Card title={t("overview.latest_transactions")} className="lg:col-span-2" actions={<Link href="/transactions" className="text-sm text-primary">{t("overview.view_all")}</Link>}>
          {latest?.items.length ? (
            <div className="-mx-2">
              {latest.items.map((m) => (
                <TransactionItem key={m.id} m={m} accounts={accountsMap} categories={categoriesMap} base={base} />
              ))}
            </div>
          ) : (
            <Empty>{t("overview.no_transactions_yet")}</Empty>
          )}
        </Card>
      </div>
    </>
  );
}
