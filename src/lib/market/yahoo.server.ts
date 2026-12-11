/**
 * Pulls Yahoo Finance chart and option-chain endpoints and turns them into
 * the desk snapshot.
 *
 * The requirements name the Python yfinance package as the primary source.
 * This page calls the same public Yahoo endpoints directly, because the app
 * is a web page and does not run Python. There is therefore no yfinance
 * version to pin. Empty responses are failures, never zeros.
 *
 * Readings are held in memory for a few minutes so a reload does not hit
 * Yahoo again. Nothing is written to disk or to a database (storage is
 * undecided). Retry counts and staleness thresholds are also undecided, so
 * a failed ticker is marked unavailable after one attempt. Use Refresh to
 * try again.
 */

import {
  catalog,
  categories,
  mapping,
  recordedFearGreed,
  referenceEpisodes,
  type CatalogItem,
} from "@/config/mapping";
import { loadBreadth, type BreadthPack } from "@/lib/market/breadth.server";
import { loadCnn, type CnnPack } from "@/lib/market/cnn.server";
import {
  alignedChart,
  barsByDate,
  drawdownChart,
  movingAverageChart,
  overlayViews,
  priceOnlyChart,
  volumeChart,
} from "@/lib/market/compare";
import {
  alignedReturns,
  barOnOrBefore,
  barsFromCloses,
  formatCompact,
  formatDay,
  formatNumber,
  formatPct,
  formatSignedPct,
  formatToronto,
  higherThanSentence,
  mean,
  peakOf,
  pearson,
  percentFromTrailingMean,
  priorVolumeAverage,
  sessionState,
  shiftIso,
  trailingMean,
  type Bar,
} from "@/lib/market/compute";
import { buildGauge, type ScoreSeries } from "@/lib/market/score";
import { loadSocial, type SocialPack } from "@/lib/market/social.server";
import { loadPoints, savePoints, savePull, type StoredPoint } from "@/lib/market/store.server";
import type { EpisodeView, Quote, Reading, Snapshot } from "@/lib/market/types";

const YAHOO = "https://query1.finance.yahoo.com";
const UA = "Mozilla/5.0 (compatible; MarketBottom/1.0; +https://finance.yahoo.com)";
const CACHE_MS = mapping.refreshMinutes * 60 * 1000;

type ChartPack = {
  ticker: string;
  bars: Bar[];
  quoted: number | null;
  currency: string | null;
  asOfMs: number | null;
  session: "live" | "settled";
  error: string | null;
};

type Cache = { at: number; snapshot: Snapshot };
let cache: Cache | null = null;
let inflight: Promise<Snapshot> | null = null;

export function loadSnapshot(fresh: boolean): Promise<Snapshot> {
  ensureRefresh();
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return Promise.resolve(stampFreshness(cache.snapshot, cache.at));
  if (inflight) return inflight;
  inflight = buildSnapshot()
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

function ensureRefresh() {
  const holder = globalThis as typeof globalThis & { __marketRefresh?: ReturnType<typeof setInterval> };
  if (holder.__marketRefresh) return;
  holder.__marketRefresh = setInterval(() => {
    void loadSnapshot(true).catch(() => undefined);
  }, CACHE_MS);
  holder.__marketRefresh.unref?.();
}

function stampFreshness(snapshot: Snapshot, at: number): Snapshot {
  const fresh = Date.now() - at <= CACHE_MS;
  return {
    ...snapshot,
    meta: {
      ...snapshot.meta,
      freshnessLabel: fresh
        ? "Fresh. This pull is inside the 5-minute window."
        : "Stale. The last pull is older than 5 minutes.",
    },
  };
}

async function buildSnapshot(): Promise<Snapshot> {
  const warnings: string[] = [];
  const wanted = [
    ...mapping.header.map((item) => ({ ticker: item.ticker, adjust: item.adjust })),
    { ticker: mapping.series.vix.ticker, adjust: false },
    { ticker: mapping.series.vix3m.ticker, adjust: false },
    { ticker: mapping.series.tnx.ticker, adjust: false },
  ];
  const [charts, cnn, social] = await Promise.all([
    Promise.all(wanted.map((item) => fetchChart(item.ticker, item.adjust))),
    loadCnn(),
    loadSocial(),
  ]);
  let [options, fundamentals] = await Promise.all([
    fetchPutCall(mapping.optionsUnderlying),
    fetchFundamentals(),
  ]);
  if (options.error?.includes("429")) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    options = await fetchPutCall(mapping.optionsUnderlying);
  }
  const breadth = await loadBreadth();
  const byTicker = new Map(charts.map((chart) => [chart.ticker, chart]));
  for (const chart of charts) {
    if (chart.error) warnings.push(`${chart.ticker}: ${chart.error}`);
  }
  if (options.error) warnings.push(`Option chain: ${options.error}`);
  if (breadth.error) warnings.push(`Breadth: ${breadth.error}`);
  if (fundamentals.error) warnings.push(`Fundamentals: ${fundamentals.error}`);
  if (cnn.error) warnings.push(`CNN: ${cnn.error}`);
  if (social.error) warnings.push(`Social: ${social.error}`);

  const quotes = mapping.header.map((item) => toQuote(item, byTicker.get(item.ticker)));
  const session = byTicker.get("^GSPC")?.session ?? "settled";
  const extra: Extra = { breadth, fundamentals, cnn, social };

  const readings = catalog.map((item) => buildReading(item, byTicker, options, session, extra));
  const correlation = buildCorrelation(byTicker.get("^GSPTSE"), byTicker.get("^GSPC"));
  const episodes = referenceEpisodes.map((episode) =>
    buildEpisode(episode, byTicker.get("^GSPC"), byTicker.get("^VIX")),
  );

  const scored = await scoreReadings(readings, byTicker, extra, warnings);
  const counts = {
    direct: readings.filter((reading) => reading.status === "ok").length,
    estimated: readings.filter((reading) => reading.status === "estimated").length,
    unavailable: readings.filter((reading) => reading.status === "unavailable").length,
    notConfigured: readings.filter((reading) => reading.status === "not_configured").length,
    included: Object.keys(scored.gauge.todayById).length,
  };

  const snapshot: Snapshot = stampFreshness(
    {
      meta: {
        pulledAtLabel: formatToronto(Date.now()),
        session,
        sessionLabel:
          session === "live"
            ? "US and Canadian cash sessions look open. Today's volume is incomplete, and index levels include the live print."
            : "Latest daily bars are treated as finished.",
        historyLabel:
          "Each scored indicator uses its whole downloaded history. Index charts go back up to 20 years. Member breadth is five years. CNN's feed starts in 2022.",
        storageLabel:
          "Readings are written to the database and kept. A later pull updates the same day instead of adding a duplicate.",
        sourceLabel: "Yahoo Finance for prices, CNN for Fear & Greed, Stocktwits for the tagged SPY posts.",
        yfinanceLabel:
          "The Python yfinance package is not running, so there is no package version to pin. Prices come from the public Yahoo chart endpoints that library reads.",
        freshnessLabel: "",
        warnings,
        counts,
      },
      quotes,
      correlation,
      readings,
      episodes,
      gauge: {
        score: scored.gauge.score,
        z: scored.gauge.z,
        band: scored.gauge.band,
        mean: scored.gauge.mean,
        sd: scored.gauge.sd,
        sample: scored.gauge.sample,
        asOf: scored.gauge.asOf,
        categories: scored.gauge.categories,
        excluded: scored.gauge.excluded,
        note: scored.gauge.note,
      },
    },
    Date.now(),
  );

  const spx = snapshot.quotes.find((quote) => quote.id === "spx");
  const vix = snapshot.readings.find((reading) => reading.id === "vix");
  if (spx?.status === "ok" && vix?.status === "ok") cache = { at: Date.now(), snapshot };
  void savePull(spx?.status === "ok", warnings.slice(0, 8).join(" ") || "ok").catch(() => undefined);
  return snapshot;
}

