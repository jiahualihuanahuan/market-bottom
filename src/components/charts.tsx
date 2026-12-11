import { useState } from "react";
import {
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CompareChart, ComparePoint, CompareView } from "@/lib/market/compare";
import type { EpisodePoint } from "@/lib/market/types";

const tipStyle = {
  background: "var(--color-canvas)",
  border: "1px solid var(--color-line)",
  borderRadius: 0,
  color: "var(--color-ink)",
  fontSize: 12,
};

const ranges = [
  { id: "1y", label: "1Y" },
  { id: "5y", label: "5Y" },
  { id: "all", label: "All" },
] as const;

type RangeId = (typeof ranges)[number]["id"];

export function IndicatorChart({ chart }: { chart: CompareChart }) {
  const [range, setRange] = useState<RangeId>("all");
  const [viewId, setViewId] = useState(chart.views[0]?.id ?? "");
  const view = chart.views.find((item) => item.id === viewId) ?? chart.views[0];
  if (!view) return null;
  const points = view.ranges[range];
  const marks = chart.marks
    .map((date) => nearestDate(points, date))
    .filter((date): date is string => date != null);
  const indicatorAxis = view.scale === "split" ? "ind" : "price";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        {chart.views.length > 1 ? (
          <div className="flex flex-wrap gap-2">
            {chart.views.map((item) => (
              <ChartButton key={item.id} pressed={item.id === view.id} onClick={() => setViewId(item.id)}>
                {item.label}
              </ChartButton>
            ))}
          </div>
        ) : (
          <p className="text-xs tracking-widest text-faint uppercase">
            {view.aName ? `${view.priceName} · ${view.aName}` : `${view.priceName} only`}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {ranges.map((item) => (
            <ChartButton key={item.id} pressed={item.id === range} onClick={() => setRange(item.id)}>
              {item.label}
            </ChartButton>
          ))}
        </div>
      </div>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
            <XAxis
              dataKey="d"
              tick={{ fill: "var(--color-faint)", fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              minTickGap={48}
              tickFormatter={axisDate}
            />
            <YAxis
              yAxisId="price"
              width={48}
              tick={{ fill: "var(--color-bronze)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={compactTick}
            />
            {view.aName && view.scale === "split" ? (
              <YAxis
                yAxisId="ind"
                orientation="right"
                width={40}
                tick={{ fill: "var(--color-muted)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={compactTick}
              />
            ) : null}
            <Tooltip
              contentStyle={tipStyle}
              labelStyle={{ color: "var(--color-muted)" }}
              formatter={(value, name) => formatTip(value, name, view)}
            />
            {marks.map((date) => (
              <ReferenceLine key={date} x={date} yAxisId="price" stroke="var(--color-line)" />
            ))}
            {view.guide != null && view.aName ? (
              <ReferenceLine
                y={view.guide}
                yAxisId={indicatorAxis}
                stroke="var(--color-line)"
                strokeDasharray="3 3"
              />
            ) : null}
            <Line
              yAxisId="price"
              type="monotone"
              dataKey="price"
              name="price"
              stroke="var(--color-bronze)"
              dot={false}
              strokeWidth={1.5}
              isAnimationActive={false}
            />
            {view.aName ? (
              <Line
                yAxisId={indicatorAxis}
                type="monotone"
                dataKey="a"
                name="a"
                stroke="var(--color-ink)"
                dot={false}
                strokeWidth={1.25}
                isAnimationActive={false}
                connectNulls={view.scale === "split"}
              />
            ) : null}
            {view.bName ? (
              <Line
                yAxisId="price"
                type="monotone"
                dataKey="b"
                name="b"
                stroke="var(--color-faint)"
                dot={false}
                strokeWidth={1.15}
                isAnimationActive={false}
              />
            ) : null}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="text-xs text-faint">
        <span className="text-bronze">{view.priceName}</span>
        {view.aName ? ` · ${view.aName}` : " · no indicator series"}
        {view.bName ? ` · ${view.bName}` : ""}
        {marks.length > 0 ? " · rules mark US lows in view" : ""}
      </p>
      <p className="text-xs leading-relaxed text-muted">{chart.note}</p>
    </div>
  );
}

function ChartButton({
  children,
  pressed,
  onClick,
}: {
  children: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={
        pressed
          ? "min-h-11 border border-ink bg-ink px-3 text-xs text-canvas"
          : "min-h-11 border border-line px-3 text-xs text-ink"
      }
    >
      {children}
    </button>
  );
}

function formatTip(value: unknown, name: unknown, view: CompareView): [string, string] {
  const numeric = typeof value === "number" ? value : Number(value);
  const text = Number.isFinite(numeric)
    ? numeric.toLocaleString("en-CA", { maximumFractionDigits: 2 })
    : "—";
  if (name === "price") return [text, view.priceName];
  if (name === "a") return [`${text}${view.aSuffix}`, view.aName ?? "Indicator"];
  if (name === "b") return [`${text}${view.bSuffix}`, view.bName ?? "Line"];
  return [text, String(name)];
}

function compactTick(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1000) return `${(value / 1000).toFixed(1)}k`;
  if (abs >= 100) return value.toFixed(0);
  if (abs >= 10) return value.toFixed(0);
  return value.toFixed(1);
}

function axisDate(value: string): string {
  return value.slice(0, 4);
}

function nearestDate(points: ComparePoint[], target: string): string | null {
  const targetMs = Date.parse(`${target}T00:00:00Z`);
  let best: string | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const point of points) {
    const diff = Math.abs(Date.parse(`${point.d}T00:00:00Z`) - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = point.d;
    }
  }
  if (best == null || bestDiff > 12 * 24 * 60 * 60 * 1000) return null;
  return best;
}

export function EpisodeChart({
  points,
  peakMark,
  bottomMark,
}: {
  points: EpisodePoint[];
  peakMark: string | null;
  bottomMark: string | null;
}) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <XAxis dataKey="date" hide />
          <YAxis
            yAxisId="px"
            domain={["auto", "auto"]}
            width={36}
            tick={{ fill: "var(--color-faint)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            yAxisId="vix"
            orientation="right"
            domain={["auto", "auto"]}
            width={32}
            tick={{ fill: "var(--color-faint)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={tipStyle}
            labelStyle={{ color: "var(--color-muted)" }}
            formatter={(value, name) => {
              const numeric = typeof value === "number" ? value : Number(value);
              const label = name === "vix" ? "VIX" : "S&P, peak = 100";
              return [Number.isFinite(numeric) ? numeric.toFixed(1) : "—", label];
            }}
          />
          {peakMark ? <ReferenceLine yAxisId="px" x={peakMark} stroke="var(--color-line)" /> : null}
          {bottomMark ? <ReferenceLine yAxisId="px" x={bottomMark} stroke="var(--color-bronze)" /> : null}
          <Line
            yAxisId="px"
            type="monotone"
            dataKey="indexed"
            name="indexed"
            stroke="var(--color-bronze)"
            dot={false}
            strokeWidth={1.5}
            isAnimationActive={false}
          />
          <Line
            yAxisId="vix"
            type="monotone"
            dataKey="vix"
            name="vix"
            stroke="var(--color-muted)"
            dot={false}
            strokeWidth={1.25}
            isAnimationActive={false}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
