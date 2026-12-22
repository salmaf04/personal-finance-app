"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { compact, formatMoney, monthName } from "@/lib/format";
import type { CategoryTotal, TrendPoint } from "@/lib/types";

const axis = { stroke: "var(--muted)", fontSize: 12, tickLine: false, axisLine: false } as const;
const tooltipStyle = {
  contentStyle: {
    background: "var(--surface)",
    border: "1px solid var(--line)",
    borderRadius: 8,
    fontSize: 13,
    color: "var(--fg)",
  },
  labelStyle: { color: "var(--fg)", fontWeight: 600 },
  cursor: { fill: "var(--surface-2)" },
};

export function TrendChart({ data, currency, height = 260 }: { data: TrendPoint[]; currency: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barGap={2}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="month" tickFormatter={(m) => monthName(m)} {...axis} />
        <YAxis tickFormatter={compact} width={48} {...axis} />
        <Tooltip
          {...tooltipStyle}
          labelFormatter={(m) => monthName(String(m), true)}
          formatter={(v, name) => [formatMoney(Number(v), currency), name]}
        />
        <Legend wrapperStyle={{ fontSize: 13 }} />
        <Bar dataKey="income" name="Income" fill="var(--pos)" radius={[4, 4, 0, 0]} maxBarSize={28} />
        <Bar dataKey="expenses" name="Expenses" fill="var(--neg)" radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CategoryDonut({ data, currency, height = 220 }: { data: CategoryTotal[]; currency: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie data={data} dataKey="total" nameKey="name" innerRadius="58%" outerRadius="92%" paddingAngle={2} stroke="none">
          {data.map((c) => (
            <Cell key={c.category_id} fill={c.color} />
          ))}
        </Pie>
        <Tooltip {...tooltipStyle} formatter={(v, name) => [formatMoney(Number(v), currency), name]} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function PaceChart({
  current,
  previous,
  avg,
  daysInMonth,
  currency,
}: {
  current: { day: number; cumulative: number }[];
  previous: { day: number; cumulative: number }[];
  avg?: number | null;
  daysInMonth: number;
  currency: string;
}) {
  const data = Array.from({ length: daysInMonth }, (_, i) => ({
    day: i + 1,
    current: current[i]?.cumulative,
    previous: previous[i]?.cumulative,
    avg: avg ? (avg / daysInMonth) * (i + 1) : undefined,
  }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="day" {...axis} />
        <YAxis tickFormatter={compact} width={48} {...axis} />
        <Tooltip {...tooltipStyle} labelFormatter={(d) => `Day ${d}`} formatter={(v, name) => [formatMoney(Number(v), currency), name]} />
        <Legend wrapperStyle={{ fontSize: 13 }} />
        <Line dataKey="current" name="This month" stroke="var(--neg)" strokeWidth={2.5} dot={false} connectNulls={false} />
        <Line dataKey="previous" name="Previous month" stroke="var(--muted)" strokeWidth={1.5} dot={false} strokeDasharray="4 3" />
        {avg ? (
          <Line dataKey="avg" name="Average pace" stroke="var(--primary)" strokeWidth={1.5} dot={false} strokeDasharray="2 4" />
        ) : null}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function NetWorthChart({ data, currency }: { data: { month: string; net_worth: number }[]; currency: string }) {
  const falling = data.length > 1 && data[data.length - 1].net_worth < data[0].net_worth;
  const color = falling ? "var(--neg)" : "var(--pos)";
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="gpat" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.35} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="month" tickFormatter={(m) => monthName(m)} {...axis} />
        <YAxis tickFormatter={compact} width={52} {...axis} />
        <Tooltip
          {...tooltipStyle}
          labelFormatter={(m) => monthName(String(m), true)}
          formatter={(v) => [formatMoney(Number(v), currency), "Net worth"]}
        />
        <Area dataKey="net_worth" stroke={color} strokeWidth={2.5} fill="url(#gpat)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}