function toQuote(
  item: (typeof mapping.header)[number],
  pack: ChartPack | undefined,
): Quote {
  if (!pack || pack.error || pack.bars.length < 2 || pack.quoted == null) {
    return {
      id: item.id,
      name: item.name,
      ticker: item.ticker,
      price: null,
      change: null,
      up: null,
      currency: pack?.currency ?? null,
      status: "unavailable",
      reason: pack?.error ?? "No bars returned.",
      reference: item.reference,
    };
  }
  const prev = pack.bars[pack.bars.length - 2]?.close;
  const change = prev ? pack.quoted / prev - 1 : null;
  return {
    id: item.id,
    name: item.name,
    ticker: item.ticker,
    price: formatNumber(pack.quoted, pack.quoted >= 100 ? 2 : 2),
    change: change == null ? null : formatSignedPct(change, 2),
    up: change == null ? null : change >= 0,
    currency: pack.currency,
    status: "ok",
    reason: null,
    reference: item.reference,
  };
}

function buildCorrelation(tsx: ChartPack | undefined, spx: ChartPack | undefined) {
  const note =
    "How similarly the TSX and the S&P move on the same day. 1 would be lockstep, 0 would be unrelated. The whole overlap is used. FTSE, Nikkei, and DAX are not part of this.";
  if (!tsx || !spx || tsx.error || spx.error) {
    return {
      value: null,
      detail: null,
      note: `${note} The series did not both load.`,
    };
  }
  const aligned = alignedReturns(tsx.bars, spx.bars);
  if (!aligned) {
    return { value: null, detail: null, note: `${note} Not enough overlapping sessions.` };
  }
  const value = pearson(aligned.xs, aligned.ys);
  if (value == null) {
    return { value: null, detail: null, note: `${note} The correlation was undefined.` };
  }
  return {
    value: formatNumber(value, 2),
    detail: `${aligned.xs.length.toLocaleString("en-CA")} overlapping sessions · ${formatDay(aligned.start)} – ${formatDay(aligned.end)}`,
    note,
  };
}

type OptionsPack = {
  error: string | null;
  expiry: string | null;
  putVolume: number | null;
  callVolume: number | null;
  putOi: number | null;
  callOi: number | null;
  puts: number;
  calls: number;
};

function buildReading(
  item: CatalogItem,
  byTicker: Map<string, ChartPack>,
  options: OptionsPack,
  session: "live" | "settled",
  extra: Extra,
): Reading {
  const base: Reading = {
    id: item.id,
    categoryId: item.categoryId,
    scope: item.scope,
    name: item.name,
    tier: item.tier,
    status: item.sourceConfigured ? "unavailable" : "not_configured",
    headline: null,
    subhead: null,
    asOfLabel: null,
    sourceLabel: item.sourceConfigured ? "Yahoo Finance" : "Source not configured",
    estimateReason: null,
    unavailableReason: item.sourceConfigured ? "No calculation." : null,
    explanation: item.explanation,
    context: null,
    chart: null,
    scoreLabel: null,
    rows: [],
    recordedTable: null,
    recordedCaption: null,
  };

  if (item.id.startsWith("breadth-")) return breadthReading(base, byTicker.get("^GSPC"), extra.breadth);
  if (item.id === "fed-model") return withYield(base, byTicker.get("^TNX"), byTicker.get("^GSPC"), extra.fundamentals);
  if (item.id === "hy") return creditReading(base, byTicker.get("^GSPC"), extra.fundamentals);
  if (item.id === "fear-greed") return fearReading(base, byTicker.get("^GSPC"), extra.cnn);
  if (item.id === "social") return socialReading(base, byTicker.get("^GSPC"), extra.social);
  if (item.id === "cape" || item.id === "aaii") {
    return {
      ...base,
      status: "unavailable",
      chart: priceOnlyChart(byTicker.get("^GSPC")?.bars, "S&P 500"),
      unavailableReason:
        item.id === "cape"
          ? "Yahoo does not publish ten years of inflation-adjusted earnings, so CAPE is not calculated."
          : "Yahoo does not publish the AAII survey, so it cannot be calculated from prices.",
    };
  }

  if (!item.sourceConfigured) {
    return {
      ...base,
      chart: priceOnlyChart(byTicker.get("^GSPC")?.bars, "S&P 500"),
    };
  }

  if (item.id === "vix") return vixReading(base, byTicker.get("^VIX"), byTicker.get("^GSPC"));
  if (item.id === "vix-term") return termReading(base, byTicker.get("^VIX"), byTicker.get("^VIX3M"), byTicker.get("^GSPC"));
  if (item.id === "put-call") {
    return {
      ...putCallReading(base, options),
      chart: priceOnlyChart(
        byTicker.get("^GSPC")?.bars,
        "S&P 500",
        "The S&P 500 is drawn. Put/call is a same-day snapshot with no stored history, so it cannot be checked against past price yet.",
      ),
    };
  }
  if (item.id === "trend-us") {
    return trendReading(base, [
      { label: "S&P 500", pack: byTicker.get("^GSPC"), adjusted: false },
      { label: "Nasdaq-100 (QQQ)", pack: byTicker.get("QQQ"), adjusted: true },
    ]);
  }
  if (item.id === "trend-ca") {
    return trendReading(base, [{ label: "TSX", pack: byTicker.get("^GSPTSE"), adjusted: false }]);
  }
  if (item.id === "drawdown-us") {
    return drawdownReading(base, [
      { label: "S&P 500", pack: byTicker.get("^GSPC") },
      { label: "Nasdaq-100 (QQQ)", pack: byTicker.get("QQQ") },
    ]);
  }
  if (item.id === "drawdown-ca") {
    return drawdownReading(base, [{ label: "TSX", pack: byTicker.get("^GSPTSE") }]);
  }
  if (item.id === "volume-us") {
    return volumeReading(base, byTicker.get("^GSPC"), "S&P 500", session);
  }
  if (item.id === "volume-ca") {
    return volumeReading(base, byTicker.get("^GSPTSE"), "TSX", session);
  }
  return base;
}

