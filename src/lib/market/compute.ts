/**
 * Pure calculations for readings that Yahoo price history can support.
 * Nothing here turns a reading into a sub-score. The percentile window,
 * weights, and gauge bands are not decided, so they are not applied.
 */

export type Bar = {
  date: string;
  close: number;
  volume: number | null;
};

export function utcDate(epochSec: number): string {
  return new Date(epochSec * 1000).toISOString().slice(0, 10);
}

export function barsFromCloses(
  timestamps: number[],
  closes: Array<number | null | undefined>,
  volumes: Array<number | null | undefined>,
): Bar[] {
  const out: Bar[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const close = closes[i];
    if (typeof close !== "number" || !Number.isFinite(close)) continue;
    const volume = volumes[i];
    out.push({
      date: utcDate(timestamps[i]),
      close,
      volume: typeof volume === "number" && Number.isFinite(volume) && volume > 0 ? volume : null,
    });
  }
  return out;
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

export function trailingMean(values: number[], sessions: number): number | null {
  if (values.length < sessions) return null;
  return mean(values.slice(-sessions));
}

export function priorVolumeAverage(bars: Bar[], sessions: number): number | null {
  const sample: number[] = [];
  for (let i = bars.length - 2; i >= 0 && sample.length < sessions; i--) {
    const volume = bars[i]?.volume;
    if (volume != null) sample.push(volume);
  }
  if (sample.length < sessions) return null;
  return mean(sample);
}

export function peakOf(bars: Bar[]): { close: number; date: string } | null {
  if (bars.length === 0) return null;
  let close = bars[0].close;
  let date = bars[0].date;
  for (const bar of bars) {
    if (bar.close > close) {
      close = bar.close;
      date = bar.date;
    }
  }
  return { close, date };
}

/** Share of values strictly below `current`. Not a scoring percentile. */
export function shareBelow(values: number[], current: number): number | null {
  if (values.length === 0) return null;
  let below = 0;
  for (const value of values) if (value < current) below += 1;
  return below / values.length;
}

export function pearson(left: number[], right: number[]): number | null {
  const n = Math.min(left.length, right.length);
  if (n < 30) return null;
  const xs = left.slice(0, n);
  const ys = right.slice(0, n);
  const mx = mean(xs);
  const my = mean(ys);
  if (mx == null || my == null) return null;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  if (dx === 0 || dy === 0) return null;
  return num / Math.sqrt(dx * dy);
}

export function returnsByDate(bars: Bar[]): Map<string, number> {
  const out = new Map<string, number>();
  for (let i = 1; i < bars.length; i++) {
    const prev = bars[i - 1].close;
    if (prev === 0) continue;
    out.set(bars[i].date, bars[i].close / prev - 1);
  }
  return out;
}

export function alignedReturns(left: Bar[], right: Bar[]): { xs: number[]; ys: number[]; start: string; end: string } | null {
  const a = returnsByDate(left);
  const b = returnsByDate(right);
  const xs: number[] = [];
  const ys: number[] = [];
  let start = "";
  let end = "";
  for (const [date, value] of a) {
    const other = b.get(date);
    if (other == null) continue;
    if (!start) start = date;
    end = date;
    xs.push(value);
    ys.push(other);
  }
  if (xs.length < 30) return null;
  return { xs, ys, start, end };
}

export function rollingSimpleReturn(bars: Bar[], sessions: number): Map<string, number> {
  const out = new Map<string, number>();
  for (let index = sessions; index < bars.length; index += 1) {
    const previous = bars[index - sessions]?.close;
    const close = bars[index]?.close;
    if (previous == null || close == null || previous === 0) continue;
    out.set(bars[index]!.date, close / previous - 1);
  }
  return out;
}

export function percentFromTrailingMean(bars: Bar[], sessions: number): Map<string, number> {
  const out = new Map<string, number>();
  let sum = 0;
  for (let index = 0; index < bars.length; index += 1) {
    const close = bars[index]?.close;
    if (close == null) continue;
    sum += close;
    if (index >= sessions) sum -= bars[index - sessions]?.close ?? 0;
    if (index >= sessions - 1) {
      const average = sum / sessions;
      if (average !== 0) out.set(bars[index]!.date, (close / average - 1) * 100);
    }
  }
  return out;
}

export function sparkline(bars: Bar[], sessions: number): { d: string; v: number }[] {
  return bars.slice(-sessions).map((bar) => ({ d: bar.date, v: Number(bar.close.toFixed(4)) }));
}

export function barOnOrBefore(bars: Bar[], date: string): Bar | null {
  let found: Bar | null = null;
  for (const bar of bars) {
    if (bar.date <= date) found = bar;
    else break;
  }
  return found;
}

export function shiftIso(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function formatNumber(value: number, digits: number): string {
  return value.toLocaleString("en-CA", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatSignedPct(value: number, digits = 1): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${(value * 100).toFixed(digits)}%`;
}

export function formatPct(value: number, digits = 0): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatCompact(value: number): string {
  return value.toLocaleString("en-CA", { maximumFractionDigits: 0 });
}

export function formatToronto(epochMs: number): string {
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Toronto",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(epochMs));
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Toronto",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(epochMs));
  return `${date.replace(",", "")} · ${time} Toronto`;
}

export function formatDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** US cash session, used for both NYSE and TSX hours. */
export function sessionState(lastBarDate: string, now = new Date()): "live" | "settled" {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(now);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const today = `${pick("year")}-${pick("month")}-${pick("day")}`;
  const weekday = pick("weekday");
  if (weekday === "Sat" || weekday === "Sun") return "settled";
  if (lastBarDate !== today) return "settled";
  const hour = Number(pick("hour"));
  const minute = Number(pick("minute"));
  const afterClose = hour > 16 || (hour === 16 && minute >= 15);
  return afterClose ? "settled" : "live";
}

export function higherThanSentence(values: number[], current: number, noun: string, start: string, end: string): string | null {
  const share = shareBelow(values, current);
  if (share == null) return null;
  return `Higher than ${formatPct(share)} of ${noun} from ${formatDay(start)} to ${formatDay(end)} (${values.length.toLocaleString("en-CA")} sessions). This is context, not a sub-score. The history window for scoring is not set.`;
}
