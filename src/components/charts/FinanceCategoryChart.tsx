"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMinorCurrency, getCurrencyMinorDigits } from "@/lib/money";

const BRUTAL_BAR_COLORS = [
  "#C4A1FF",
  "#FFB2EF",
  "#69D2E7",
  "#BAFCA2",
  "#FFDB58",
  "#FF7A5C",
];

export function FinanceCategoryChart({
  data,
  currency,
}: {
  data: Array<{ category: string; amountMinor: number }>;
  currency: string;
}) {
  if (!data.length) {
    return (
      <div className="flex h-52 items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-cream)]/50 text-sm font-semibold text-[var(--text-muted)] px-4 text-center">
        No actual expenses recorded yet to chart.
      </div>
    );
  }

  const divisor = 10 ** getCurrencyMinorDigits(currency);
  const chartData = data.slice(0, 6).map((item) => ({
    name: item.category,
    amountMinor: item.amountMinor,
    majorValue: item.amountMinor / divisor,
  }));

  return (
    <div className="h-64 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11, fill: "var(--text-primary)", fontWeight: 700 }}
            axisLine={{ stroke: "var(--border-ink)", strokeWidth: 2 }}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "var(--text-secondary)", fontWeight: 600 }}
            axisLine={{ stroke: "var(--border-ink)", strokeWidth: 2 }}
            tickLine={false}
            width={56}
          />
          <Tooltip
            formatter={(_val, _name, item) => {
              const payload = item?.payload as { amountMinor?: number } | undefined;
              return formatMinorCurrency(payload?.amountMinor ?? 0, currency);
            }}
            contentStyle={{
              borderRadius: "12px",
              border: "2px solid var(--border-ink)",
              boxShadow: "3px 3px 0 var(--shadow-ink)",
              backgroundColor: "var(--surface-card)",
              color: "var(--text-primary)",
              fontSize: "12px",
              fontWeight: 700,
            }}
            itemStyle={{ color: "var(--text-primary)" }}
          />
          <Bar
            dataKey="majorValue"
            radius={[8, 8, 0, 0]}
            stroke="var(--border-ink)"
            strokeWidth={2}
          >
            {chartData.map((entry, idx) => (
              <Cell
                key={entry.name}
                fill={BRUTAL_BAR_COLORS[idx % BRUTAL_BAR_COLORS.length]}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <table className="sr-only">
        <caption>Actual spending by category ({currency})</caption>
        <thead>
          <tr>
            <th>Category</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {chartData.map((item) => (
            <tr key={item.name}>
              <td>{item.name}</td>
              <td>{formatMinorCurrency(item.amountMinor, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