function withYield(
  base: Reading,
  tnx: ChartPack | undefined,
  spx: ChartPack | undefined,
  fundamentals: Fundamentals,
): Reading {
  const price = spx && !spx.error ? spx.bars : undefined;
  const bond = tnx && !tnx.error ? tnx.quoted : null;
  const earnings = fundamentals.earningsYieldPct;
  const gap = earnings != null && bond != null ? earnings - bond : null;
  return {
    ...base,
    status: gap != null ? "estimated" : "unavailable",
    headline: gap != null ? `${formatNumber(gap, 2)} pp` : null,
    subhead: gap != null ? "Trailing earnings yield minus the 10-year yield" : null,
    asOfLabel: tnx?.asOfMs ? formatToronto(tnx.asOfMs) : null,
    sourceLabel: "Bond yield: Yahoo ^TNX. Earnings yield: 1 / SPY trailing P/E.",
    estimateReason:
      gap != null
        ? "Estimated. SPY's trailing P/E stands in for the index, and it is trailing earnings, not a forward estimate. There is no earnings history, so this snapshot is not ranked."
        : null,
    unavailableReason: gap == null ? (fundamentals.error ?? tnx?.error ?? "The earnings yield or the bond yield did not load.") : null,
    rows: [
      { label: "SPY trailing P/E", value: fundamentals.pe != null ? formatNumber(fundamentals.pe, 2) : "Unavailable" },
      { label: "Earnings yield", value: earnings != null ? `${formatNumber(earnings, 2)}%` : "Unavailable" },
      { label: "10-year yield", value: bond != null ? `${formatNumber(bond, 2)}%` : "Unavailable" },
      { label: "Gap", value: gap != null ? `${formatNumber(gap, 2)} pp` : "Not calculated" },
    ],
    context: "A wider gap means trailing earnings yield sits further above the bond yield. One snapshot cannot be ranked on the whole history.",
    chart: alignedChart(
      price,
      "S&P 500",
      { name: "10-year yield", byDate: tnx && !tnx.error ? barsByDate(tnx.bars) : new Map(), suffix: "%", guide: null },
      "The line is the 10-year yield, not the gap. Earnings yield is a single P/E, so the gap itself has no history to draw.",
    ),
  };
}

function fearReading(base: Reading, spx: ChartPack | undefined, cnn: CnnPack): Reading {
  const price = spx && !spx.error ? spx.bars : undefined;
  if (cnn.error || cnn.score == null) {
    return {
      ...base,
      unavailableReason: cnn.error ?? "CNN did not load.",
      recordedCaption: recordedFearGreed.sourceNote,
      recordedTable: [
        { name: "Recorded level", value: `${recordedFearGreed.level} · ${recordedFearGreed.bandLabel}` },
        ...recordedFearGreed.components,
      ],
      context: `The live feed failed. The note dated ${recordedFearGreed.asOf} is not a substitute.`,
      chart: priceOnlyChart(price, "S&P 500"),
    };
  }
  const byDate = new Map(cnn.points.map((point) => [point.d, point.v]));
  return {
    ...base,
    status: "ok",
    headline: formatNumber(cnn.score, 1),
    subhead: cnn.rating ? `CNN label: ${cnn.rating}` : "CNN Fear & Greed",
    asOfLabel: cnn.asOf,
    sourceLabel: "CNN Fear & Greed feed",
    unavailableReason: null,
    context: `History from ${cnn.points[0]?.d ?? "2022"} has ${cnn.points.length.toLocaleString("en-CA")} points. The feed rejects an earlier start. A lower number is the washed-out end. The ${recordedFearGreed.asOf} note was ${recordedFearGreed.level}.`,
    chart: overlayViews(
      price,
      "S&P 500",
      [{ id: "cnn", label: "CNN", seriesName: "CNN Fear & Greed", byDate, suffix: "", guide: null }],
      "S&P 500 and the CNN gauge. The CNN line starts in 2022 because that is as far as this feed will go. Rules mark US lows that fall inside the line.",
    ),
  };
}

function socialReading(base: Reading, spx: ChartPack | undefined, social: SocialPack): Reading {
  const ratio = social.ratio;
  return {
    ...base,
    status: social.error ? "unavailable" : "estimated",
    headline: ratio != null ? formatPct(ratio, 0) : null,
    subhead: ratio != null ? "Share of tagged posts that say Bullish" : "Not enough tagged posts",
    sourceLabel: "Stocktwits SPY stream, after the noise filters",
    estimateReason: social.error ? null : "Estimated. One public page, author tags only, after the filters. Not the whole conversation.",
    unavailableReason: social.error,
    context: social.note || social.error,
    rows: [
      { label: "Fetched", value: String(social.fetched) },
      { label: "Kept after filters", value: String(social.kept) },
      { label: "Bullish tags", value: String(social.bullish) },
      { label: "Bearish tags", value: String(social.bearish) },
    ],
    chart: priceOnlyChart(
      spx && !spx.error ? spx.bars : undefined,
      "S&P 500",
      "Only price is drawn. The social ratio is a single filtered page, so it has no line until saved sessions accumulate.",
    ),
  };
}

function creditReading(base: Reading, spx: ChartPack | undefined, fundamentals: Fundamentals): Reading {
  const gap =
    fundamentals.hyYieldPct != null && fundamentals.igYieldPct != null
      ? fundamentals.hyYieldPct - fundamentals.igYieldPct
      : null;
  return {
    ...base,
    status: gap != null ? "estimated" : "unavailable",
    headline: gap != null ? `${formatNumber(gap, 2)} pp` : null,
    subhead: "HYG yield minus LQD yield",
    sourceLabel: "Yahoo trailing yields of HYG and LQD",
    estimateReason:
      gap != null
        ? "Estimated. This is the gap between two ETF yields, not the ICE high-yield option-adjusted spread. It is one snapshot, so it is not ranked."
        : null,
    unavailableReason: gap == null ? (fundamentals.error ?? "The ETF yields did not load.") : null,
    rows: [
      { label: "HYG yield", value: fundamentals.hyYieldPct != null ? `${formatNumber(fundamentals.hyYieldPct, 2)}%` : "Unavailable" },
      { label: "LQD yield", value: fundamentals.igYieldPct != null ? `${formatNumber(fundamentals.igYieldPct, 2)}%` : "Unavailable" },
      { label: "Gap", value: gap != null ? `${formatNumber(gap, 2)} pp` : "Not calculated" },
    ],
    chart: priceOnlyChart(
      spx && !spx.error ? spx.bars : undefined,
      "S&P 500",
      "Only the S&P 500 is drawn. Yahoo gives the current ETF yields, not a daily spread, so the gap has no line.",
    ),
  };
}

