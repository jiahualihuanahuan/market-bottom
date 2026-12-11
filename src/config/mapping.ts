/**
 * Market Bottom — the one editable mapping file.
 *
 * Tickers, descriptive windows, copy, and the list of open decisions live here.
 * Scoring weights, gauge bands, the percentile window, and source choices that
 * the requirements left open are intentionally null. Do not fill them in here
 * until that decision is actually made. The page refuses to invent them.
 *
 * This file is not a database and holds no secrets.
 */

export const mapping = {
  timezone: "America/Toronto",
  /** How much Yahoo history to download for charts and plain context. Not D4. */
  pullRange: "20y",
  /** Specified by the requirements for moving-average signals. */
  maShort: 50,
  maLong: 200,
  /** Trading sessions in a quoted year. Used for the 52-week high and sparklines. */
  yearSessions: 252,
  /**
   * Days of prior volume used to describe "volume versus its average".
   * Editable. This is not a capitulation cutoff and not a score.
   */
  volumeAverageDays: 50,
  optionsUnderlying: "SPY",
  /**
   * How much member history to download when an indicator has to be calculated
   * from other prices. Not the scoring window.
   */
  memberRange: "5y",
  /** CNN momentum window, from the requirements. Not a score. */
  momentumSessions: 125,
  /** CNN safe-haven window, from the requirements. Not a score. */
  safeHavenSessions: 20,
  /** Published Zweig breadth-thrust settings. Used only to describe that indicator. */
  thrustSessions: 10,
  thrustLow: 0.4,
  thrustHigh: 0.615,
  thrustWindow: 10,
  /** How often a running server pulls again, and when a pull is called stale. */
  refreshMinutes: 5,
  /** Tagged posts required before the social ratio is shown. */
  socialMinimum: 8,
  /** Followers below this, with no likes and no tag, are treated as low engagement. */
  socialMinFollowers: 10,
  disclaimer: "信息整理，不是买卖建议",
  header: [
    { id: "spx", name: "S&P 500", ticker: "^GSPC", adjust: false, reference: false },
    { id: "qqq", name: "Nasdaq-100", ticker: "QQQ", adjust: true, reference: false },
    { id: "dow", name: "Dow", ticker: "^DJI", adjust: false, reference: false },
    { id: "tsx", name: "TSX", ticker: "^GSPTSE", adjust: false, reference: false },
    { id: "ftse", name: "FTSE 100", ticker: "^FTSE", adjust: false, reference: true },
    { id: "n225", name: "Nikkei", ticker: "^N225", adjust: false, reference: true },
    { id: "dax", name: "DAX", ticker: "^GDAXI", adjust: false, reference: true },
  ],
  series: {
    vix: { ticker: "^VIX", adjust: false },
    vix3m: { ticker: "^VIX3M", adjust: false },
    tnx: { ticker: "^TNX", adjust: false },
  },
  /**
   * Optional Nasdaq Composite. Off until someone turns it on.
   * The header uses QQQ, as the requirements specify.
   */
  ixicEnabled: false,
  ixicTicker: "^IXIC",
} as const;

export type CategoryId = "breadth" | "sentiment" | "valuation" | "credit" | "trend" | "fear-greed";

export type Scope = "US" | "CA" | "shared";

export type CatalogItem = {
  id: string;
  categoryId: CategoryId;
  scope: Scope;
  name: string;
  tier: 1 | 2 | 3 | null;
  /** False means the requirements mark the source external / not chosen. */
  sourceConfigured: boolean;
  explanation: string;
};

