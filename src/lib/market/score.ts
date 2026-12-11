/**
 * Equal-weight composite.
 *
 * Each indicator is ranked against its own whole downloaded history.
 * A high rank means the washed-out end (fear, weak breadth, a deep drawdown),
 * not the expensive or calm end. Indicators in a category are averaged, then
 * the categories are averaged with equal weight. The gauge bands are standard
 * deviations of that composite, out to 3 SD.
 */

export type ScorePoint = { d: string; v: number };

export type ScoreSeries = {
  id: string;
  name: string;
  categoryId: string;
  categoryName: string;
  /** When true, a high raw value sits at the washed-out end. */
  highIsBottom: boolean;
  points: ScorePoint[];
};

export type GaugeCategory = {
  id: string;
  name: string;
  score: number;
  members: string[];
};

export type GaugeExcluded = { name: string; reason: string };

export type Gauge = {
  score: number | null;
  z: number | null;
  band: string;
  mean: number | null;
  sd: number | null;
  sample: number;
  asOf: string | null;
  categories: GaugeCategory[];
  excluded: GaugeExcluded[];
  note: string;
  /** Server-side only. Stripped before the page payload. */
  history: ScorePoint[];
  todayById: Record<string, number>;
};

const MIN_POINTS = 30;

export function buildGauge(series: ScoreSeries[], excluded: GaugeExcluded[]): Gauge {
  const ready = series
    .map(prepare)
    .filter((item): item is Prepared => item != null);
  const dropped: GaugeExcluded[] = series
    .filter((item) => item.points.filter((point) => Number.isFinite(point.v)).length < MIN_POINTS)
    .map((item) => ({
      name: item.name,
      reason: "Fewer than 30 sessions, so it is not ranked yet.",
    }));

  const groups = new Map<string, Prepared[]>();
  for (const item of ready) {
    const list = groups.get(item.categoryId) ?? [];
    list.push(item);
    groups.set(item.categoryId, list);
  }

  const note =
    "Equal weight across categories that have a history. Inside a category, each included indicator has equal weight. Each indicator is ranked on its whole downloaded history. A higher number means today is further toward the washed-out end: higher fear, weaker breadth, or a deeper drawdown. Bands are standard deviations of this composite, out to 3 SD. This is not a trading signal.";

  if (groups.size === 0) {
    return blank([...excluded, ...dropped], "Nothing has enough history to score.", note);
  }

  const dates = commonDates([...groups.values()]);
  if (dates.length < MIN_POINTS) {
    return blank(
      [...excluded, ...dropped],
      "The categories do not overlap on enough sessions to score.",
      note,
    );
  }

  const history: ScorePoint[] = [];
  for (const date of dates) {
    const value = compositeOn(date, groups);
    if (value != null) history.push({ d: date, v: value });
  }
  const today = history[history.length - 1];
  if (!today || history.length < MIN_POINTS) {
    return blank([...excluded, ...dropped], "Not enough overlapping sessions.", note);
  }

  const values = history.map((point) => point.v);
  const mean = average(values);
  const sd = deviation(values, mean);
  const z = sd > 0 ? (today.v - mean) / sd : null;
  const categories = categoriesOn(today.d, groups);

  return {
    score: round(today.v),
    z: z == null ? null : round(z, 2),
    band: bandLabel(z),
    mean: round(mean),
    sd: round(sd, 2),
    sample: history.length,
    asOf: today.d,
    categories,
    excluded: [...excluded, ...dropped],
    note,
    history,
    todayById: todayScores(today.d, ready),
  };
}

type Prepared = ScoreSeries & {
  sorted: number[];
  byDate: Map<string, number>;
};

function prepare(series: ScoreSeries): Prepared | null {
  const points = series.points.filter((point) => Number.isFinite(point.v));
  if (points.length < MIN_POINTS) return null;
  const byDate = new Map<string, number>();
  for (const point of points) byDate.set(point.d, point.v);
  const sorted = [...byDate.values()].sort((a, b) => a - b);
  return { ...series, points, sorted, byDate };
}

function commonDates(groups: Prepared[][]): string[] {
  const sets = groups.map((group) => {
    const dates = new Set<string>();
    for (const series of group) for (const date of series.byDate.keys()) dates.add(date);
    return dates;
  });
  const [first, ...rest] = sets;
  if (!first) return [];
  const out: string[] = [];
  for (const date of first) {
    if (rest.every((set) => set.has(date))) out.push(date);
  }
  out.sort();
  return out;
}

function compositeOn(date: string, groups: Map<string, Prepared[]>): number | null {
  const scores: number[] = [];
  for (const group of groups.values()) {
    const members: number[] = [];
    for (const series of group) {
      const value = series.byDate.get(date);
      if (value == null) continue;
      members.push(rank(series.sorted, value, series.highIsBottom));
    }
    if (members.length === 0) return null;
    scores.push(average(members));
  }
  if (scores.length !== groups.size) return null;
  return average(scores);
}

function categoriesOn(date: string, groups: Map<string, Prepared[]>): GaugeCategory[] {
  const out: GaugeCategory[] = [];
  for (const [id, group] of groups) {
    const members: number[] = [];
    const names: string[] = [];
    for (const series of group) {
      const value = series.byDate.get(date);
      if (value == null) continue;
      members.push(rank(series.sorted, value, series.highIsBottom));
      names.push(series.name);
    }
    if (members.length === 0) continue;
    out.push({ id, name: group[0]?.categoryName ?? id, score: round(average(members)), members: names });
  }
  return out;
}

function todayScores(date: string, series: Prepared[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of series) {
    const value = item.byDate.get(date);
    if (value == null) continue;
    out[item.id] = round(rank(item.sorted, value, item.highIsBottom));
  }
  return out;
}

function rank(sorted: number[], value: number, highIsBottom: boolean): number {
  const below = lowerBound(sorted, value) / sorted.length;
  const above = (sorted.length - upperBound(sorted, value)) / sorted.length;
  return (highIsBottom ? below : above) * 100;
}

function lowerBound(sorted: number[], value: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function upperBound(sorted: number[], value: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! <= value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function bandLabel(z: number | null): string {
  if (z == null) return "No spread in the composite yet.";
  const side = z > 0 ? "above" : "below";
  const abs = Math.abs(z);
  if (abs >= 3) return `${z.toFixed(1)} SD ${side} its average, at or beyond 3 SD.`;
  if (abs >= 2) return `${z.toFixed(1)} SD ${side} its average, between 2 and 3 SD.`;
  if (abs >= 1) return `${z.toFixed(1)} SD ${side} its average, between 1 and 2 SD.`;
  return `${z.toFixed(1)} SD from its average, inside 1 SD.`;
}

function blank(excluded: GaugeExcluded[], band: string, note: string): Gauge {
  return {
    score: null,
    z: null,
    band,
    mean: null,
    sd: null,
    sample: 0,
    asOf: null,
    categories: [],
    excluded,
    note,
    history: [],
    todayById: {},
  };
}

function average(values: number[]): number {
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

function deviation(values: number[], mean: number): number {
  if (values.length < 2) return 0;
  let sum = 0;
  for (const value of values) {
    const delta = value - mean;
    sum += delta * delta;
  }
  return Math.sqrt(sum / (values.length - 1));
}

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