function breadthReading(base: Reading, spx: ChartPack | undefined, breadth: BreadthPack): Reading {
  const price = spx && !spx.error ? spx.bars : undefined;
  if (breadth.error || breadth.days.length === 0) {
    return {
      ...base,
      unavailableReason: breadth.error ?? "Breadth did not load.",
      chart: priceOnlyChart(price, "S&P 500"),
    };
  }
  const last = breadth.days[breadth.days.length - 1]!;
  const partial = breadth.loaded < breadth.requested * 0.8;
  const source = `Yahoo adjusted closes for ${breadth.loaded} of ${breadth.requested} S&P 500 members. Membership is the public index list. History is ${mapping.memberRange}.`;
  const note = `${source} Rules mark US lows that fall in this window.`;
  if (base.id === "breadth-ad") {
    const net = last.adv - last.dec;
    return {
      ...base,
      status: partial ? "estimated" : "ok",
      headline: `${net > 0 ? "+" : ""}${net}`,
      subhead: `${last.adv} up · ${last.dec} down`,
      sourceLabel: source,
      estimateReason: partial ? "Estimated. Fewer than 80% of the membership list returned a history." : null,
      unavailableReason: null,
      context: "The line starts at zero at the beginning of the member history. Compare its slope with the S&P, not the level.",
      chart: overlayViews(price, "S&P 500", [
        { id: "ad", label: "A/D", seriesName: "Advance–decline line", byDate: new Map(breadth.days.map((day) => [day.date, day.ad])), suffix: "", guide: null },
      ], note),
    };
  }
  if (base.id === "breadth-hl") {
    return {
      ...base,
      status: partial ? "estimated" : "ok",
      headline: `${last.highs} / ${last.lows}`,
      subhead: "New 52-week highs / new 52-week lows",
      sourceLabel: source,
      estimateReason: partial ? "Estimated. Fewer than 80% of the membership list returned a history." : null,
      unavailableReason: null,
      chart: overlayViews(price, "S&P 500", [
        {
          id: "hl",
          label: "Highs − lows",
          seriesName: "New highs minus new lows",
          byDate: new Map(breadth.days.map((day) => [day.date, day.highs - day.lows])),
          suffix: "",
          guide: 0,
        },
      ], note),
    };
  }
  if (base.id === "breadth-thrust") {
    return {
      ...base,
      status: partial ? "estimated" : "ok",
      headline: last.thrustEma != null ? formatNumber(last.thrustEma, 2) : null,
      subhead: "10-day advance ratio",
      sourceLabel: source,
      estimateReason: partial ? "Estimated. Fewer than 80% of the membership list returned a history." : null,
      unavailableReason: null,
      context: breadth.thrustNote,
      chart: overlayViews(price, "S&P 500", [
        {
          id: "thrust",
          label: "Thrust",
          seriesName: "10-day advance ratio",
          byDate: new Map(breadth.days.flatMap((day) => (day.thrustEma == null ? [] : [[day.date, day.thrustEma] as const]))),
          suffix: "",
          guide: mapping.thrustHigh,
        },
      ], `${note} The guide is ${mapping.thrustHigh}, the published Zweig upper line.`),
    };
  }
  const pct200 = last.eligible200 > 0 ? last.above200 / last.eligible200 : null;
  const pct50 = last.eligible50 > 0 ? last.above50 / last.eligible50 : null;
  return {
    ...base,
    status: partial ? "estimated" : "ok",
    headline: pct200 != null ? formatPct(pct200, 0) : null,
    subhead: "Above their own 200-day average",
    sourceLabel: source,
    estimateReason: partial ? "Estimated. Fewer than 80% of the membership list returned a history." : null,
    unavailableReason: null,
    rows: [
      { label: "Above 50-day", value: pct50 != null ? `${formatPct(pct50, 0)} · ${last.above50} of ${last.eligible50}` : "—" },
      { label: "Above 200-day", value: pct200 != null ? `${formatPct(pct200, 0)} · ${last.above200} of ${last.eligible200}` : "—" },
    ],
    chart: overlayViews(
      price,
      "S&P 500",
      [
        {
          id: "p50",
          label: "Above 50-day",
          seriesName: "Share above the 50-day",
          byDate: new Map(breadth.days.flatMap((day) => (day.eligible50 === 0 ? [] : [[day.date, (day.above50 / day.eligible50) * 100] as const]))),
          suffix: "%",
          guide: null,
        },
        {
          id: "p200",
          label: "Above 200-day",
          seriesName: "Share above the 200-day",
          byDate: new Map(breadth.days.flatMap((day) => (day.eligible200 === 0 ? [] : [[day.date, (day.above200 / day.eligible200) * 100] as const]))),
          suffix: "%",
          guide: null,
        },
      ],
      note,
    ),
  };
}

function vixReading(base: Reading, pack: ChartPack | undefined, spx: ChartPack | undefined): Reading {
  if (!pack || pack.error || pack.quoted == null || pack.bars.length === 0) {
    return { ...base, unavailableReason: pack?.error ?? "VIX did not load." };
  }
  const closes = pack.bars.map((bar) => bar.close);
  const context = higherThanSentence(
    closes,
    pack.quoted,
    "daily VIX closes",
    pack.bars[0].date,
    pack.bars[pack.bars.length - 1].date,
  );
  return {
    ...base,
    status: "ok",
    headline: formatNumber(pack.quoted, 2),
    subhead: "Cboe volatility index",
    asOfLabel: pack.asOfMs ? formatToronto(pack.asOfMs) : null,
    sourceLabel: "Yahoo Finance · ^VIX",
    unavailableReason: null,
    context,
    chart: alignedChart(
      spx && !spx.error ? spx.bars : undefined,
      "S&P 500",
      { name: "VIX", byDate: barsByDate(pack.bars), suffix: "", guide: null },
      "S&P 500 and the VIX on one chart. Fear that mattered showed up as a VIX spike while price was falling. Rules mark the 2009, 2020, and 2022 lows. This is not a score.",
    ),
    rows: rangeRows(closes, pack.bars),
  };
}

function termReading(
  base: Reading,
  vix: ChartPack | undefined,
  vix3m: ChartPack | undefined,
  spx: ChartPack | undefined,
): Reading {
  if (!vix || !vix3m || vix.error || vix3m.error || vix.quoted == null || vix3m.quoted == null) {
    return {
      ...base,
      unavailableReason: vix?.error ?? vix3m?.error ?? "VIX or VIX3M did not load.",
    };
  }
  const ratio = vix.quoted / vix3m.quoted;
  const vixByDate = barsByDate(vix.bars);
  const ratios: number[] = [];
  const ratioByDate = new Map<string, number>();
  for (const bar of vix3m.bars) {
    const spot = vixByDate.get(bar.date);
    if (spot == null || bar.close === 0) continue;
    const value = spot / bar.close;
    ratios.push(value);
    ratioByDate.set(bar.date, value);
  }
  const inverted = ratio > 1;
  const firstDate = vix3m.bars[0]?.date ?? "";
  const lastDate = vix3m.bars[vix3m.bars.length - 1]?.date ?? "";
  return {
    ...base,
    status: "ok",
    headline: formatNumber(ratio, 2),
    subhead: inverted
      ? "VIX is above VIX3M. Near-term volatility is priced higher."
      : "VIX is below VIX3M. Near-term volatility is priced lower.",
    asOfLabel: vix.asOfMs ? formatToronto(vix.asOfMs) : null,
    sourceLabel: "Yahoo Finance · ^VIX / ^VIX3M",
    unavailableReason: null,
    context:
      ratios.length > 0
        ? higherThanSentence(ratios, ratio, "daily VIX/VIX3M ratios", firstDate, lastDate)
        : null,
    chart: alignedChart(
      spx && !spx.error ? spx.bars : undefined,
      "S&P 500",
      { name: "VIX / VIX3M", byDate: ratioByDate, suffix: "", guide: 1 },
      "S&P 500 and the VIX / VIX3M ratio. The guide line at 1 is where the short end is as rich as the 3-month. Above that line is the stressed shape. Rules mark the US lows. This is not a score.",
    ),
    rows: [
      { label: "VIX", value: formatNumber(vix.quoted, 2) },
      { label: "VIX3M", value: formatNumber(vix3m.quoted, 2) },
      { label: "Ratio", value: formatNumber(ratio, 2) },
    ],
  };
}

