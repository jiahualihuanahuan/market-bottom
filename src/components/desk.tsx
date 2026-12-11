import { useEffect, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { categories, mapping, openDecisions } from "@/config/mapping";
import { refreshMarketSnapshot, submitInquiry } from "@/lib/market/snapshot";
import type { Reading, Snapshot } from "@/lib/market/types";
import { EpisodeChart, IndicatorChart } from "@/components/charts";

type View = "readings" | "episodes" | "decisions";
type Focus = "US" | "CA";

const tierLabel: Record<1 | 2 | 3, string> = {
  1: "Primary tell",
  2: "Supporting",
  3: "Slow context",
};

function gaugeHeadline(score: number | null, z: number | null): string {
  if (score == null) return "Nothing to rank yet.";
  if (z != null && z >= 2) return "Far more washed out than usual.";
  if (z != null && z >= 1) return "More washed out than usual.";
  if (z != null && z <= -2) return "Far calmer than usual.";
  if (z != null && z <= -1) return "Calmer than usual.";
  return "Close to its usual level.";
}

function correlationWords(value: string | null): string {
  const number = value == null ? Number.NaN : Number(value);
  if (!Number.isFinite(number)) return "That comparison did not load.";
  if (number >= 0.7) return "The TSX and the S&P usually rise and fall on the same days.";
  if (number >= 0.4) return "They often move together, and plenty of days still diverge.";
  if (number >= 0) return "They have not been moving together closely.";
  return "They have tended to move in opposite directions.";
}

const statusLabel: Record<Reading["status"], string> = {
  ok: "Live",
  estimated: "Estimated",
  unavailable: "Unavailable",
  not_configured: "Source not configured",
};

export function Desk({ initial }: { initial: Snapshot }) {
  const refresh = useServerFn(refreshMarketSnapshot);
  const [snap, setSnap] = useState(initial);
  const [pending, setPending] = useState(false);
  const [view, setView] = useState<View>("readings");
  const [focus, setFocus] = useState<Focus>("US");
  const [episodeId, setEpisodeId] = useState(initial.episodes[0]?.id ?? "");
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    setSnap(initial);
  }, [initial]);

  useEffect(() => {
    const stored = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    setTheme(stored);
  }, []);

  function applyTheme(next: "dark" | "light") {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("ny-theme", next);
    } catch {
      /* ignore private mode */
    }
    setTheme(next);
  }

  async function onRefresh() {
    setPending(true);
    try {
      const next = await refresh();
      setSnap(next);
    } finally {
      setPending(false);
    }
  }

  const episode = snap.episodes.find((item) => item.id === episodeId) ?? snap.episodes[0];
  const counts = snap.meta.counts;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-6 px-4 py-6 md:px-6">
          <div>
            <p className="text-xs tracking-widest text-bronze uppercase">US washout rank</p>
            <h1 className="mt-2 font-display text-5xl leading-none md:text-6xl">Market Bottom</h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
              A higher number means the market looks more washed out than its own past. It is not a signal to buy or sell.
            </p>
            <p lang="zh-Hans" className="mt-2 text-sm text-muted">
              {mapping.disclaimer}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="min-h-11 border border-line px-4 text-sm text-ink"
              onClick={() => applyTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? "Light paper" : "Dark paper"}
            </button>
            <button
              type="button"
              className="min-h-11 border border-bronze px-4 text-sm text-bronze disabled:opacity-50"
              onClick={onRefresh}
              disabled={pending}
            >
              {pending ? "Refreshing" : "Refresh"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 md:px-6 md:py-10">
        <section className="grid gap-6 border border-line p-5 md:grid-cols-[18rem_1fr] md:p-8">
          <Gauge snap={snap} />
          <div className="flex flex-col gap-4">
            <h2 className="font-display text-4xl leading-tight">{gaugeHeadline(snap.gauge.score, snap.gauge.z)}</h2>
            <p className="max-w-2xl text-sm leading-relaxed text-muted">
              The number is an equal-weight average of the category ranks. Each category is itself an average of its
              indicators, and each indicator is ranked against its whole downloaded history. The marker compares that
              average with its own past, out to 3 standard deviations.
            </p>
            {snap.gauge.categories.length > 0 ? (
              <div>
                <p className="text-xs tracking-widest text-faint uppercase">Category ranks</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {snap.gauge.categories.map((category) => (
                    <Chip key={category.id}>
                      {category.name} {category.score.toFixed(0)} / 100
                    </Chip>
                  ))}
                </div>
              </div>
            ) : null}
            <p className="text-sm text-muted">
              {snap.meta.freshnessLabel} {counts.included} indicators are inside the number. The others are shown below
              and left out, and each card says why.
            </p>
          </div>
        </section>

        <section>
          <div className="mb-3 flex flex-col gap-1">
            <h2 className="font-display text-3xl">Markets</h2>
            <p className="max-w-3xl text-sm text-muted">
              S&P 500, Nasdaq-100, Dow, and TSX are the desk. FTSE 100, Nikkei, and DAX are reference only. They are not in the rank.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
            {snap.quotes.map((quote) => (
              <div key={quote.id} className="min-w-0 bg-canvas p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xs tracking-widest text-faint uppercase">{quote.name}</p>
                  <p className="text-xs text-faint">{quote.ticker}</p>
                </div>
                {quote.status === "ok" ? (
                  <>
                    <p className="mt-3 text-2xl font-medium tracking-tight">{quote.price}</p>
                    <p className="mt-1 text-sm text-muted">
                      {quote.change ?? "—"}
                      {quote.reference ? " · reference" : ""}
                      {quote.currency && quote.currency !== "USD" ? ` · ${quote.currency}` : ""}
                    </p>
                  </>
                ) : (
                  <p className="mt-3 text-sm text-muted">{quote.reason ?? "Unavailable"}</p>
                )}
              </div>
            ))}
          </div>
          <div className="mt-4 grid gap-2 text-xs text-faint md:grid-cols-2">
            <p>Pulled {snap.meta.pulledAtLabel}. {snap.meta.sessionLabel}</p>
            <p>{snap.meta.historyLabel}</p>
          </div>
        </section>

        <section className="grid gap-4 border border-line p-5 md:grid-cols-[12rem_1fr] md:items-end">
          <div>
            <p className="text-xs tracking-widest text-faint uppercase">TSX with the S&P</p>
            <p className="mt-2 text-4xl font-medium tracking-tight">{snap.correlation.value ?? "—"}</p>
          </div>
          <div>
            <p className="text-sm text-ink">{correlationWords(snap.correlation.value)}</p>
            <p className="mt-2 text-sm text-muted">{snap.correlation.detail ?? "Correlation unavailable."}</p>
            <p className="mt-2 text-sm leading-relaxed text-muted">{snap.correlation.note}</p>
          </div>
        </section>

        {snap.meta.warnings.length > 0 ? (
          <section className="border border-line p-4">
            <p className="text-xs tracking-widest text-faint uppercase">Did not load</p>
            <p className="mt-1 text-sm text-muted">The rank uses whatever did load. These were left out this pull.</p>
            <ul className="mt-2 flex flex-col gap-1 text-sm text-muted">
              {snap.meta.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </section>
        ) : null}

        <nav className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Tab pressed={view === "readings"} onClick={() => setView("readings")}>
              Indicators
            </Tab>
            <Tab pressed={view === "episodes"} onClick={() => setView("episodes")}>
              Past bottoms
            </Tab>
            <Tab pressed={view === "decisions"} onClick={() => setView("decisions")}>
              How it's built
            </Tab>
          </div>
          {view === "readings" ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs tracking-widest text-faint uppercase">Trend cards</span>
              <Tab pressed={focus === "US"} onClick={() => setFocus("US")}>
                S&P 500 and QQQ
              </Tab>
              <Tab pressed={focus === "CA"} onClick={() => setFocus("CA")}>
                TSX
              </Tab>
            </div>
          ) : null}
        </nav>

        {view === "readings" ? <Readings snap={snap} focus={focus} /> : null}
        {view === "episodes" && episode ? (
          <Episodes
            episode={episode}
            episodes={snap.episodes}
            onPick={setEpisodeId}
          />
        ) : null}
        {view === "decisions" ? (
          <div className="flex flex-col gap-10">
            <Decisions />
            <Inquiry />
          </div>
        ) : null}

        <footer className="border-t border-line pt-6">
          <p className="max-w-3xl text-xs leading-relaxed text-faint">
            Information only. Not a recommendation to buy or sell. {snap.meta.sourceLabel} {snap.meta.storageLabel}
          </p>
        </footer>
      </main>
    </div>
  );
}

