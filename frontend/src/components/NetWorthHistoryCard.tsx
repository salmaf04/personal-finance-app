"use client";

import { useState } from "react";
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useNetWorthHistory } from "@/lib/api";
import { compact, formatMoney, monthName } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { NetWorthPoint } from "@/lib/types";
import { Button, Card, Delta, Loading, Stat } from "./ui";

const RANGES = [
  { months: 6, key: "history.range_6" },
  { months: 12, key: "history.range_12" },
  { months: 24, key: "history.range_24" },
  { months: 120, key: "history.range_all" },
];
const COLORS = ["#3d6df2", "#18a058", "#e8590c", "#9b51e0", "#d6336c", "#0ca5b0", "#e2b93b"];
const axis = { stroke: "var(--muted)", fontSize: 12, tickLine: false, axisLine: false } as const;

/** Month-end net worth over time, split by currency, with a dashed line valued at today's rates. */
export function NetWorthHistoryCard() {
  const t = useT();
  const [months, setMonths] = useState(12);
  const { data } = useNetWorthHistory(months);

  return (
    <Card
      title={t("history.title")}
      className="lg:col-span-2"
      actions={RANGES.map((r) => (
        <Button key={r.months} size="sm" variant={months === r.months ? "primary" : "ghost"} onClick={() => setMonths(r.months)}>
          {t(r.key)}
        </Button>
      ))}
    >
      {!data ? <Loading /> : <NetWorthHistoryView points={data.points} base={data.base_currency} />}
    </Card>
  );
}

export function NetWorthHistoryView({ points, base }: { points: NetWorthPoint[]; base: string }) {
  const t = useT();
  const currencies = [...new Set(points.flatMap((p) => Object.keys(p.by_currency)))];
  const rows = points.map((p) => ({ month: p.month, current_rates: p.net_worth_current_rates, ...p.by_currency }));
  const first = points[0];
  const last = points[points.length - 1];
  const change = first && last ? last.net_worth - first.net_worth : 0;
  // How much of the change would exist even with frozen exchange rates (i.e. real saving/spending).
  const changeFrozen = first && last ? last.net_worth_current_rates - first.net_worth_current_rates : 0;

  return (
    <>
      {points.length < 2 ? (
        <p className="py-6 text-center text-sm text-muted">{t("history.not_enough")}</p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Stat label={t("history.now")} value={formatMoney(last.net_worth, base)} />
            <Stat
              label={t("history.since", { month: monthName(first.month) })}
              value={formatMoney(first.net_worth, base)}
            />
            <Stat
              label={t("history.change")}
              value={formatMoney(change, base)}
              tone={change >= 0 ? "pos" : "neg"}
              sub={
                <>
                  <Delta pct={first.net_worth ? (change / Math.abs(first.net_worth)) * 100 : null} upIsBad={false} />
                  {Math.abs(change - changeFrozen) >= 0.005 && (
                    <> · {formatMoney(change - changeFrozen, base)} {t("history.change_rates_only")}</>
                  )}
                </>
              }
            />
          </div>
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="month" tickFormatter={(m) => monthName(m)} {...axis} />
              <YAxis tickFormatter={compact} width={52} {...axis} />
              <Tooltip
                contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, color: "var(--fg)" }}
                labelFormatter={(m) => monthName(String(m), true)}
                formatter={(v, name) => [formatMoney(Number(v), base), name]}
              />
              <Legend wrapperStyle={{ fontSize: 13 }} />
              {currencies.map((code, i) => (
                <Area
                  key={code}
                  dataKey={code}
                  name={code}
                  stackId="net-worth"
                  stroke={COLORS[i % COLORS.length]}
                  fill={COLORS[i % COLORS.length]}
                  fillOpacity={0.35}
                />
              ))}
              <Line
                dataKey="current_rates"
                name={t("history.at_current_rates")}
                stroke="var(--fg)"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
          <p className="mt-2 text-xs text-muted">{t("history.help")}</p>
        </>
      )}
    </>
  );
}
