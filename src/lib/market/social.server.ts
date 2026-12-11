/**
 * Latest Stocktwits page for SPY, after the noise rules that were accepted:
 * drop short posts, exact duplicates, promotion, and low-engagement accounts.
 * Only posts the author already tagged Bullish or Bearish are counted.
 * One page is not a history. Saved sessions accumulate in the database.
 */

import { mapping } from "@/config/mapping";

const PROMO =
  /telegram|discord\.gg|giveaway|guaranteed|whatsapp|join my|100x|free signals?|dm me|link in bio/i;

export type SocialPack = {
  error: string | null;
  fetched: number;
  kept: number;
  bullish: number;
  bearish: number;
  ratio: number | null;
  note: string;
};

export async function loadSocial(): Promise<SocialPack> {
  const fail = (error: string): SocialPack => ({
    error,
    fetched: 0,
    kept: 0,
    bullish: 0,
    bearish: 0,
    ratio: null,
    note: "",
  });
  try {
    const res = await fetch("https://api.stocktwits.com/api/2/streams/symbol/SPY.json", {
      headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return fail(`Stocktwits HTTP ${res.status}`);
    const json = (await res.json()) as { messages?: Message[] };
    const messages = json.messages ?? [];
    const seen = new Set<string>();
    let bullish = 0;
    let bearish = 0;
    let kept = 0;
    for (const message of messages) {
      const body = (message.body ?? "").trim();
      const key = body.toLowerCase();
      if (body.length < 20 || seen.has(key) || PROMO.test(body)) continue;
      seen.add(key);
      const followers = message.user?.followers ?? 0;
      const likes = message.likes?.total ?? 0;
      const tagged = message.entities?.sentiment?.basic;
      const botName = /bot$/i.test(message.user?.username ?? "");
      if (botName) continue;
      if (!tagged && likes === 0 && followers < mapping.socialMinFollowers) continue;
      kept += 1;
      if (tagged === "Bullish") bullish += 1;
      else if (tagged === "Bearish") bearish += 1;
    }
    const tagged = bullish + bearish;
    const ratio = tagged > 0 ? bullish / tagged : null;
    const enough = tagged >= mapping.socialMinimum;
    return {
      error: null,
      fetched: messages.length,
      kept,
      bullish,
      bearish,
      ratio: enough ? ratio : null,
      note: enough
        ? `${tagged} tagged posts remain after the filters, out of ${messages.length} fetched and ${kept} kept.`
        : `${tagged} tagged posts remain, below the minimum of ${mapping.socialMinimum}. The ratio is not used.`,
    };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Stocktwits request failed.");
  }
}

type Message = {
  body?: string;
  likes?: { total?: number };
  entities?: { sentiment?: { basic?: string } | null };
  user?: { username?: string; followers?: number };
};