function Gauge({ snap }: { snap: Snapshot }) {
  const z = snap.gauge.z;
  const place = z == null ? 50 : Math.min(100, Math.max(0, ((z + 3) / 6) * 100));
  return (
    <div className="flex min-h-56 flex-col justify-between border border-line p-5">
      <p className="text-xs tracking-widest text-bronze uppercase">Washout rank</p>
      <p className="font-sans text-7xl leading-none font-medium tracking-tight">
        {snap.gauge.score == null ? "—" : snap.gauge.score.toFixed(0)}
        {snap.gauge.score == null ? null : <span className="text-2xl text-faint"> / 100</span>}
      </p>
      <div>
        <div className="relative h-px bg-line">
          <span className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-bronze" style={{ left: `${place}%` }} />
        </div>
        <div className="mt-2 flex justify-between text-xs text-faint">
          <span>Calmer</span>
          <span>Usual</span>
          <span>More washed out</span>
        </div>
        <p className="mt-3 text-sm">{snap.gauge.band}</p>
        <p className="mt-1 text-xs text-faint">
          {snap.gauge.sample > 0
            ? `${snap.gauge.sample.toLocaleString("en-CA")} days when every counted category had a reading${snap.gauge.asOf ? ` · ${snap.gauge.asOf}` : ""}`
            : "No overlapping history"}
        </p>
      </div>
    </div>
  );
}

