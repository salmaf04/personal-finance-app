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
import { compacto, dinero, nombreMes } from "@/lib/format";
import type { CategoriaTotal, PuntoTendencia } from "@/lib/types";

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

export function TendenciaChart({ data, moneda, height = 260 }: { data: PuntoTendencia[]; moneda: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barGap={2}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="mes" tickFormatter={(m) => nombreMes(m)} {...axis} />
        <YAxis tickFormatter={compacto} width={48} {...axis} />
        <Tooltip
          {...tooltipStyle}
          labelFormatter={(m) => nombreMes(String(m), true)}
          formatter={(v, name) => [dinero(Number(v), moneda), name]}
        />
        <Legend wrapperStyle={{ fontSize: 13 }} />
        <Bar dataKey="ingresos" name="Ingresos" fill="var(--pos)" radius={[4, 4, 0, 0]} maxBarSize={28} />
        <Bar dataKey="gastos" name="Gastos" fill="var(--neg)" radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CategoriasDonut({ data, moneda, height = 220 }: { data: CategoriaTotal[]; moneda: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie data={data} dataKey="total" nameKey="nombre" innerRadius="58%" outerRadius="92%" paddingAngle={2} stroke="none">
          {data.map((c) => (
            <Cell key={c.categoria_id} fill={c.color} />
          ))}
        </Pie>
        <Tooltip {...tooltipStyle} formatter={(v, name) => [dinero(Number(v), moneda), name]} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function RitmoChart({
  actual,
  anterior,
  promedio,
  diasMes,
  moneda,
}: {
  actual: { dia: number; acumulado: number }[];
  anterior: { dia: number; acumulado: number }[];
  promedio?: number | null;
  diasMes: number;
  moneda: string;
}) {
  const data = Array.from({ length: diasMes }, (_, i) => ({
    dia: i + 1,
    actual: actual[i]?.acumulado,
    anterior: anterior[i]?.acumulado,
    promedio: promedio ? (promedio / diasMes) * (i + 1) : undefined,
  }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="dia" {...axis} />
        <YAxis tickFormatter={compacto} width={48} {...axis} />
        <Tooltip {...tooltipStyle} labelFormatter={(d) => `Día ${d}`} formatter={(v, name) => [dinero(Number(v), moneda), name]} />
        <Legend wrapperStyle={{ fontSize: 13 }} />
        <Line dataKey="actual" name="Este mes" stroke="var(--neg)" strokeWidth={2.5} dot={false} connectNulls={false} />
        <Line dataKey="anterior" name="Mes anterior" stroke="var(--muted)" strokeWidth={1.5} dot={false} strokeDasharray="4 3" />
        {promedio ? (
          <Line dataKey="promedio" name="Ritmo promedio" stroke="var(--primary)" strokeWidth={1.5} dot={false} strokeDasharray="2 4" />
        ) : null}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function PatrimonioChart({ data, moneda }: { data: { mes: string; patrimonio: number }[]; moneda: string }) {
  const baja = data.length > 1 && data[data.length - 1].patrimonio < data[0].patrimonio;
  const color = baja ? "var(--neg)" : "var(--pos)";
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
        <XAxis dataKey="mes" tickFormatter={(m) => nombreMes(m)} {...axis} />
        <YAxis tickFormatter={compacto} width={52} {...axis} />
        <Tooltip
          {...tooltipStyle}
          labelFormatter={(m) => nombreMes(String(m), true)}
          formatter={(v) => [dinero(Number(v), moneda), "Patrimonio"]}
        />
        <Area dataKey="patrimonio" stroke={color} strokeWidth={2.5} fill="url(#gpat)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}
