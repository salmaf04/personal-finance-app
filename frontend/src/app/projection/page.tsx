"use client";

import { NetWorthChart } from "@/components/charts";
import { Card, cx, Delta, Dot, Empty, Loading, Money, PageHeader, Progress, Stat } from "@/components/ui";
import { useProjection } from "@/lib/api";
import { formatMoney, monthName, variation } from "@/lib/format";
import { useConfig } from "@/lib/api";
import { useT, useTx } from "@/lib/i18n";

function Row({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-line py-2 last:border-0">
      <span className="text-sm">
        {label}
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <span className="num font-semibold whitespace-nowrap">{value}</span>
    </div>
  );
}

export default function ProjectionPage() {
  const t = useT();
  const tx = useTx();
  const { data: p } = useProjection();
  const { data: config } = useConfig();
  if (!p || !config) return <Loading />;
  const base = config.base_currency;
  const progressPct = (p.days_elapsed / p.days_in_month) * 100;
  const pctSpent = p.projected_month_end > 0 ? (p.spent / p.projected_month_end) * 100 : 0;
  const final = p.net_worth_series[p.net_worth_series.length - 1];

  return (
    <>
      <PageHeader title={t("projection.projection")} />

      {p.alerts.length > 0 && (
        <div className="mb-5 space-y-2">
          {p.alerts.map((a, i) => (
            <div
              key={i}
              className={cx(
                "rounded-lg border px-4 py-2.5 text-sm",
                a.level === "warning" && "border-warn/50 bg-warn/10",
                a.level === "good" && "border-pos/40 bg-pos/10",
                a.level === "info" && "border-primary/30 bg-primary/8",
              )}
            >
              {a.level === "warning" ? "⚠️ " : a.level === "good" ? "👍 " : "💡 "}
              {t(`alerts.${a.code}`, { ...a.params, name: a.params.name ? tx("data", a.params.name) : "" })}
            </div>
          ))}
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label={t("projection.estimated_spending_for", { month: monthName(p.month, true) })}
          value={formatMoney(p.projected_month_end, base)}
          tone="neg"
          sub={p.avg_expenses_3m !== null ? <><Delta pct={variation(p.projected_month_end, p.avg_expenses_3m)} /> {t("projection.vs_your_average")}</> : t("projection.no_history_yet")}
        />
        <Stat label={t("projection.expected_monthly_savings")} value={formatMoney(p.expected_monthly_savings, base)} tone={p.expected_monthly_savings >= 0 ? "pos" : "neg"} sub={t("projection.expected_income_expected_spending")} />
        <Stat label={t("projection.net_worth_in_12_months")} value={formatMoney(final.net_worth, base)} sub={<>{t("projection.today")} {formatMoney(p.current_net_worth, base)}</>} />
        <Stat
          label={t("projection.runway")}
          value={p.months_of_runway === null ? "—" : `${p.months_of_runway.toLocaleString("en-US", { maximumFractionDigits: 1 })} months`}
          sub={t("projection.how_long_your_savings_would")}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={t("projection.this_month")}>
          <div className="mb-1 flex justify-between text-xs text-muted">
            <span>{t("projection.spent")} {formatMoney(p.spent, base)}</span>
            <span>{t("projection.estimated")} {formatMoney(p.projected_month_end, base)}</span>
          </div>
          <Progress pct={pctSpent} color="var(--neg)" />
          <div className="mt-1 mb-3 text-xs text-muted">
            {t("projection.day_of_of_the_month", { day: p.days_elapsed, total: p.days_in_month, pct: progressPct.toFixed(0) })}
          </div>
          <Row label={t("projection.spent_so_far")} value={formatMoney(p.spent, base)} />
          <Row
            label={t("projection.variable_spending_pace")}
            hint={t("projection.daily_spending_not_counting_recurring")}
            value={t("projection.day", { amount: formatMoney(p.variable_daily_pace, base) })}
          />
          <Row label={t("projection.recurring_items_still_to_pay")} value={formatMoney(p.pending_recurring_expenses, base)} />
          <Row
            label={t("projection.if_you_keep_this_pace")}
            hint={t("projection.spent_pending_recurring_variable_pace")}
            value={<span className="text-neg">{formatMoney(p.projected_month_end, base)}</span>}
          />
          <Row label={t("projection.earned_this_month")} value={<span className="text-pos">{formatMoney(p.earned, base)}</span>} />
          {p.pending_recurring_income > 0 && (
            <Row label={t("projection.recurring_income_still_to_arrive")} value={formatMoney(p.pending_recurring_income, base)} />
          )}
        </Card>

        <Card title={t("projection.long_term")}>
          {p.avg_expenses_3m !== null ? (
            <>
              <Row label={t("projection.average_monthly_spending_last_months", { n: Math.min(3, p.months_with_history) })} value={formatMoney(p.avg_expenses_3m, base)} />
              {p.avg_expenses_6m !== null && p.months_with_history > 3 && (
                <Row label={t("projection.average_spending_last_months", { n: p.months_with_history })} value={formatMoney(p.avg_expenses_6m, base)} />
              )}
              <Row label={t("projection.average_monthly_income")} value={formatMoney(p.avg_income_3m, base)} />
              {p.monthly_trend !== null && (
                <Row
                  label={t("projection.spending_trend")}
                  hint={t("projection.how_much_your_spending_rises")}
                  value={
                    <span className={p.monthly_trend > 0 ? "text-neg" : "text-pos"}>
                      {p.monthly_trend > 0 ? "▲ +" : "▼ "}
                      {t("projection.month", { amount: formatMoney(p.monthly_trend, base) })}
                    </span>
                  }
                />
              )}
            </>
          ) : (
            <p className="mb-2 text-sm text-muted">
              {t("projection.no_history_help")}
            </p>
          )}
          <Row label={t("projection.estimated_spending_in_12_months")} value={formatMoney(p.expenses_12_months, base)} />
          <Row
            label={t("projection.estimated_savings_in_12_months")}
            value={<span className={p.savings_12_months < 0 ? "text-neg" : "text-pos"}>{formatMoney(p.savings_12_months, base)}</span>}
          />
          <Row label={t("projection.fixed_expenses_recurring_per_month")} value={formatMoney(p.monthly_expense_commitments, base)} />
          <Row label={t("projection.fixed_income_recurring_per_month")} value={formatMoney(p.monthly_income_commitments, base)} />
        </Card>

        <Card title={t("projection.projected_net_worth_12_months")} className="lg:col-span-2">
          <NetWorthChart data={p.net_worth_series} currency={base} />
          <p className="mt-2 text-xs text-muted">
            {t("projection.assuming_that_each_month_you", { income: formatMoney(p.expected_monthly_income, base), expenses: formatMoney(p.expected_monthly_expenses, base) })}
          </p>
        </Card>

        <Card title={t("projection.projection_by_category_this_month")} className="lg:col-span-2">
          {p.categories.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-1 font-medium">{t("common.category")}</th>
                    <th className="py-1 text-right font-medium">{t("projection.so_far")}</th>
                    <th className="py-1 text-right font-medium">{t("projection.at_this_pace")}</th>
                    <th className="py-1 text-right font-medium">{t("projection.3m_average")}</th>
                    <th className="py-1 text-right font-medium">{t("projection.difference")}</th>
                  </tr>
                </thead>
                <tbody>
                  {p.categories.map((c) => (
                    <tr key={c.category_id} className="border-t border-line">
                      <td className="py-2"><span className="flex items-center gap-2"><Dot color={c.color} />{c.icon} {tx("data", c.name)}</span></td>
                      <td className="py-2 text-right"><Money value={c.total} /></td>
                      <td className="py-2 text-right font-medium"><Money value={c.projected} /></td>
                      <td className="py-2 text-right text-muted">{c.avg_3m !== null ? <Money value={c.avg_3m} /> : "—"}</td>
                      <td className="py-2 text-right"><Delta pct={variation(c.projected, c.avg_3m)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>{t("projection.no_expenses_this_month_yet")}</Empty>
          )}
        </Card>
      </div>
    </>
  );
}
