import type { CategoryId, Scope } from "@/config/mapping";
import type { CompareChart } from "@/lib/market/compare";
import type { GaugeCategory, GaugeExcluded } from "@/lib/market/score";

export type SessionState = "live" | "settled";

export type Quote = {
  id: string;
  name: string;
  ticker: string;
  price: string | null;
  change: string | null;
  up: boolean | null;
  currency: string | null;
  status: "ok" | "unavailable";
  reason: string | null;
  reference: boolean;
};

export type Row = { label: string; value: string };

export type SparkPoint = { d: string; v: number };

export type Reading = {
  id: string;
  categoryId: CategoryId;
  scope: Scope;
  name: string;
  tier: 1 | 2 | 3 | null;
  status: "ok" | "estimated" | "unavailable" | "not_configured";
  headline: string | null;
  subhead: string | null;
  asOfLabel: string | null;
  sourceLabel: string;
  estimateReason: string | null;
  unavailableReason: string | null;
  explanation: string;
  context: string | null;
  chart: CompareChart | null;
  scoreLabel: string | null;
  rows: Row[];
  recordedTable: { name: string; value: string }[] | null;
  recordedCaption: string | null;
};

export type Correlation = {
  value: string | null;
  detail: string | null;
  note: string;
};

export type EpisodePoint = {
  date: string;
  indexed: number;
  vix: number | null;
};

export type EpisodeView = {
  id: string;
  name: string;
  peak: string;
  bottom: string;
  notes: string;
  available: boolean;
  reason: string | null;
  stats: Row[];
  points: EpisodePoint[];
  peakMark: string | null;
  bottomMark: string | null;
};

export type Snapshot = {
  meta: {
    pulledAtLabel: string;
    session: SessionState;
    sessionLabel: string;
    historyLabel: string;
    storageLabel: string;
    sourceLabel: string;
    yfinanceLabel: string;
    freshnessLabel: string;
    warnings: string[];
    counts: {
      direct: number;
      estimated: number;
      unavailable: number;
      notConfigured: number;
      included: number;
    };
  };
  quotes: Quote[];
  correlation: Correlation;
  readings: Reading[];
  episodes: EpisodeView[];
  gauge: {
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
  };
};
