"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMnt } from "@/lib/money";

type Point = { day: string; revenue: number; orders: number };

const short = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}сая` : n >= 1_000 ? `${Math.round(n / 1_000)}мян` : String(n));
const dayLabel = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

export function RevenueChart({ data }: { data: Point[] }) {
  return (
    <div className="h-64 w-full" role="img" aria-label="Өдөр тутмын орлогын график">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-caramel)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--color-caramel)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--color-border)" />
          <XAxis dataKey="day" tickFormatter={dayLabel} tickLine={false} axisLine={false} fontSize={11} minTickGap={24} stroke="var(--color-muted-foreground)" />
          <YAxis tickFormatter={short} tickLine={false} axisLine={false} fontSize={11} width={48} stroke="var(--color-muted-foreground)" />
          <Tooltip
            formatter={(v) => [formatMnt(Number(v)), "Орлого"]}
            labelFormatter={(l) => String(l)}
            contentStyle={{ borderRadius: 12, border: "1px solid var(--color-border)", fontSize: 12 }}
          />
          <Area type="monotone" dataKey="revenue" stroke="var(--color-caramel)" strokeWidth={2} fill="url(#rev)" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
