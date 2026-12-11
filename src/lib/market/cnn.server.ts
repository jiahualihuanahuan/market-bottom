/**
 * Live CNN Fear & Greed, including the history the feed will actually return.
 * Asking for dates before 2022 comes back as an error, so the pull starts there.
 */

const URL = "https://production.dataviz.cnn.io/index/fearandgreed/graphdata/2022-01-01";

export type CnnPack = {
  error: string | null;
  score: number | null;
  rating: string | null;
  asOf: string | null;
  points: { d: string; v: number }[];
};

export async function loadCnn(): Promise<CnnPack> {
  const empty = (error: string): CnnPack => ({ error, score: null, rating: null, asOf: null, points: [] });
  try {
    const res = await fetch(URL, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        Accept: "application/json",
        Referer: "https://www.cnn.com/markets/fear-and-greed",
      },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return empty(`CNN HTTP ${res.status}`);
    const json = (await res.json()) as {
      fear_and_greed?: { score?: number; rating?: string; timestamp?: string };
      fear_and_greed_historical?: { data?: Array<{ x?: number; y?: number }> };
    };
    const byDate = new Map<string, number>();
    for (const point of json.fear_and_greed_historical?.data ?? []) {
      if (typeof point.x !== "number" || typeof point.y !== "number" || !Number.isFinite(point.y)) continue;
      byDate.set(new Date(point.x).toISOString().slice(0, 10), point.y);
    }
    const points = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, v]) => ({ d, v }));
    const score = typeof json.fear_and_greed?.score === "number" ? json.fear_and_greed.score : (points.at(-1)?.v ?? null);
    if (score == null || points.length < 30) return empty("CNN returned no usable history.");
    return {
      error: null,
      score,
      rating: json.fear_and_greed?.rating ?? null,
      asOf: json.fear_and_greed?.timestamp ?? points.at(-1)?.d ?? null,
      points,
    };
  } catch (error) {
    return empty(error instanceof Error ? error.message : "CNN request failed.");
  }
}
