"use client";

import { useState } from "react";
import { PaceChart, TrendChart } from "@/components/charts";
import { NetWorthHistoryCard } from "@/components/NetWorthHistoryCard";
import { Button, Card, Delta, Dot, Empty, Input, Loading, Money, PageHeader, Progress, Stat } from "@/components/ui";
import { useMonthAnalysis, useConfig, useTrend } from "@/lib/api";
import { formatMoney, currentMonth, monthName, addMonths, variation } from "@/lib/format";
import { useT, useTx } from "@/lib/i18n";

export default function AnalysisPage() {
  const t = useT();
  const tx = useTx();
  const [month, setMonth] = useState(currentMonth());
  const { data: a } = useMonthAnalysis(month);
  const { data: trend } = useTrend(12, month);
  const { data: config } = useConfig();
  const base = config?.base_currency ?? "";

  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const isCurrent = month === currentMonth();
  const days = a?.daily.length || daysInMonth;
  const avgTrend = trend
    ? (() => {
        const previous = trend.slice(0, -1).filter((t) => t.expenses > 0).slice(-3);
        return previous.length ? previous.reduce((s, t) => s + t.expenses, 0) / previous.length : null;
      })()
    : null;
  const maxCat = a?.categories[0]?.total ?? 1;

  return (
    <>
      <PageHeader title={t("analysis.analysis")}>
        <Button variant="ghost" onClick={() => setMonth(addMonths(month, -1))}>‹</Button>
        <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="w-44" />
        <Button variant="ghost" onClick={() => setMonth(addMonths(month, 1))}>›</Button>
      </PageHeader>

      {!a ? (
        <Loading />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label={isCurrent ? t("analysis.expenses_so_far") : t("common.expenses")}
              value={formatMoney(a.expenses, base)}
              tone="neg"
              sub={<><Delta pct={variation(a.expenses, a.previous_month_expenses)} /> {t("analysis.vs", { month: monthName(addMonths(month, -1)) })}</>}
            />
            <Stat
              label={t("common.income")}
              value={formatMoney(a.income, base)}
              tone="pos"
              sub={<><Delta pct={variation(a.income, a.previous_month_income)} upIsBad={false} /> {t("analysis.vs", { month: monthName(addMonths(month, -1)) })}</>}
            />
            <Stat label={t("analysis.average_spending_per_day")} value={formatMoney(a.expenses / days, base)} sub={t("analysis.of_days", { days, total: daysInMonth })} />
            <Stat
              label={t("analysis.savings_rate")}
              value={a.savings_rate === null ? "—" : `${a.savings_rate.toFixed(0)}%`}
              tone={a.savings >= 0 ? "pos" : "neg"}
              sub={t("analysis.savings_2", { amount: formatMoney(a.savings, base) })}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title={t("analysis.what_did_i_spend_in", { month: monthName(month, true) })}>
              {a.categories.length ? (
                <div className="space-y-3.5">
                  {a.categories.map((c) => (
                    <div key={c.category_id}>
                      <div className="mb-1 flex items-center gap-2 text-sm">
                        <Dot color={c.color} />
                        <span className="flex-1 truncate">{c.icon} {tx("data", c.name)} <span className="text-muted">{c.percentage.toFixed(0)}%</span></span>
                        <Money value={c.total} currency={base} className="font-semibold" />
                      </div>
                      <Progress pct={(c.total / maxCat) * 100} color={c.color} />
                      <div className="mt-1 flex gap-4 text-xs text-muted">
                        <span>{t("analysis.previous_month")} {formatMoney(c.previous_month, base)} <Delta pct={variation(c.total, c.previous_month)} /></span>
                        {c.avg_3m !== null && (
                          <span>{t("analysis.3m_average")} {formatMoney(c.avg_3m, base)} <Delta pct={variation(c.total, c.avg_3m)} /></span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty>{t("analysis.no_expenses_this_month")}</Empty>
              )}
            </Card>

            <Card title={t("analysis.cumulative_spending_pace")}>
              <PaceChart current={a.daily} previous={a.previous_month_daily} avg={avgTrend} daysInMonth={daysInMonth} currency={base} />
              <p className="mt-2 text-xs text-muted">
                {t("analysis.pace_help")}
              </p>
            </Card>

            <Card title={t("analysis.last_12_months")} className="lg:col-span-2">
              {trend ? <TrendChart data={trend} currency={base} height={280} /> : <Loading />}
              {trend && (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted">
                      <tr>
                        <th className="py-1 font-medium">{t("common.month")}</th>
                        <th className="py-1 text-right font-medium">{t("common.income")}</th>
                        <th className="py-1 text-right font-medium">{t("common.expenses")}</th>
                        <th className="py-1 text-right font-medium">{t("analysis.savings")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...trend].reverse().filter((t) => t.income || t.expenses).map((t) => (
                        <tr key={t.month} className="cursor-pointer border-t border-line hover:bg-surface-2" onClick={() => setMonth(t.month)}>
                          <td className="py-1.5">{monthName(t.month, true)}</td>
                          <td className="num py-1.5 text-right text-pos">{formatMoney(t.income)}</td>
                          <td className="num py-1.5 text-right text-neg">{formatMoney(t.expenses)}</td>
                          <td className={`num py-1.5 text-right font-medium ${t.savings < 0 ? "text-neg" : ""}`}>{formatMoney(t.savings)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <NetWorthHistoryCard />
          </div>
        </>
      )}
    </>
  );
}