function putCallReading(base: Reading, options: OptionsPack): Reading {
  if (options.error || options.putOi == null || options.callOi == null || options.callOi === 0) {
    return { ...base, unavailableReason: options.error ?? "The option chain did not include open interest." };
  }
  const volumeOk =
    options.putVolume != null && options.callVolume != null && options.callVolume > 0 && options.putVolume > 0;
  const oiRatio = options.putOi / options.callOi;
  const volRatio = volumeOk && options.putVolume != null && options.callVolume != null
    ? options.putVolume / options.callVolume
    : null;
  return {
    ...base,
    status: "estimated",
    headline: formatNumber(volRatio ?? oiRatio, 2),
    subhead: volRatio != null ? "Put volume per call, nearest SPY expiry" : "Put open interest per call. Volume was not usable.",
    asOfLabel: formatToronto(Date.now()),
    sourceLabel: `Yahoo Finance option chain · ${mapping.optionsUnderlying}`,
    estimateReason:
      "Estimated. Nearest listed SPY expiry only, not the CBOE total put/call ratio. No chain history is stored, so this snapshot has no past.",
    unavailableReason: null,
    context: "There is no history to rank this against. Daily snapshots are not stored.",
    rows: [
      { label: "Expiry", value: options.expiry ? formatDay(options.expiry) : "—" },
      { label: "Put volume", value: options.putVolume != null ? formatCompact(options.putVolume) : "—" },
      { label: "Call volume", value: options.callVolume != null ? formatCompact(options.callVolume) : "—" },
      { label: "Volume ratio", value: volRatio != null ? formatNumber(volRatio, 2) : "—" },
      { label: "Put open interest", value: formatCompact(options.putOi) },
      { label: "Call open interest", value: formatCompact(options.callOi) },
      { label: "Open-interest ratio", value: formatNumber(oiRatio, 2) },
      { label: "Contracts", value: `${options.puts} puts · ${options.calls} calls` },
    ],
  };
}

function trendReading(
  base: Reading,
  subjects: { label: string; pack: ChartPack | undefined; adjusted: boolean }[],
): Reading {
  const blocks = subjects.map((subject) => describeTrend(subject.label, subject.pack, subject.adjusted));
  const primary = blocks[0];
  if (!primary || primary.kind === "bad") {
    return { ...base, unavailableReason: primary?.reason ?? "Price history did not load." };
  }
  const rows = blocks.flatMap((block) => (block.kind === "ok" ? block.rows : [{ label: block.label, value: block.reason }]));
  return {
    ...base,
    status: "ok",
    headline: primary.vsLong,
    subhead: `${primary.label} versus its 200-day average`,
    asOfLabel: primary.asOfLabel,
    sourceLabel: "Yahoo Finance daily closes, computed here",
    unavailableReason: null,
    context: primary.alignment,
    chart: movingAverageChart(
      subjects
        .filter((subject) => subject.pack && !subject.pack.error && subject.pack.bars.length > 0)
        .map((subject) => ({
          id: subject.label,
          label: subject.label,
          bars: subject.pack?.bars ?? [],
        })),
    ),
    rows,
  };
}

function describeTrend(label: string, pack: ChartPack | undefined, adjusted: boolean) {
  if (!pack || pack.error || pack.quoted == null) {
    return { kind: "bad" as const, label, reason: pack?.error ?? "Did not load." };
  }
  const closes = pack.bars.map((bar) => bar.close);
  const short = trailingMean(closes, mapping.maShort);
  const long = trailingMean(closes, mapping.maLong);
  if (short == null || long == null) {
    return { kind: "bad" as const, label, reason: "Not enough sessions for a 200-day average." };
  }
  const last = closes[closes.length - 1] ?? pack.quoted;
  const vsShort = last / short - 1;
  const vsLong = last / long - 1;
  const alignment = alignmentSentence(last, short, long);
  const rows = [
    { label: `${label} · quoted`, value: formatNumber(pack.quoted, 2) },
    { label: `${label} · vs 50-day`, value: formatSignedPct(vsShort) },
    { label: `${label} · vs 200-day`, value: formatSignedPct(vsLong) },
  ];
  if (!adjusted) {
    rows.push(
      { label: `${label} · 50-day`, value: formatNumber(short, 2) },
      { label: `${label} · 200-day`, value: formatNumber(long, 2) },
    );
  } else {
    rows.push({
      label: `${label} · note`,
      value: "Percents use split-adjusted closes. The quoted last is the live price.",
    });
  }
  return {
    kind: "ok" as const,
    label,
    vsLong: formatSignedPct(vsLong),
    asOfLabel: pack.asOfMs ? formatToronto(pack.asOfMs) : null,
    alignment,
    rows,
  };
}

function alignmentSentence(last: number, short: number, long: number): string {
  const price = last >= short && last >= long ? "Price is above both averages" : last < short && last < long ? "Price is below both averages" : "Price is mixed against the two averages";
  const stack = short >= long ? "the 50-day is above the 200-day" : "the 50-day is below the 200-day";
  return `${price}, and ${stack}.`;
}

function drawdownReading(
  base: Reading,
  subjects: { label: string; pack: ChartPack | undefined }[],
): Reading {
  const blocks = subjects.map((subject) => describeDrawdown(subject.label, subject.pack));
  const primary = blocks[0];
  if (!primary || primary.kind === "bad") {
    return { ...base, unavailableReason: primary?.reason ?? "Price history did not load." };
  }
  return {
    ...base,
    status: "ok",
    headline: primary.fromPeak,
    subhead: `${primary.label} from the high in this pull (${primary.peakDate})`,
    asOfLabel: primary.asOfLabel,
    sourceLabel: "Yahoo Finance daily closes, computed here",
    unavailableReason: null,
    context: "The high is the highest daily close inside the downloaded history, not a formally defined cycle peak.",
    chart: drawdownChart(
      subjects
        .filter((subject) => subject.pack && !subject.pack.error && subject.pack.bars.length > 0)
        .map((subject) => ({
          id: subject.label,
          label: subject.label,
          bars: subject.pack?.bars ?? [],
        })),
    ),
    rows: blocks.flatMap((block) => (block.kind === "ok" ? block.rows : [{ label: block.label, value: block.reason }])),
  };
}

function describeDrawdown(label: string, pack: ChartPack | undefined) {
  if (!pack || pack.error || pack.bars.length === 0 || pack.quoted == null) {
    return { kind: "bad" as const, label, reason: pack?.error ?? "Did not load." };
  }
  const peak = peakOf(pack.bars);
  const year = peakOf(pack.bars.slice(-mapping.yearSessions));
  const long = trailingMean(pack.bars.map((bar) => bar.close), mapping.maLong);
  const last = pack.bars[pack.bars.length - 1]?.close ?? pack.quoted;
  if (!peak || !year || long == null) {
    return { kind: "bad" as const, label, reason: "Not enough history." };
  }
  return {
    kind: "ok" as const,
    label,
    fromPeak: formatSignedPct(last / peak.close - 1),
    peakDate: formatDay(peak.date),
    asOfLabel: pack.asOfMs ? formatToronto(pack.asOfMs) : null,
    rows: [
      { label: `${label} · from pull high`, value: `${formatSignedPct(last / peak.close - 1)} · ${formatDay(peak.date)}` },
      { label: `${label} · from 52-week high`, value: `${formatSignedPct(last / year.close - 1)} · ${formatDay(year.date)}` },
      { label: `${label} · vs 200-day`, value: formatSignedPct(last / long - 1) },
    ],
  };
}