function Inquiry() {
  const send = useServerFn(submitInquiry);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  return (
    <form
      className="flex flex-col gap-3 border border-line p-5"
      onSubmit={(event) => {
        event.preventDefault();
        setPending(true);
        setNote(null);
        void send({ data: { name, email, message } })
          .then(() => {
            setMessage("");
            setNote("Saved on this server. It was not emailed.");
          })
          .catch(() => setNote("That did not save. Check the fields and try again."))
          .finally(() => setPending(false));
      }}
    >
      <h2 className="font-display text-3xl">Ask about a reading</h2>
      <p className="max-w-2xl text-sm text-muted">
        Saved with the readings. It is not emailed, because no mailbox is connected.
      </p>
      <label className="text-xs text-faint">
        Name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          className="mt-1 min-h-11 w-full border border-line bg-canvas px-3 text-sm text-ink"
        />
      </label>
      <label className="text-xs text-faint">
        Email
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          className="mt-1 min-h-11 w-full border border-line bg-canvas px-3 text-sm text-ink"
        />
      </label>
      <label className="text-xs text-faint">
        Message
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          required
          minLength={4}
          className="mt-1 min-h-28 w-full border border-line bg-canvas px-3 py-2 text-sm text-ink"
        />
      </label>
      <button type="submit" disabled={pending} className="min-h-11 border border-bronze px-4 text-sm text-bronze disabled:opacity-50">
        {pending ? "Saving" : "Save question"}
      </button>
      {note ? <p className="text-sm text-muted">{note}</p> : null}
    </form>
  );
}