export const categories: {
  id: CategoryId;
  index: string;
  name: string;
  blurb: string;
}[] = [
  {
    id: "breadth",
    index: "01",
    name: "Breadth",
    blurb:
      "How many S&P 500 stocks are taking part. A washout shows up as few advancers, many new lows, and very few stocks still above their own averages.",
  },
  {
    id: "sentiment",
    index: "02",
    name: "Sentiment",
    blurb:
      "Fear, priced and said out loud. High volatility and heavy put buying mean people are paying up for protection. That often shows up before the final low, so a high reading is strain, not a date.",
  },
  {
    id: "valuation",
    index: "03",
    name: "Valuation",
    blurb:
      "Whether stocks look cheap next to bonds. This moves slowly and is a poor timer. CAPE cannot be calculated from Yahoo. The gap below is trailing earnings yield minus the 10-year yield.",
  },
  {
    id: "credit",
    index: "04",
    name: "Credit",
    blurb:
      "How much extra yield junk bonds pay over safer corporate bonds. A wider gap means lenders are nervous. This is the HYG minus LQD yield, not the official high-yield index, and it is today's snapshot only.",
  },
  {
    id: "trend",
    index: "05",
    name: "Trend, drawdown and volume",
    blurb:
      "Where the index sits against its own averages, how far it has already fallen, and whether today's volume is heavy. A deep drawdown describes damage already done. It does not say the low is today.",
  },
  {
    id: "fear-greed",
    index: "06",
    name: "CNN Fear & Greed",
    blurb:
      "CNN's own 0–100 gauge. Low means fear. It is one of the four categories in the composite. The history is only what CNN will return, from 2022.",
  },
];

