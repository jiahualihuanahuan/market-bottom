/**
 * Price-versus-indicator charts.
 *
 * These are for looking, not for scoring. The 1-year, 5-year, and full-pull
 * ranges are chart windows only. They are not the undecided percentile window.
 */

import { mapping } from "@/config/mapping";
import type { Bar } from "@/lib/market/compute";

/** US equity closing lows already used as episode markers. */
export const US_LOW_DATES = ["2009-03-09", "2020-03-23", "2022-10-12"];

export type ComparePoint = {
  d: string;
  price: number;
  a: number | null;
  b: number | null;
};

export type CompareRanges = {
  "1y": ComparePoint[];
  "5y": ComparePoint[];
  all: ComparePoint[];
};

export type CompareView = {
  id: string;
  label: string;
  priceName: string;
  aName: string | null;
  bName: string | null;
  /** "same" draws the extra lines on the price axis. "split" uses a right axis. */
  scale: "same" | "split";
  aSuffix: string;
  bSuffix: string;
  guide: number | null;
  ranges: CompareRanges;
};

export type CompareChart = {
  note: string;
  marks: string[];
  views: CompareView[];
};

const PRICE_ONLY =
  "Only price is drawn. This indicator has no history on the page, so you cannot yet see whether it lined up with the lows.";

export function priceOnlyChart(bars: Bar[] | undefined, priceName: string, note = PRICE_ONLY): CompareChart | null {
  if (!bars || bars.length < 2) return null;
  return chartOf(
    [{ id: "price", label: priceName, priceName, points: bars.map((bar) => point(bar.date, bar.close, null, null)), scale: "split", aName: null, bName: null, aSuffix: "", bSuffix: "", guide: null }],
    note,
  );
}

export function movingAverageChart(series: { id: string; label: string; bars: Bar[] }[]): CompareChart | null {
  const views = series
    .filter((item) => item.bars.length >= mapping.maLong)
    .map((item) => {
      const closes = item.bars.map((bar) => bar.close);
      const short = rollingMean(closes, mapping.maShort);
      const long = rollingMean(closes, mapping.maLong);
      return {
        id: item.id,
        label: item.label,
        priceName: item.label,
        aName: "50-day",
        bName: "200-day",
        scale: "same" as const,
        aSuffix: "",
        bSuffix: "",
        guide: null,
        points: item.bars.map((bar, index) => point(bar.date, bar.close, short[index] ?? null, long[index] ?? null)),
      };
    });
  if (views.length === 0) return null;
  return chartOf(
    views,
    "Price against its 50-day and 200-day averages. Vertical rules mark the 2009, 2020, and 2022 US lows, so you can see whether price was still under the averages there. QQQ, when shown, is split-adjusted so the averages sit on the same scale. This is not a score.",
  );
}

export function drawdownChart(series: { id: string; label: string; bars: Bar[] }[]): CompareChart | null {
  const views = series
    .filter((item) => item.bars.length > 20)
    .map((item) => {
      let peak = item.bars[0]?.close ?? 0;
      const points = item.bars.map((bar) => {
        if (bar.close > peak) peak = bar.close;
        const drawdown = peak > 0 ? (bar.close / peak - 1) * 100 : null;
        return point(bar.date, bar.close, drawdown, null);
      });
      return {
        id: item.id,
        label: item.label,
        priceName: item.label,
        aName: "Drawdown from the running high",
        bName: null,
        scale: "split" as const,
        aSuffix: "%",
        bSuffix: "",
        guide: null,
        points,
      };
    });
  if (views.length === 0) return null;
  return chartOf(
    views,
    "Price, and how far that price sat below the highest close so far in the pull. The drawdown is computed from the same price, so it describes the depth of the decline rather than an independent signal. Rules mark the US lows.",
  );
}

export function volumeChart(id: string, label: string, bars: Bar[]): CompareChart | null {
  if (bars.length < mapping.volumeAverageDays + 2) return null;
  const need = mapping.volumeAverageDays;
  const points = bars.map((bar, index) => {
    let ratio: number | null = null;
    if (bar.volume != null && index >= need) {
      let sum = 0;
      let count = 0;
      for (let cursor = index - 1; cursor >= 0 && count < need; cursor -= 1) {
        const prior = bars[cursor]?.volume;
        if (prior != null) {
          sum += prior;
          count += 1;
        }
      }
      if (count >= need && sum > 0) ratio = bar.volume / (sum / count);
    }
    return point(bar.date, bar.close, ratio, null);
  });
  return chartOf(
    [
      {
        id,
        label,
        priceName: label,
        aName: "Volume vs prior 50 sessions",
        bName: null,
        scale: "split",
        aSuffix: "×",
        bSuffix: "",
        guide: null,
        points,
      },
    ],
    "Price with volume relative to the prior 50 sessions. Spikes on falling days are the capitulation shape. No cutoff is applied. An open session still has incomplete volume. Rules mark the US lows.",
  );
}