function Readings({ snap, focus }: { snap: Snapshot; focus: Focus }) {
  return (
    <div className="flex flex-col gap-12">
      {categories.map((category) => {
        const items = snap.readings.filter((reading) => {
          if (reading.categoryId !== category.id) return false;
          if (reading.scope === "shared") return true;
          if (category.id === "trend") return reading.scope === focus;
          return reading.scope === "US";
        });
        if (items.length === 0) return null;
        return (
          <section key={category.id} id={category.id} className="scroll-mt-6">
            <div className="border-b border-line pb-3">
              <p className="text-xs tracking-widest text-bronze">{category.index}</p>
              <h2 className="mt-1 font-display text-4xl">{category.name}</h2>
            </div>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">{category.blurb}</p>
            {category.id === "trend" ? (
              <p className="mt-2 text-sm text-faint">
                {focus === "US"
                  ? "US trend, drawdown, and volume. Switch to TSX for the Canadian index."
                  : "TSX only. US volatility, credit, and valuation stay in their own sections."}
              </p>
            ) : null}
            <div className="mt-5 grid gap-4">
              {items.map((reading) => (
                <Card key={reading.id} reading={reading} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Card({ reading }: { reading: Reading }) {
  return (
    <article className="flex flex-col gap-4 border border-line bg-canvas p-4 md:p-5">
      <div className="flex flex-wrap gap-2">
        <Chip>{statusLabel[reading.status]}</Chip>
        {reading.tier ? <Chip>{tierLabel[reading.tier]}</Chip> : null}
        <Chip>{reading.scoreLabel ? "Counted in the rank" : "Shown only"}</Chip>
      </div>
      <div>
        <h3 className="font-display text-3xl leading-none">{reading.name}</h3>
        {reading.headline ? (
          <p className="mt-3 text-4xl font-medium tracking-tight">{reading.headline}</p>
        ) : null}
        {reading.scoreLabel ? <p className="mt-2 text-sm text-bronze">{reading.scoreLabel}</p> : null}
        {reading.subhead ? <p className="mt-2 text-sm text-muted">{reading.subhead}</p> : null}
      </div>
      {reading.chart ? <IndicatorChart chart={reading.chart} /> : null}
      {reading.rows.length > 0 ? (
        <div>
          {reading.rows.map((row) => (
            <div key={row.label} className="border-t border-line py-2">
              <p className="text-xs text-faint">{row.label}</p>
              <p className="text-sm">{row.value}</p>
            </div>
          ))}
        </div>
      ) : null}
      {reading.recordedTable ? (
        <div>
          <p className="text-xs leading-relaxed text-faint">{reading.recordedCaption}</p>
          <div className="mt-2">
            {reading.recordedTable.map((row) => (
              <div key={row.name} className="flex items-baseline justify-between gap-4 border-t border-line py-1.5 text-sm">
                <span className="text-muted">{row.name}</span>
                <span>{row.value}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <p className="text-sm leading-relaxed text-muted">{reading.explanation}</p>
      {reading.context ? <p className="text-sm leading-relaxed text-ink">{reading.context}</p> : null}
      {reading.estimateReason ? <p className="text-xs leading-relaxed text-bronze">{reading.estimateReason}</p> : null}
      {reading.unavailableReason ? (
        <p className="text-xs leading-relaxed text-muted">{reading.unavailableReason}</p>
      ) : null}
      <p className="mt-auto text-xs text-faint">
        {reading.sourceLabel}
        {reading.asOfLabel ? ` · ${reading.asOfLabel}` : ""}
      </p>
    </article>
  );
}

function Episodes({
  episode,
  episodes,
  onPick,
}: {
  episode: Snapshot["episodes"][number];
  episodes: Snapshot["episodes"];
  onPick: (id: string) => void;
}) {
  return (
    <section className="flex flex-col gap-5">
      <div>
        <h2 className="font-display text-4xl">Past bottoms</h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">
          What the S&P 500 and the VIX did around three known US lows. Price is rebased to 100 at the peak, so the
          depth of the fall is comparable. These are pictures, not a rule, and today's rank is not drawn on them.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {episodes.map((item) => (
          <Tab key={item.id} pressed={item.id === episode.id} onClick={() => onPick(item.id)}>
            {item.name}
          </Tab>
        ))}
      </div>
      <div className="border border-line p-4 md:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-display text-3xl">{episode.name}</h3>
            <p className="mt-1 text-sm text-muted">
              Peak {episode.peak} · low {episode.bottom}
            </p>
          </div>
          <p className="text-xs text-faint">Bronze: S&P indexed to 100 at the peak. Muted: VIX.</p>
        </div>
        {episode.available ? (
          <div className="mt-4">
            <EpisodeChart points={episode.points} peakMark={episode.peakMark} bottomMark={episode.bottomMark} />
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted">{episode.reason}</p>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {episode.stats.map((stat) => (
            <div key={stat.label} className="border-t border-line pt-2">
              <p className="text-xs text-faint">{stat.label}</p>
              <p className="text-sm">{stat.value}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted">{episode.notes}</p>
      </div>
    </section>
  );
}

function Decisions() {
  return (
    <section>
      <h2 className="font-display text-4xl">How this number is built</h2>
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">
        Each indicator is placed against its own whole history, from 0 to 100, with 100 at the washed-out end.
        Indicators in a category are averaged. The categories that have history — breadth, sentiment, trend, and
        CNN — are then averaged with equal weight. The marker is how far that result sits from its own average,
        in standard deviations, out to 3. Volume is left out until a capitulation cutoff is set. CAPE and the AAII
        survey are left out because Yahoo does not publish them.
      </p>
      <div className="mt-8 border-t border-line">
        <p className="pt-4 text-xs tracking-widest text-faint uppercase">Choices on record</p>
        {openDecisions.map((item) => (
          <div key={item.id + item.title} className="grid gap-2 border-b border-line py-4 md:grid-cols-[7rem_1fr]">
            <p className="text-sm text-bronze">{item.open ? "Open" : item.id}</p>
            <div>
              <p className="text-sm font-medium">{item.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">{item.effect}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center border border-line px-2 py-1 text-xs tracking-wide text-muted">
      {children}
    </span>
  );
}

function Tab({
  children,
  pressed,
  onClick,
}: {
  children: ReactNode;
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
          ? "min-h-11 border border-ink bg-ink px-3 text-sm text-canvas"
          : "min-h-11 border border-line px-3 text-sm text-ink"
      }
    >
      {children}
    </button>
  );
}
