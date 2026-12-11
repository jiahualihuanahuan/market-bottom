/**
 * Breadth from member prices.
 *
 * Yahoo does not publish the advance–decline tape or the index membership,
 * so the membership list is read from the public S&P 500 table and every
 * close is a Yahoo chart. Figures are counts and ratios, not a score.
 */

import { mapping } from "@/config/mapping";
import { barsFromCloses } from "@/lib/market/compute";

const UA = "Mozilla/5.0 (compatible; MarketBottom/1.0; +https://finance.yahoo.com)";
const YAHOO = "https://query1.finance.yahoo.com";
const POOL = 12;

export type BreadthDay = {
  date: string;
  adv: number;
  dec: number;
  unch: number;
  highs: number;
  lows: number;
  above50: number;
  eligible50: number;
  above200: number;
  eligible200: number;
  ad: number;
  advanceRatio: number | null;
  thrustEma: number | null;
};

export type BreadthPack = {
  error: string | null;
  loaded: number;
  requested: number;
  days: BreadthDay[];
  thrustNote: string | null;
};

export async function loadBreadth(): Promise<BreadthPack> {
  const empty = (error: string): BreadthPack => ({
    error,
    loaded: 0,
    requested: 0,
    days: [],
    thrustNote: null,
  });
  try {
    const tickers = await loadMembers();
    if (tickers.length < 400) {
      return empty(`The membership list returned ${tickers.length} symbols, which is too few to stand in for the S&P 500.`);
    }
    const series = await mapPool(tickers, POOL, fetchMember);
    const usable = series.filter((item) => item.closes.length > 2);
    if (usable.length < 200) {
      return empty(`Only ${usable.length} of ${tickers.length} members returned a price history.`);
    }
    const days = assemble(usable);
    if (days.length < 50) return empty("Member prices did not line up onto enough common sessions.");
    return {
      error: null,
      loaded: usable.length,
      requested: tickers.length,
      days,
      thrustNote: describeThrust(days),
    };
  } catch (error) {
    return empty(error instanceof Error ? error.message : "Breadth download failed.");
  }
}

type MemberSeries = { closes: number[]; dates: string[] };