export function alignedChart(
  priceBars: Bar[] | undefined,
  priceName: string,
  indicator: { name: string; byDate: Map<string, number>; suffix: string; guide: number | null },
  note: string,
): CompareChart | null {
  if (!priceBars || priceBars.length < 2) return null;
  const points = priceBars.map((bar) => point(bar.date, bar.close, indicator.byDate.get(bar.date) ?? null, null));
  const withValue = points.some((item) => item.a != null);
  if (!withValue) return priceOnlyChart(priceBars, priceName, note);
  return chartOf(
    [
      {
        id: "aligned",
        label: priceName,
        priceName,
        aName: indicator.name,
        bName: null,
        scale: "split",
        aSuffix: indicator.suffix,
        bSuffix: "",
        guide: indicator.guide,
        points,
      },
    ],
    note,
  );
}

export function overlayViews(
  priceBars: Bar[] | undefined,
  priceName: string,
  views: {
    id: string;
    label: string;
    seriesName: string;
    byDate: Map<string, number>;
    suffix: string;
    guide: number | null;
  }[],
  note: string,
): CompareChart | null {
  if (!priceBars || priceBars.length < 2) return null;
  const built = views
    .map((view) => {
      let first = "";
      for (const date of view.byDate.keys()) {
        if (!first || date < first) first = date;
      }
      if (!first) return null;
      const points = priceBars
        .filter((bar) => bar.date >= first)
        .map((bar) => point(bar.date, bar.close, view.byDate.get(bar.date) ?? null, null));
      if (!points.some((item) => item.a != null)) return null;
      return {
        id: view.id,
        label: view.label,
        priceName,
        aName: view.seriesName,
        bName: null,
        scale: "split" as const,
        aSuffix: view.suffix,
        bSuffix: "",
        guide: view.guide,
        points,
      };
    })
    .filter((view): view is NonNullable<typeof view> => view != null);
  if (built.length === 0) return priceOnlyChart(priceBars, priceName, note);
  return chartOf(built, note);
}

function chartOf(
  views: {
    id: string;
    label: string;
    priceName: string;
    aName: string | null;
    bName: string | null;
    scale: "same" | "split";
    aSuffix: string;
    bSuffix: string;
    guide: number | null;
    points: ComparePoint[];
  }[],
  note: string,
): CompareChart {
  return {
    note,
    marks: US_LOW_DATES,
    views: views.map((view) => ({
      id: view.id,
      label: view.label,
      priceName: view.priceName,
      aName: view.aName,
      bName: view.bName,
      scale: view.scale,
      aSuffix: view.aSuffix,
      bSuffix: view.bSuffix,
      guide: view.guide,
      ranges: toRanges(view.points),
    })),
  };
}

function toRanges(points: ComparePoint[]): CompareRanges {
  return {
    "1y": thin(points.slice(-mapping.yearSessions), 252),
    "5y": thin(points.slice(-mapping.yearSessions * 5), 280),
    all: thin(points, 360),
  };
}

function thin(points: ComparePoint[], max: number): ComparePoint[] {
  if (points.length <= max) return points.map(trim);
  const out: ComparePoint[] = [];
  const step = (points.length - 1) / (max - 1);
  for (let index = 0; index < max; index += 1) {
    const picked = points[Math.round(index * step)];
    if (picked) out.push(trim(picked));
  }
  return out;
}

function trim(pointValue: ComparePoint): ComparePoint {
  return {
    d: pointValue.d,
    price: round(pointValue.price, 2),
    a: pointValue.a == null ? null : round(pointValue.a, 2),
    b: pointValue.b == null ? null : round(pointValue.b, 2),
  };
}

function point(d: string, price: number, a: number | null, b: number | null): ComparePoint {
  return { d, price, a, b };
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function rollingMean(values: number[], sessions: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  let sum = 0;
  for (let index = 0; index < values.length; index += 1) {
    sum += values[index] ?? 0;
    if (index >= sessions) sum -= values[index - sessions] ?? 0;
    if (index >= sessions - 1) out[index] = sum / sessions;
  }
  return out;
}

export function barsByDate(bars: Bar[]): Map<string, number> {
  return new Map(bars.map((bar) => [bar.date, bar.close]));
}