function volumeReading(
  base: Reading,
  pack: ChartPack | undefined,
  label: string,
  session: "live" | "settled",
): Reading {
  if (!pack || pack.error || pack.bars.length === 0) {
    return {
      ...base,
      unavailableReason: pack?.error ?? "Volume did not load.",
      chart: priceOnlyChart(pack?.bars, label),
    };
  }
  const last = pack.bars[pack.bars.length - 1];
  const prev = pack.bars[pack.bars.length - 2];
  const average = priorVolumeAverage(pack.bars, mapping.volumeAverageDays);
  if (last?.volume == null || average == null || !prev) {
    return {
      ...base,
      unavailableReason: "Volume was missing on too many sessions to form an average.",
      chart: priceOnlyChart(pack.bars, label),
    };
  }
  const ratio = last.volume / average;
  const day = last.close / prev.close - 1;
  const partial = session === "live";
  return {
    ...base,
    status: "ok",
    headline: `${formatNumber(ratio, 2)}×`,
    subhead: partial
      ? `${label} volume versus the prior 50 sessions. The session is still open, so this is incomplete.`
      : `${label} volume versus the prior 50 sessions.`,
    asOfLabel: pack.asOfMs ? formatToronto(pack.asOfMs) : null,
    sourceLabel: `Yahoo Finance · ${pack.ticker} volume, computed here`,
    unavailableReason: null,
    context: partial
      ? `Today's price change is ${formatSignedPct(day, 2)}. No capitulation cutoff is applied. Volume is still printing, so it is not ranked against finished days.`
      : `The day's price change is ${formatSignedPct(day, 2)}. No capitulation cutoff is applied. ${volumeRank(pack.bars, ratio)}`,
    chart: volumeChart(label, label, pack.bars),
    rows: [
      { label: "Latest volume", value: formatCompact(last.volume) },
      { label: "Prior 50-session average", value: formatCompact(average) },
      { label: "Ratio", value: `${formatNumber(ratio, 2)}×` },
      { label: "Price change", value: formatSignedPct(day, 2) },
    ],
  };
}

function volumeRank(bars: Bar[], today: number): string {
  const ratios: number[] = [];
  const need = mapping.volumeAverageDays;
  for (let i = need; i < bars.length; i++) {
    const volume = bars[i]?.volume;
    if (volume == null) continue;
    const sample: number[] = [];
    for (let j = i - 1; j >= 0 && sample.length < need; j--) {
      const prior = bars[j]?.volume;
      if (prior != null) sample.push(prior);
    }
    if (sample.length < need) continue;
    const avg = mean(sample);
    if (avg == null || avg === 0) continue;
    ratios.push(volume / avg);
  }
  if (ratios.length === 0 || bars.length === 0) return "";
  const sentence = higherThanSentence(ratios, today, "finished-session volume ratios", bars[0].date, bars[bars.length - 1].date);
  return sentence ?? "";
}

function rangeRows(closes: number[], bars: Bar[]) {
  let low = closes[0];
  let high = closes[0];
  let lowDate = bars[0]?.date ?? "";
  let highDate = bars[0]?.date ?? "";
  closes.forEach((value, index) => {
    if (value < low) {
      low = value;
      lowDate = bars[index]?.date ?? lowDate;
    }
    if (value > high) {
      high = value;
      highDate = bars[index]?.date ?? highDate;
    }
  });
  return [
    { label: "Low in this pull", value: `${formatNumber(low, 2)} · ${lowDate ? formatDay(lowDate) : ""}` },
    { label: "High in this pull", value: `${formatNumber(high, 2)} · ${highDate ? formatDay(highDate) : ""}` },
  ];
}

function buildEpisode(
  episode: (typeof referenceEpisodes)[number],
  spx: ChartPack | undefined,
  vix: ChartPack | undefined,
): EpisodeView {
  const empty: EpisodeView = {
    id: episode.id,
    name: episode.name,
    peak: episode.peak,
    bottom: episode.bottom,
    notes: episode.notes,
    available: false,
    reason: null,
    stats: [],
    points: [],
    peakMark: null,
    bottomMark: null,
  };
  if (!spx || spx.error || spx.bars.length === 0) {
    return { ...empty, reason: spx?.error ?? "S&P 500 history did not load." };
  }
  const start = shiftIso(episode.peak, -30);
  const end = shiftIso(episode.bottom, 60);
  const window = spx.bars.filter((bar) => bar.date >= start && bar.date <= end);
  const peakBar = barOnOrBefore(spx.bars, episode.peak);
  const bottomBar = barOnOrBefore(spx.bars, episode.bottom);
  if (!peakBar || !bottomBar || window.length < 5) {
    return {
      ...empty,
      reason: `The downloaded history does not cover ${episode.peak}.`,
    };
  }
  const vixByDate = new Map((vix?.bars ?? []).map((bar) => [bar.date, bar.close]));
  const peakVix = vix ? barOnOrBefore(vix.bars, episode.peak) : null;
  const bottomVix = vix ? barOnOrBefore(vix.bars, episode.bottom) : null;
  const points = window.map((bar) => ({
    date: bar.date,
    indexed: Number(((bar.close / peakBar.close) * 100).toFixed(2)),
    vix: vixByDate.get(bar.date) ?? null,
  }));
  const peakMark = points.find((point) => point.date >= episode.peak)?.date ?? null;
  const bottomMark = points.find((point) => point.date >= episode.bottom)?.date ?? null;
  return {
    ...empty,
    available: true,
    peakMark,
    bottomMark,
    points,
    stats: [
      { label: "Peak close", value: `${formatNumber(peakBar.close, 0)} · ${formatDay(peakBar.date)}` },
      { label: "Low close", value: `${formatNumber(bottomBar.close, 0)} · ${formatDay(bottomBar.date)}` },
      { label: "Peak to low", value: formatSignedPct(bottomBar.close / peakBar.close - 1) },
      {
        label: "VIX at the peak",
        value: peakVix ? formatNumber(peakVix.close, 1) : "Unavailable",
      },
      {
        label: "VIX at the low",
        value: bottomVix ? formatNumber(bottomVix.close, 1) : "Unavailable",
      },
      { label: "Composite then", value: "Not computed" },
    ],
  };
}