export const catalog: CatalogItem[] = [
  {
    id: "breadth-ad",
    categoryId: "breadth",
    scope: "US",
    name: "Advance–decline line",
    tier: null,
    sourceConfigured: false,
    explanation:
      "Adds the day's net of advancing minus declining S&P 500 members to a running total. A falling index while this line holds up means fewer stocks are confirming the drop. Membership comes from the public index list; every close is Yahoo.",
  },
  {
    id: "breadth-hl",
    categoryId: "breadth",
    scope: "US",
    name: "New highs and new lows",
    tier: 1,
    sourceConfigured: false,
    explanation:
      "Counts S&P 500 members at a 52-week high against those at a 52-week low, from Yahoo adjusted closes. A bottom argument gets stronger when new lows shrink even if the index is still falling.",
  },
  {
    id: "breadth-thrust",
    categoryId: "breadth",
    scope: "US",
    name: "Breadth thrusts",
    tier: 1,
    sourceConfigured: false,
    explanation:
      "The published Zweig thrust: a 10-day average of the share of members that advanced, rising from below 0.40 to above 0.615 within 10 sessions. The thresholds are that definition, not a score of this page.",
  },
  {
    id: "breadth-pct",
    categoryId: "breadth",
    scope: "US",
    name: "Share of stocks above their averages",
    tier: 2,
    sourceConfigured: false,
    explanation:
      "The percent of S&P 500 members trading above their own 50-day or 200-day average. Washouts print very low numbers. This is member breadth, not the index-versus-average figure in the trend section.",
  },
  {
    id: "vix",
    categoryId: "sentiment",
    scope: "US",
    name: "VIX",
    tier: 2,
    sourceConfigured: true,
    explanation:
      "The VIX is a market price for expected S&P 500 volatility over about the next 30 days. High readings mean options are paying up for protection. Spikes often show up before the final low, so a high number is fear, not a date.",
  },
  {
    id: "vix-term",
    categoryId: "sentiment",
    scope: "US",
    name: "VIX term structure",
    tier: 1,
    sourceConfigured: true,
    explanation:
      "Compares the 30-day VIX with the 3-month VIX. When the shorter one trades above the longer one, near-term protection is priced richer than protection further out. That inversion is a classic sign of acute stress. It still does not name the day of the low.",
  },
  {
    id: "put-call",
    categoryId: "sentiment",
    scope: "US",
    name: "Put–call ratio",
    tier: 2,
    sourceConfigured: true,
    explanation:
      "Puts rise when people are paying for downside protection. This card sums SPY put and call volume, and open interest, on the nearest listed expiry. It is a same-day snapshot, not the CBOE all-exchange ratio, and it is noisy from one day to the next.",
  },
  {
    id: "aaii",
    categoryId: "sentiment",
    scope: "US",
    name: "AAII bull–bear spread",
    tier: 3,
    sourceConfigured: false,
    explanation:
      "A weekly survey of individual investors. Yahoo does not publish it, and it cannot be calculated from prices. Extreme bearishness is used as a contrary clue. It is not a timing tool on its own.",
  },
  {
    id: "cape",
    categoryId: "valuation",
    scope: "US",
    name: "CAPE / Shiller P/E",
    tier: 3,
    sourceConfigured: false,
    explanation:
      "Price divided by the average of ten years of inflation-adjusted earnings. Yahoo publishes a trailing P/E, not ten years of real earnings and not CPI, so this is not calculated and the trailing P/E is not offered as a substitute.",
  },
  {
    id: "fed-model",
    categoryId: "valuation",
    scope: "US",
    name: "Earnings yield versus bond yield",
    tier: 2,
    sourceConfigured: false,
    explanation:
      "The Fed model sets the market's earnings yield next to the 10-year Treasury yield. Here the earnings yield is 1 divided by SPY's trailing P/E from Yahoo. It is trailing, not forward, and it is slow.",
  },
  {
    id: "hy",
    categoryId: "credit",
    scope: "US",
    name: "High-yield credit spread",
    tier: 1,
    sourceConfigured: false,
    explanation:
      "The extra yield of HYG over LQD, both from Yahoo. A wider gap means high-yield bonds are paying more than investment-grade bonds. This is an ETF yield gap, not the ICE high-yield spread.",
  },
  {
    id: "trend-us",
    categoryId: "trend",
    scope: "US",
    name: "Moving averages",
    tier: 2,
    sourceConfigured: true,
    explanation:
      "Checks whether price is above or below its 50-day and 200-day averages, and whether the shorter average sits above the longer one. Bottoms are usually treated as confirmed only after price has reclaimed these levels. The figures are descriptive. They are not a score.",
  },
  {
    id: "drawdown-us",
    categoryId: "trend",
    scope: "US",
    name: "Drawdown",
    tier: 2,
    sourceConfigured: true,
    explanation:
      "How far price has fallen from a high, and how far it sits from its 200-day average. Deep gaps show a stretched selloff. A large drawdown is a description of damage already done, not a promise that the low is today.",
  },
  {
    id: "volume-us",
    categoryId: "trend",
    scope: "US",
    name: "Volume and capitulation",
    tier: 1,
    sourceConfigured: true,
    explanation:
      "Capitulation is a sharp down day on very heavy volume, read as forced selling. This card compares the latest volume with the average of the prior 50 sessions that had volume. No cutoff is applied, because a cutoff was not set. Volume during the open session is incomplete.",
  },
  {
    id: "trend-ca",
    categoryId: "trend",
    scope: "CA",
    name: "Moving averages",
    tier: 2,
    sourceConfigured: true,
    explanation:
      "The same 50-day and 200-day check, applied to the TSX composite. It describes the Canadian index on its own. US breadth is calculated separately, from S&P 500 member prices.",
  },
  {
    id: "drawdown-ca",
    categoryId: "trend",
    scope: "CA",
    name: "Drawdown",
    tier: 2,
    sourceConfigured: true,
    explanation:
      "How far the TSX has fallen from its high in this pull, from its 52-week high, and from its 200-day average. A Canada-specific list of past bottoms is not part of this page.",
  },
  {
    id: "volume-ca",
    categoryId: "trend",
    scope: "CA",
    name: "Volume and capitulation",
    tier: 1,
    sourceConfigured: true,
    explanation:
      "TSX volume against its prior 50 sessions. The same caution applies: no cutoff is set, and an open session has not finished printing volume.",
  },
  {
    id: "fear-greed",
    categoryId: "fear-greed",
    scope: "US",
    name: "CNN Fear & Greed Index",
    tier: 2,
    sourceConfigured: false,
    explanation:
      "CNN's live 0–100 gauge. Low is fear. The history used here is what the CNN feed returns from 2022 onward. It is ranked on that whole downloaded history and included at equal category weight.",
  },
  {
    id: "social",
    categoryId: "sentiment",
    scope: "shared",
    name: "Social media sentiment",
    tier: null,
    sourceConfigured: false,
    explanation:
      "Stocktwits posts about SPY. Short posts, duplicates, promotion, bot-like names, and low-engagement accounts are dropped. Only posts the author tagged Bullish or Bearish are counted. One page is not a history, so it waits for saved sessions before it can be ranked.",
  },
];

/** Historical US equity lows used only as chart markers. Not a scoring rule. */
export const referenceEpisodes = [
  {
    id: "gfc",
    name: "Global financial crisis",
    peak: "2007-10-09",
    bottom: "2009-03-09",
    notes: "S&P 500 closing peak and closing low. A historical marker for the chart, not a rule.",
  },
  {
    id: "covid",
    name: "Covid crash",
    peak: "2020-02-19",
    bottom: "2020-03-23",
    notes: "S&P 500 closing peak and closing low. Fast, and not a template for every decline.",
  },
  {
    id: "bear2022",
    name: "2022 rate shock",
    peak: "2022-01-03",
    bottom: "2022-10-12",
    notes: "S&P 500 closing peak and closing low of that bear market.",
  },
] as const;

