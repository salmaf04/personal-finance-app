"use client";

import { NetWorthChart } from "@/components/charts";
import { Card, cx, Delta, Dot, Empty, Loading, Money, PageHeader, Progress, Stat } from "@/components/ui";
import { useProjection } from "@/lib/api";
import { formatMoney, monthName, variation } from "@/lib/format";
import { useConfig } from "@/lib/api";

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
  const { data: p } = useProjection();
  const { data: config } = useConfig();
  if (!p || !config) return <Loading />;
  const base = config.base_currency;
  const progressPct = (p.days_elapsed / p.days_in_month) * 100;
  const pctSpent = p.projected_month_end > 0 ? (p.spent / p.projected_month_end) * 100 : 0;
  const final = p.net_worth_series[p.net_worth_series.length - 1];

  return (
    <>
      <PageHeader title="Projection" />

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
              {a.text}
            </div>
          ))}
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label={`Estimated spending for ${monthName(p.month, true)}`}
          value={formatMoney(p.projected_month_end, base)}
          tone="neg"
          sub={p.avg_expenses_3m !== null ? <><Delta pct={variation(p.projected_month_end, p.avg_expenses_3m)} /> vs your average</> : "No history yet"}
        />
        <Stat label="Expected monthly savings" value={formatMoney(p.expected_monthly_savings, base)} tone={p.expected_monthly_savings >= 0 ? "pos" : "neg"} sub="Expected income − expected spending" />
        <Stat label="Net worth in 12 months" value={formatMoney(final.net_worth, base)} sub={<>Today: {formatMoney(p.current_net_worth, base)}</>} />
        <Stat
          label="Runway"
          value={p.months_of_runway === null ? "—" : `${p.months_of_runway.toLocaleString("en-US", { maximumFractionDigits: 1 })} months`}
          sub="How long your savings would last with no income"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="This month">
          <div className="mb-1 flex justify-between text-xs text-muted">
            <span>Spent: {formatMoney(p.spent, base)}</span>
            <span>Estimated: {formatMoney(p.projected_month_end, base)}</span>
          </div>
          <Progress pct={pctSpent} color="var(--neg)" />
          <div className="mt-1 mb-3 text-xs text-muted">
            Day {p.days_elapsed} of {p.days_in_month} ({progressPct.toFixed(0)}% of the month)
          </div>
          <Row label="Spent so far" value={formatMoney(p.spent, base)} />
          <Row
            label="Variable spending pace"
            hint="Daily spending not counting recurring items"
            value={`${formatMoney(p.variable_daily_pace, base)}/day`}
          />
          <Row label="Recurring items still to pay" value={formatMoney(p.pending_recurring_expenses, base)} />
          <Row
            label="If you keep this pace, you'll spend"
            hint="Spent + pending recurring + variable pace × remaining days"
            value={<span className="text-neg">{formatMoney(p.projected_month_end, base)}</span>}
          />
          <Row label="Earned this month" value={<span className="text-pos">{formatMoney(p.earned, base)}</span>} />
          {p.pending_recurring_income > 0 && (
            <Row label="Recurring income still to arrive" value={formatMoney(p.pending_recurring_income, base)} />
          )}
        </Card>

        <Card title="Long term">
          {p.avg_expenses_3m !== null ? (
            <>
              <Row label={`Average monthly spending (last ${Math.min(3, p.months_with_history)} months)`} value={formatMoney(p.avg_expenses_3m, base)} />
              {p.avg_expenses_6m !== null && p.months_with_history > 3 && (
                <Row label={`Average spending (last ${p.months_with_history} months)`} value={formatMoney(p.avg_expenses_6m, base)} />
              )}
              <Row label="Average monthly income" value={formatMoney(p.avg_income_3m, base)} />
              {p.monthly_trend !== null && (
                <Row
                  label="Spending trend"
                  hint="How much your spending rises or falls each month (linear regression)"
                  value={
                    <span className={p.monthly_trend > 0 ? "text-neg" : "text-pos"}>
                      {p.monthly_trend > 0 ? "▲ +" : "▼ "}
                      {formatMoney(p.monthly_trend, base)}/month
                    </span>
                  }
                />
              )}
            </>
          ) : (
            <p className="mb-2 text-sm text-muted">
              There are no previous full months yet; estimates use only the current month. With 3 or more months of data
              they will be much more reliable.
            </p>
          )}
          <Row label="Estimated spending in 12 months" value={formatMoney(p.expenses_12_months, base)} />
          <Row
            label="Estimated savings in 12 months"
            value={<span className={p.savings_12_months < 0 ? "text-neg" : "text-pos"}>{formatMoney(p.savings_12_months, base)}</span>}
          />
          <Row label="Fixed expenses (recurring) per month" value={formatMoney(p.monthly_expense_commitments, base)} />
          <Row label="Fixed income (recurring) per month" value={formatMoney(p.monthly_income_commitments, base)} />
        </Card>

        <Card title="Projected net worth (12 months)" className="lg:col-span-2">
          <NetWorthChart data={p.net_worth_series} currency={base} />
          <p className="mt-2 text-xs text-muted">
            Assuming that each month you earn {formatMoney(p.expected_monthly_income, base)} and spend{" "}
            {formatMoney(p.expected_monthly_expenses, base)}. Calculated with current exchange rates.
          </p>
        </Card>

        <Card title="Projection by category (this month)" className="lg:col-span-2">
          {p.categories.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-1 font-medium">Category</th>
                    <th className="py-1 text-right font-medium">So far</th>
                    <th className="py-1 text-right font-medium">At this pace</th>
                    <th className="py-1 text-right font-medium">3m average</th>
                    <th className="py-1 text-right font-medium">Difference</th>
                  </tr>
                </thead>
                <tbody>
                  {p.categories.map((c) => (
                    <tr key={c.category_id} className="border-t border-line">
                      <td className="py-2"><span className="flex items-center gap-2"><Dot color={c.color} />{c.icon} {c.name}</span></td>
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
            <Empty>No expenses this month yet.</Empty>
          )}
        </Card>
      </div>
    </>
  );
}