async function fetchChart(ticker: string, adjust: boolean): Promise<ChartPack> {
  const empty: ChartPack = {
    ticker,
    bars: [],
    quoted: null,
    currency: null,
    asOfMs: null,
    session: "settled",
    error: null,
  };
  try {
    const url = `${YAHOO}/v8/finance/chart/${encodeURIComponent(ticker)}?range=${mapping.pullRange}&interval=1d&includeAdjustedClose=true`;
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return { ...empty, error: `HTTP ${res.status}` };
    const json = (await res.json()) as ChartResponse;
    const result = json.chart?.result?.[0];
    if (!result?.timestamp?.length) {
      return { ...empty, error: json.chart?.error?.description ?? "Empty chart." };
    }
    const quote = result.indicators?.quote?.[0];
    const raw = quote?.close ?? [];
    const adj = result.indicators?.adjclose?.[0]?.adjclose;
    const closes = adjust && adj ? adj : raw;
    let bars = barsFromCloses(result.timestamp, closes, quote?.volume ?? []);
    const quoted =
      typeof result.meta?.regularMarketPrice === "number" ? result.meta.regularMarketPrice : (bars[bars.length - 1]?.close ?? null);
    const asOfSec = result.meta?.regularMarketTime;
    const session = bars.length ? sessionState(bars[bars.length - 1].date) : "settled";
    if (quoted != null && bars.length > 0 && session === "live") {
      bars = bars.slice();
      const last = bars[bars.length - 1];
      bars[bars.length - 1] = { ...last, close: adjust ? last.close : quoted };
    }
    if (!adjust && quoted != null && bars.length > 0 && session !== "live") {
      const last = bars[bars.length - 1];
      if (Math.abs(last.close - quoted) / quoted < 0.002) {
        bars = bars.slice();
        bars[bars.length - 1] = { ...last, close: quoted };
      }
    }
    return {
      ticker,
      bars,
      quoted,
      currency: result.meta?.currency ?? null,
      asOfMs: typeof asOfSec === "number" ? asOfSec * 1000 : null,
      session,
      error: bars.length < 2 ? "Not enough bars." : null,
    };
  } catch (error) {
    return { ...empty, error: error instanceof Error ? error.message : "Request failed." };
  }
}

async function fetchPutCall(underlying: string): Promise<OptionsPack> {
  const failed = (error: string): OptionsPack => ({
    error,
    expiry: null,
    putVolume: null,
    callVolume: null,
    putOi: null,
    callOi: null,
    puts: 0,
    calls: 0,
  });
  try {
    const jar = new Map<string, string>();
    const seed = await fetch("https://fc.yahoo.com", {
      headers: { "User-Agent": UA },
      signal: AbortSignal.timeout(15000),
      redirect: "manual",
    });
    absorbCookies(seed, jar);
    const crumbRes = await fetch(`${YAHOO}/v1/test/getcrumb`, {
      headers: { "User-Agent": UA, Cookie: cookieHeader(jar) },
      signal: AbortSignal.timeout(15000),
    });
    absorbCookies(crumbRes, jar);
    if (!crumbRes.ok) return failed(`Crumb HTTP ${crumbRes.status}`);
    const crumb = (await crumbRes.text()).trim();
    if (!crumb || crumb.includes("<")) return failed("Yahoo did not return a crumb.");
    const chainRes = await fetch(
      `${YAHOO}/v7/finance/options/${encodeURIComponent(underlying)}?crumb=${encodeURIComponent(crumb)}`,
      {
        headers: { "User-Agent": UA, Cookie: cookieHeader(jar), Accept: "application/json" },
        signal: AbortSignal.timeout(20000),
      },
    );
    if (!chainRes.ok) return failed(`Options HTTP ${chainRes.status}`);
    const json = (await chainRes.json()) as OptionsResponse;
    const option = json.optionChain?.result?.[0]?.options?.[0];
    if (!option) return failed("The chain response had no expiry.");
    const puts = option.puts ?? [];
    const calls = option.calls ?? [];
    const putVolume = sumField(puts, "volume");
    const callVolume = sumField(calls, "volume");
    const putOi = sumField(puts, "openInterest");
    const callOi = sumField(calls, "openInterest");
    return {
      error: null,
      expiry: typeof option.expirationDate === "number" ? new Date(option.expirationDate * 1000).toISOString().slice(0, 10) : null,
      putVolume: putVolume.seen ? putVolume.sum : null,
      callVolume: callVolume.seen ? callVolume.sum : null,
      putOi: putOi.seen ? putOi.sum : null,
      callOi: callOi.seen ? callOi.sum : null,
      puts: puts.length,
      calls: calls.length,
    };
  } catch (error) {
    return failed(error instanceof Error ? error.message : "Option request failed.");
  }
}

function sumField(contracts: Contract[], field: "volume" | "openInterest"): { sum: number; seen: boolean } {
  let sum = 0;
  let seen = false;
  for (const contract of contracts) {
    const value = contract[field];
    if (typeof value === "number" && Number.isFinite(value)) {
      sum += value;
      seen = true;
    }
  }
  return { sum, seen };
}

function absorbCookies(res: Response, jar: Map<string, string>) {
  const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  for (const line of list) {
    const pair = line.split(";")[0] ?? "";
    const index = pair.indexOf("=");
    if (index > 0) jar.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
  }
}

function cookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}

type ChartResponse = {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      meta?: { regularMarketPrice?: number; regularMarketTime?: number; currency?: string };
      indicators?: {
        quote?: Array<{ close?: Array<number | null>; volume?: Array<number | null> }>;
        adjclose?: Array<{ adjclose?: Array<number | null> }>;
      };
    }>;
    error?: { description?: string };
  };
};

type Contract = { volume?: number | null; openInterest?: number | null };

type OptionsResponse = {
  optionChain?: {
    result?: Array<{
      options?: Array<{
        expirationDate?: number;
        puts?: Contract[];
        calls?: Contract[];
      }>;
    }>;
  };
};

type Extra = {
  breadth: BreadthPack;
  fundamentals: Fundamentals;
  cnn: CnnPack;
  social: SocialPack;
};

type Fundamentals = {
  error: string | null;
  pe: number | null;
  earningsYieldPct: number | null;
  hyYieldPct: number | null;
  igYieldPct: number | null;
};

async function fetchFundamentals(): Promise<Fundamentals> {
  const first = await fetchFundamentalsOnce();
  if (first.error?.includes("429")) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return fetchFundamentalsOnce();
  }
  return first;
}

async function fetchFundamentalsOnce(): Promise<Fundamentals> {
  const empty = (error: string | null): Fundamentals => ({
    error,
    pe: null,
    earningsYieldPct: null,
    hyYieldPct: null,
    igYieldPct: null,
  });
  try {
    const jar = new Map<string, string>();
    const seed = await fetch("https://fc.yahoo.com", {
      headers: { "User-Agent": UA },
      signal: AbortSignal.timeout(15000),
      redirect: "manual",
    });
    absorbCookies(seed, jar);
    const crumbRes = await fetch(`${YAHOO}/v1/test/getcrumb`, {
      headers: { "User-Agent": UA, Cookie: cookieHeader(jar) },
      signal: AbortSignal.timeout(15000),
    });
    absorbCookies(crumbRes, jar);
    if (!crumbRes.ok) return empty(`Crumb HTTP ${crumbRes.status}`);
    const crumb = (await crumbRes.text()).trim();
    if (!crumb || crumb.includes("<")) return empty("Yahoo did not return a crumb.");
    const load = async (symbol: string) => {
      const res = await fetch(
        `${YAHOO}/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=summaryDetail&crumb=${encodeURIComponent(crumb)}`,
        { headers: { "User-Agent": UA, Cookie: cookieHeader(jar), Accept: "application/json" }, signal: AbortSignal.timeout(20000) },
      );
      if (!res.ok) return null;
      const json = (await res.json()) as {
        quoteSummary?: { result?: Array<{ summaryDetail?: Record<string, { raw?: number }> }> };
      };
      return json.quoteSummary?.result?.[0]?.summaryDetail ?? null;
    };
    const [spy, hyg, lqd] = await Promise.all([load("SPY"), load("HYG"), load("LQD")]);
    const pe = rawNumber(spy, "trailingPE");
    const hy = rawNumber(hyg, "yield");
    const ig = rawNumber(lqd, "yield");
    return {
      error: pe == null && hy == null ? "Yahoo did not return a P/E or an ETF yield." : null,
      pe,
      earningsYieldPct: pe != null && pe !== 0 ? 100 / pe : null,
      hyYieldPct: hy != null ? hy * 100 : null,
      igYieldPct: ig != null ? ig * 100 : null,
    };
  } catch (error) {
    return empty(error instanceof Error ? error.message : "Fundamentals request failed.");
  }
}