/**
 * A note recorded in the requirements on 11 Dec 2026, from aggregator sites,
 * because the CNN feed could not be fetched. It is not a live reading.
 */
export const recordedFearGreed = {
  asOf: "11 Dec 2026",
  level: 24,
  bandLabel: "Extreme Fear",
  sourceNote:
    "Recorded in the requirements from aggregator sites. The CNN feed was not fetched. This is not a live value and it is not in the composite.",
  components: [
    { name: "Momentum", value: "1.6" },
    { name: "Strength", value: "30.8" },
    { name: "Breadth", value: "57.4" },
    { name: "Put/call", value: "18.8" },
    { name: "VIX", value: "50" },
    { name: "Junk bonds", value: "5.4" },
    { name: "Safe haven", value: "4.6" },
  ],
};

export const openDecisions: { id: string; title: string; effect: string; open: boolean }[] = [
  {
    id: "D1",
    title: "Breadth source",
    effect: "Decided. Breadth is calculated from Yahoo prices of S&P 500 members. The membership list is the public index list, because Yahoo does not publish the full set.",
    open: false,
  },
  {
    id: "D2",
    title: "Category weights",
    effect: "Decided. Equal weight. Categories with a history share the composite equally, and indicators inside a category share that category equally.",
    open: false,
  },
  {
    id: "D3",
    title: "Gauge bands",
    effect: "Decided. Bands are standard deviations of the composite, marked out to 3 SD. No extra colors.",
    open: false,
  },
  {
    id: "D4",
    title: "Percentile history window",
    effect: "Decided. Each indicator is ranked on its whole downloaded history. CNN's feed only goes back to 2022, and that limit is labeled.",
    open: false,
  },
  {
    id: "D5",
    title: "Fear & Greed in the composite",
    effect: "Decided. The live CNN feed, with the history it returns, is its own category in the equal-weight composite.",
    open: false,
  },
  {
    id: "D6",
    title: "Alerts",
    effect: "Decided. An inquiry form stores the message in the database. No mailbox is connected, so it does not send email.",
    open: false,
  },
  {
    id: "D7",
    title: "Where readings are stored",
    effect: "Decided. Indicator readings, pull notes, and inquiries are rows in the database. The same day is updated, not duplicated.",
    open: false,
  },
  {
    id: "D8",
    title: "Scheduler",
    effect: "Decided. The server process refreshes itself on a timer, so the same mechanism works in Docker without host cron.",
    open: false,
  },
  {
    id: "D9",
    title: "Retention",
    effect: "Decided. Keep the whole history. Nothing is deleted.",
    open: false,
  },
  {
    id: "D10",
    title: "Refresh and staleness",
    effect: "Decided. Refresh every 5 minutes. A pull older than 5 minutes is marked stale.",
    open: false,
  },
  {
    id: "D11",
    title: "Social noise filters",
    effect: "Decided. Drop short posts, duplicates, promotion, bot-like names, and low-engagement accounts. Only author-tagged Bullish or Bearish posts are counted.",
    open: false,
  },
  {
    id: "D12",
    title: "Other markets",
    effect: "Decided. FTSE 100, Nikkei, and DAX are shown as reference quotes. Their indicators are not calculated.",
    open: false,
  },
  {
    id: "D13",
    title: "Earnings-yield source",
    effect: "Decided. Earnings yield is 1 divided by SPY's trailing P/E from Yahoo, set next to the 10-year yield. It is a snapshot, so it is not ranked.",
    open: false,
  },
  {
    id: "D14",
    title: "Social category",
    effect: "Decided. Social sentiment sits in Sentiment. It is scored once 30 saved sessions exist. Until then it is shown and left out.",
    open: false,
  },
  {
    id: "D15",
    title: "Colors",
    effect: "Decided. Stay with the current palette. Up and down moves stay signed numbers.",
    open: false,
  },
  {
    id: "—",
    title: "Capitulation cutoff",
    effect: "Still open. Volume is shown against the prior 50 sessions and is not called capitulation, and it is not in the score, until a cutoff is set.",
    open: true,
  },
];