async function loadMembers(): Promise<string[]> {
  const res = await fetch("https://en.wikipedia.org/wiki/List_of_S%26P_500_companies", {
    headers: { "User-Agent": UA, Accept: "text/html" },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Membership list HTTP ${res.status}`);
  const html = await res.text();
  const start = html.indexOf('id="constituents"');
  const end = html.indexOf("</table>", start);
  if (start < 0 || end < 0) throw new Error("The membership table was not on the page.");
  const chunk = html.slice(start, end);
  const found = new Set<string>();
  const pattern = /"wt":"(?:NasdaqSymbol|NyseSymbol)"[\s\S]{0,180}?"1":\{"wt":"([^"]+)"\}/g;
  for (const match of chunk.matchAll(pattern)) {
    const symbol = match[1]?.replaceAll(".", "-").trim();
    if (symbol) found.add(symbol);
  }
  return [...found];
}

async function fetchMember(ticker: string): Promise<MemberSeries> {
  try {
    const url = `${YAHOO}/v8/finance/chart/${encodeURIComponent(ticker)}?range=${mapping.memberRange}&interval=1d&includeAdjustedClose=true`;
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return { closes: [], dates: [] };
    const json = (await res.json()) as {
      chart?: {
        result?: Array<{
          timestamp?: number[];
          indicators?: {
            quote?: Array<{ close?: Array<number | null> }>;
            adjclose?: Array<{ adjclose?: Array<number | null> }>;
          };
        }>;
      };
    };
    const result = json.chart?.result?.[0];
    if (!result?.timestamp?.length) return { closes: [], dates: [] };
    const adjusted = result.indicators?.adjclose?.[0]?.adjclose;
    const raw = result.indicators?.quote?.[0]?.close ?? [];
    const bars = barsFromCloses(result.timestamp, adjusted?.length ? adjusted : raw, []);
    return { dates: bars.map((bar) => bar.date), closes: bars.map((bar) => bar.close) };
  } catch {
    return { closes: [], dates: [] };
  }
}

type Bucket = {
  adv: number;
  dec: number;
  unch: number;
  highs: number;
  lows: number;
  above50: number;
  eligible50: number;
  above200: number;
  eligible200: number;
};

function assemble(members: MemberSeries[]): BreadthDay[] {
  const buckets = new Map<string, Bucket>();
  const touch = (date: string): Bucket => {
    let bucket = buckets.get(date);
    if (!bucket) {
      bucket = { adv: 0, dec: 0, unch: 0, highs: 0, lows: 0, above50: 0, eligible50: 0, above200: 0, eligible200: 0 };
      buckets.set(date, bucket);
    }
    return bucket;
  };

  for (const member of members) {
    const { closes, dates } = member;
    const mean50 = rollingMean(closes, mapping.maShort);
    const mean200 = rollingMean(closes, mapping.maLong);
    const high = rollingExtreme(closes, mapping.yearSessions, "max");
    const low = rollingExtreme(closes, mapping.yearSessions, "min");
    for (let index = 0; index < closes.length; index += 1) {
      const date = dates[index];
      const close = closes[index];
      if (!date || close == null) continue;
      const bucket = touch(date);
      if (index > 0) {
        const previous = closes[index - 1];
        if (previous != null) {
          if (close > previous) bucket.adv += 1;
          else if (close < previous) bucket.dec += 1;
          else bucket.unch += 1;
        }
      }
      const yearHigh = high[index];
      const yearLow = low[index];
      if (yearHigh != null && close >= yearHigh) bucket.highs += 1;
      if (yearLow != null && close <= yearLow) bucket.lows += 1;
      const short = mean50[index];
      const long = mean200[index];
      if (short != null) {
        bucket.eligible50 += 1;
        if (close > short) bucket.above50 += 1;
      }
      if (long != null) {
        bucket.eligible200 += 1;
        if (close > long) bucket.above200 += 1;
      }
    }
  }

  const dates = [...buckets.keys()].sort();
  const floor = Math.min(200, Math.floor(members.length * 0.5));
  const days: BreadthDay[] = [];
  let line = 0;
  let ema: number | null = null;
  const alpha = 2 / (mapping.thrustSessions + 1);
  for (const date of dates) {
    const bucket = buckets.get(date);
    if (!bucket) continue;
    const reporting = bucket.adv + bucket.dec + bucket.unch;
    if (reporting < floor) continue;
    line += bucket.adv - bucket.dec;
    const decided = bucket.adv + bucket.dec;
    const advanceRatio = decided > 0 ? bucket.adv / decided : null;
    if (advanceRatio != null) {
      ema = ema == null ? advanceRatio : advanceRatio * alpha + ema * (1 - alpha);
    }
    days.push({
      date,
      adv: bucket.adv,
      dec: bucket.dec,
      unch: bucket.unch,
      highs: bucket.highs,
      lows: bucket.lows,
      above50: bucket.above50,
      eligible50: bucket.eligible50,
      above200: bucket.above200,
      eligible200: bucket.eligible200,
      ad: line,
      advanceRatio,
      thrustEma: ema,
    });
  }
  return days;
}

function describeThrust(days: BreadthDay[]): string | null {
  const last = days[days.length - 1]?.thrustEma;
  if (last == null) return null;
  const high = mapping.thrustHigh;
  const low = mapping.thrustLow;
  const span = mapping.thrustWindow;
  let crossed = -1;
  for (let index = days.length - 1; index > 0 && index >= days.length - (span + 5); index -= 1) {
    const current = days[index]?.thrustEma;
    const previous = days[index - 1]?.thrustEma;
    if (current != null && previous != null && current > high && previous <= high) {
      crossed = index;
      break;
    }
  }
  const level = last.toFixed(2);
  if (crossed >= 0) {
    const from = Math.max(0, crossed - span);
    const washed = days.slice(from, crossed).some((day) => day.thrustEma != null && day.thrustEma < low);
    return washed
      ? `The 10-day advance ratio is ${level}. It crossed above ${high} within ${span} sessions of having been below ${low}. That is the published Zweig thrust. It is a description, not a score.`
      : `The 10-day advance ratio is ${level}, above ${high}, but it did not rise from below ${low} inside ${span} sessions. The published Zweig thrust is not met.`;
  }
  if (last < low) {
    return `The 10-day advance ratio is ${level}, below ${low}. That is the washed-out side of the published Zweig band, not a thrust.`;
  }
  if (last > high) {
    return `The 10-day advance ratio is ${level}, above ${high}, without a fresh cross from below ${low}. The published Zweig thrust is not met.`;
  }
  return `The 10-day advance ratio is ${level}, between ${low} and ${high}. No Zweig thrust.`;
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

function rollingExtreme(values: number[], sessions: number, mode: "max" | "min"): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  const indexes: number[] = [];
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index] ?? 0;
    while (indexes.length > 0 && indexes[0]! <= index - sessions) indexes.shift();
    while (indexes.length > 0) {
      const last = values[indexes[indexes.length - 1]!] ?? 0;
      const worse = mode === "max" ? last <= value : last >= value;
      if (!worse) break;
      indexes.pop();
    }
    indexes.push(index);
    if (index >= sessions - 1) out[index] = values[indexes[0]!] ?? null;
  }
  return out;
}

async function mapPool<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await task(items[index] as T);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}