function rawNumber(detail: Record<string, { raw?: number }> | null, key: string): number | null {
  const value = detail?.[key]?.raw;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

async function scoreReadings(
  readings: Reading[],
  byTicker: Map<string, ChartPack>,
  extra: Extra,
  warnings: string[],
): Promise<{ gauge: ReturnType<typeof buildGauge> }> {
  const spx = byTicker.get("^GSPC");
  const vix = byTicker.get("^VIX");
  const vix3m = byTicker.get("^VIX3M");
  const series: ScoreSeries[] = [];
  const excluded: { name: string; reason: string }[] = [
    { name: "Put–call ratio", reason: "No chain history is stored, so it cannot be ranked." },
    { name: "Volume", reason: "No capitulation cutoff is set, so volume is shown and not scored." },
    { name: "CAPE", reason: "Yahoo does not publish ten years of inflation-adjusted earnings." },
    { name: "AAII", reason: "Yahoo does not publish the survey." },
    { name: "Earnings yield versus bond yield", reason: "The earnings yield is one trailing P/E, not a history." },
    { name: "High-yield credit spread", reason: "The ETF yield gap is one snapshot, not a history." },
    { name: "TSX trend, drawdown, and volume", reason: "Canada is shown on its own cards and is not in the US composite." },
    { name: "FTSE, Nikkei, and DAX", reason: "Reference quotes only. Their indicators are not calculated." },
  ];

  if (vix && !vix.error) {
    series.push(seriesOf("vix", "VIX", "sentiment", "Sentiment", true, vix.bars.map((bar) => ({ d: bar.date, v: bar.close }))));
  }
  const ratio = ratioPoints(vix, vix3m);
  if (ratio.length > 0) {
    series.push(seriesOf("vix-term", "VIX term structure", "sentiment", "Sentiment", true, ratio));
  }
  if (!extra.breadth.error && extra.breadth.days.length > 0) {
    const days = extra.breadth.days;
    series.push(seriesOf("breadth-ad", "Advance–decline", "breadth", "Breadth", false, days.flatMap((day) => (day.advanceRatio == null ? [] : [{ d: day.date, v: day.advanceRatio }]))));
    series.push(seriesOf("breadth-hl", "New highs and new lows", "breadth", "Breadth", false, days.map((day) => ({ d: day.date, v: day.highs - day.lows }))));
    series.push(seriesOf("breadth-pct", "Share above the 200-day", "breadth", "Breadth", false, days.flatMap((day) => (day.eligible200 === 0 ? [] : [{ d: day.date, v: day.above200 / day.eligible200 }]))));
  }
  if (spx && !spx.error) {
    series.push(seriesOf("trend-us", "S&P versus its 200-day", "trend", "Trend", false, [...percentFromTrailingMean(spx.bars, mapping.maLong)].map(([d, v]) => ({ d, v }))));
    series.push(seriesOf("drawdown-us", "S&P drawdown", "trend", "Trend", false, drawdownPoints(spx.bars)));
  }
  if (!extra.cnn.error && extra.cnn.points.length > 0) {
    series.push(seriesOf("fear-greed", "CNN Fear & Greed", "fear-greed", "CNN Fear & Greed", false, extra.cnn.points));
  }

  let socialPoints: { d: string; v: number }[] = [];
  try {
    socialPoints = await loadPoints("social");
  } catch {
    warnings.push("Stored social history could not be read.");
  }
  if (extra.social.ratio != null) {
    const today = new Date().toISOString().slice(0, 10);
    socialPoints = [...socialPoints.filter((point) => point.d !== today), { d: today, v: extra.social.ratio }];
  }
  if (socialPoints.length >= 30) {
    series.push(seriesOf("social", "Social media sentiment", "sentiment", "Sentiment", false, socialPoints));
  } else {
    excluded.push({
      name: "Social media sentiment",
      reason: `${socialPoints.length} saved session${socialPoints.length === 1 ? "" : "s"}. It joins the score at 30.`,
    });
  }

  const gauge = buildGauge(series, excluded);
  for (const reading of readings) {
    const value = gauge.todayById[reading.id];
    if (value == null) continue;
    reading.scoreLabel = washoutRank(value);
  }

  const stored: StoredPoint[] = [];
  for (const item of series) {
    for (const point of item.points) stored.push({ id: item.id, date: point.d, value: point.v });
  }
  for (const point of gauge.history) stored.push({ id: "composite", date: point.d, value: point.v });
  if (extra.social.ratio != null) {
    stored.push({ id: "social", date: new Date().toISOString().slice(0, 10), value: extra.social.ratio });
  }
  try {
    await savePoints(stored);
  } catch (error) {
    warnings.push(`Database: ${error instanceof Error ? error.message : "could not save readings."}`);
  }
  return { gauge };
}

function washoutRank(value: number): string {
  const rank = formatNumber(value, 0);
  if (value >= 80) return `Washout rank ${rank} / 100. Unusually stressed against its own history.`;
  if (value >= 60) return `Washout rank ${rank} / 100. More stressed than most of its own history.`;
  if (value >= 40) return `Washout rank ${rank} / 100. Near the middle of its own history.`;
  return `Washout rank ${rank} / 100. Not unusually stressed.`;
}

function seriesOf(
  id: string,
  name: string,
  categoryId: string,
  categoryName: string,
  highIsBottom: boolean,
  points: { d: string; v: number }[],
): ScoreSeries {
  return { id, name, categoryId, categoryName, highIsBottom, points };
}

function ratioPoints(vix: ChartPack | undefined, vix3m: ChartPack | undefined): { d: string; v: number }[] {
  if (!vix || !vix3m || vix.error || vix3m.error) return [];
  const byDate = barsByDate(vix.bars);
  const out: { d: string; v: number }[] = [];
  for (const bar of vix3m.bars) {
    const spot = byDate.get(bar.date);
    if (spot == null || bar.close === 0) continue;
    out.push({ d: bar.date, v: spot / bar.close });
  }
  return out;
}

function drawdownPoints(bars: Bar[]): { d: string; v: number }[] {
  let peak = bars[0]?.close ?? 0;
  const out: { d: string; v: number }[] = [];
  for (const bar of bars) {
    if (bar.close > peak) peak = bar.close;
    if (peak > 0) out.push({ d: bar.date, v: (bar.close / peak - 1) * 100 });
  }
  return out;
}

export const categoryOrder = categories;
