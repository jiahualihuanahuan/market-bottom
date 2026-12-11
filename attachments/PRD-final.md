# Market Bottom Indicator — Final Requirements (PRD v1.0)

| Field | Value |
| --- | --- |
| Product | Market Bottom Indicator |
| Version | v1.0 (consolidated final requirements) |
| Date | December 11, 2026 (America/Toronto) |
| Owner / decision maker | Jenny |
| Status | Requirements only. Nothing is built, and no data-pull job is scheduled. |
| Supersedes | PRD v0.1, v0.2 (yfinance as primary source; external sources TBD), v0.3 (Social Media Sentiment + FR-10 noise filtering) |

---

## 1. Purpose and scope

**Goal.** Give Jenny a single dashboard that:
1. explains the known methods for detecting a market bottom, in plain language;
2. shows the current reading of each indicator, with historical context;
3. scores how close the market is to a bottom on a simple scale, shown as a composite gauge.

**Markets.**
- **Primary:** US equities (S&P 500, Nasdaq/QQQ, Dow).
- **Secondary:** other markets, starting with Canada (TSX), shown with their correlation to the US market (FR-7). Which other secondary markets are included is **D12**.

**Delivery.** Jenny's plan does not include building or hosting apps. A Market Bottom Indicator **Page** was offered instead and is still waiting on her yes. Hosting and port stay **open under D6**. This document describes requirements only and does not decide delivery.

**Constraints (standing).**
- Free data and free features only. No paid data, paid plans or charges.
- No assumptions on undecided rules: every undecided choice is listed in Section 13 as an open decision.
- No LAN IP addresses, passwords, tokens or other secrets in this document or in the app's config files committed to a repository.
- The look and feel follows Jenny's Northyard style (Section 8).
- Configurable mappings (tickers, thresholds, weights, sources) live in **one editable mapping/config file** that Jenny maintains herself, not hardcoded in code. The code is well documented.
- Informational only. It is not trading advice, and it places no trades and touches no brokerage account.

---

## 2. Version history and merge record

| Version | What changed | How it is merged into v1.0 |
| --- | --- | --- |
| v0.1 | Initial PRD: six categories, with CNN Fear & Greed as the sixth; US primary, other markets secondary; indicator cards; composite gauge; estimate labels; FR-1 to FR-9; NFRs; out of scope; open decisions D1–D6. | Base content: Sections 3–9 and 13 (D1–D6). FR and NFR numbering follows v0.1. |
| v0.2 | yfinance made the **primary source** for index levels, stocks, VIX/VIX3M, options volume and open interest, ^TNX, volume, moving averages, drawdowns and correlations. CNN Fear & Greed, high-yield spreads, AAII, CAPE and breadth (D1) marked **External/TBD**; their cards show "Source not configured" and they are excluded from the composite. Instruction: do not remove or resolve the open decisions; keep all other requirements unchanged. | Applied in place: FR-1, Section 4 and Section 10. D1–D6 kept open. |
| v0.3 | Added a **Social Media Sentiment** indicator (external, source TBD), an FR-1 external-dependency item, and **FR-10 noise filtering**. Instruction: keep all existing content unchanged. | Applied in place: Section 4.3, FR-1 and FR-10. Everything else unchanged. |
| v1.0 | Consolidation, plus new sections on Data Sources, Data Storage and Automation, appendices (CNN F&G definition and Dec 11 reading, Tier 1–3 ranking), and new open decisions D7 onward. | This document. |

---

## 3. Users and use cases

- **Primary user:** Jenny, checking how stressed the market is and whether conditions look like a bottom.
- **Use cases**
  - UC-1: Open the dashboard and see the composite bottom gauge, the market header strip and every indicator card.
  - UC-2: Read the plain-language explanation of a method and see its historical context (percentile, past extremes).
  - UC-3: Tell at a glance which readings are live, delayed, stale, estimated or unavailable.
  - UC-4: Switch between the US primary view and a secondary market view (e.g., TSX), including its correlation with the US market.
  - UC-5: Review how the composite behaved around past bottoms (backtest view, FR-8).

---

## 4. Indicator categories

### 4.1 The six categories (v0.1; CNN Fear & Greed is the sixth)

Each indicator has a card with: current value, historical context, a one-paragraph plain-language explanation, source, as-of time, and estimate/freshness labels.

| # | Category | Indicators included | Source status |
| --- | --- | --- | --- |
| 1 | **Breadth** | Advance-decline line; new highs / new lows; breadth thrusts; % of stocks above their moving averages | External/TBD, source per **D1** |
| 2 | **Sentiment** | VIX level; VIX term structure (VIX / VIX3M); put-call ratio (options volume and open interest); AAII bull-bear spread (retail survey) | VIX, VIX3M and options volume/OI via yfinance. AAII External/TBD |
| 3 | **Valuation** | CAPE / Shiller P/E; earnings yield vs bond yield (Fed model) | ^TNX via yfinance for the bond yield. CAPE External/TBD. Earnings-yield source **D13** |
| 4 | **Credit** | High-yield (junk) credit spreads | External/TBD |
| 5 | **Trend, drawdown and volume** | Moving-average signals (price vs 50/200-day, MA alignment); drawdown from peak and from the 200-day MA; volume spikes and capitulation patterns | yfinance price/volume history |
| 6 | **CNN Fear & Greed Index** | Index level 0–100 and its 7 components (Appendix A) | External/TBD. Whether it counts in the composite: **D5** |

*Category 5 groups the trend/drawdown and volume/capitulation indicators so that the list has six categories with CNN Fear & Greed as the sixth.*

### 4.2 CNN Fear & Greed (summary; full definition and Dec 11, 2026 reading in Appendix A)

A 0–100 sentiment index published by CNN. 0 is extreme fear and 100 is extreme greed. It averages **7 components with equal weight**. For bottom detection, extreme-fear readings are the relevant signal. On Dec 11, 2026 it read **24 (Extreme Fear)**. Source: External/TBD.

### 4.3 Social Media Sentiment (added in v0.3)

| Field | Requirement |
| --- | --- |
| Indicator | Social Media Sentiment: the mood of posts about the market on social platforms (e.g., share of bearish vs bullish posts, or a normalized sentiment score). |
| Category | Which category it belongs to (e.g., Sentiment) is **D14**. |
| Source | **External, source TBD.** Free sources only. |
| Noise filtering | Subject to **FR-10** (Section 6). The noise-filtering rules themselves are **D11**. |
| Fallback | Until a source is configured, the card shows "Source not configured" and the indicator is excluded from the composite. |
| Tier | The Tier 1–3 ranking places "crypto and meme-stock sentiment" in Tier 3 (Appendix B). Whether Social Media Sentiment is scored or shown for information only is part of **D14**. |

### 4.4 Header strip (market snapshot)

The header strip shows the market snapshot: level and daily move for the **S&P 500, Nasdaq (QQQ), Dow and TSX** (FR-6). The source is yfinance (`^GSPC`, `QQQ`, `^DJI`, `^GSPTSE`; `^IXIC` for the Nasdaq Composite as an option in the mapping file).

---

## 5. Scoring and composite gauge

- **Method (FR-5):** each indicator gets a **percentile sub-score** against its own history. Sub-scores are **averaged into category scores**, and category scores are **combined into a weighted composite**.
- The **composite bottom gauge** sits at the top of the dashboard and shows the composite score with its gauge band.
- **Category weights are not decided: D2.** **Gauge bands (the score ranges and labels on the gauge) are not decided: D3.** **The percentile history window is not decided: D4.** **Whether CNN Fear & Greed counts in the composite is not decided: D5.** No default values are assumed. Once decided, these values live in the editable mapping file.
- Indicators whose source is not configured or that are unavailable are left out of the composite, and the gauge states how many indicators it is based on. Whether category weights are re-normalized when a category has no available indicator follows from D2 and is not assumed here.
- Estimated inputs stay labeled "Estimated" in the sub-score and the composite (FR-4).

---

## 6. Functional requirements

FR-1 to FR-9 follow the v0.1 numbering. FR-10 was added in v0.3. FR-11 onward are additional requirements from v1.0.

| ID | Requirement |
| --- | --- |
| **FR-1** | **Data sources.** Pull current readings for every indicator. **yfinance is the primary source (v0.2)** for index levels, stocks, VIX/VIX3M, options volume and open interest, ^TNX, volume, moving averages, drawdowns and correlations. **External dependencies (v0.2 / v0.3):** CNN Fear & Greed, high-yield (junk) credit spreads, AAII, CAPE and breadth (D1) are External/TBD, and Social Media Sentiment is external, source TBD. Their cards show **"Source not configured"** and they are **excluded from the composite** until a source is chosen. |
| FR-2 | **Refresh frequency.** Data is refreshed on a schedule (Section 12). A refresh completes in under 5 minutes (NFR-2). The exact schedule and intervals are **D10**. |
| FR-3 | **Indicator card.** One card per indicator showing current value, historical context, a one-paragraph plain-language explanation of the method, source, as-of time, and estimate/freshness labels. |
| FR-4 | **Estimates labeled.** Any value that is estimated, proxied or derived instead of directly sourced is labeled **"Estimated"**. |
| FR-5 | **Scoring.** Percentile sub-scores are averaged into category scores, then combined into a weighted composite, shown on the composite gauge (Section 5; weights D2, bands D3, window D4, F&G inclusion D5). |
| FR-6 | **Header strip.** Show S&P 500, Nasdaq/QQQ, Dow and TSX levels and daily moves. |
| FR-7 | **Secondary markets with correlation.** Show secondary markets (TSX first) with their correlation to the US primary market, computed from yfinance price history. Which markets: **D12**. The correlation window follows the percentile history window (D4) unless Jenny decides otherwise. |
| FR-8 | **Backtest.** Show how indicators and the composite behaved around past market bottoms, using stored history (Section 11). |
| FR-9 | **Disclaimer.** The dashboard shows "信息整理，不是买卖建议". |
| **FR-10** | **Social sentiment noise filtering (v0.3).** Social Media Sentiment is filtered for noise before scoring, e.g., removing bots, spam, duplicates, off-topic or promotional posts and low-engagement noise. The exact rules are **D11**. The filter settings live in the editable mapping file. |
| FR-11 | **Freshness labels.** Every reading shows its as-of time and a freshness state (e.g., fresh / delayed / stale). The staleness thresholds are **D10**. |
| FR-12 | **Unavailable sources.** An indicator whose configured source cannot be fetched shows "Unavailable" with the reason and is excluded from the composite. The last good value may be shown only if labeled with its as-of time and stale state. |
| FR-13 | **History.** Store daily readings so historical context, percentiles, correlations, composite history and backtests can be shown (Section 11). |
| FR-14 | **Configuration.** Tickers, sources, thresholds, category weights, gauge bands, the percentile window, staleness thresholds and noise-filter settings are read from one editable mapping file. |

---

## 7. Non-functional requirements

NFR-1 to NFR-6 are the v0.1 NFRs. NFR-7 onward are additional requirements from v1.0.

| ID | Requirement |
| --- | --- |
| NFR-1 | **Page load under 2 s.** The dashboard loads in under 2 seconds. It loads from stored data, not by calling external sources on every page view. |
| NFR-2 | **Refresh under 5 min.** A data refresh completes in under 5 minutes. |
| NFR-3 | **Offline tolerance.** If a source or the network is unavailable, the dashboard still shows the last stored data, clearly labeled with its as-of time and freshness state. |
| NFR-4 | **Northyard style.** The presentation follows Jenny's Northyard app (Section 8). |
| NFR-5 | **Free data only.** Only free data sources and free features/services. No paid APIs or plans. |
| NFR-6 | **No LAN IP.** No LAN IP addresses appear in the repository, the document or committed config. |
| NFR-7 | **Transparency.** Every value shows its source, as-of time, and whether it is estimated. |
| NFR-8 | **Robustness.** A failure in one source must not break the dashboard. Other indicators keep showing, and the failed one is labeled. |
| NFR-9 | **Rate-limit friendliness.** Data pulls are cached and batched, and scheduled jobs respect source limits (Section 12). |
| NFR-10 | **Configurability.** Mappings and rules are editable by Jenny without code changes. |
| NFR-11 | **Documentation.** Code and jobs are well documented. |
| NFR-12 | **Security.** No passwords, tokens or other secrets in the repository or this document. No brokerage connections. |
| NFR-13 | **Responsive layout.** Usable on desktop and mobile. |
| NFR-14 | **Data integrity.** Writes are idempotent, so re-running a job never duplicates rows (Section 11). |
| NFR-15 | **Recoverability.** Data can be backed up and restored (Section 11, D9). |

---

## 8. Presentation (Northyard style)

Per Jenny's standing preference and NFR-4, the app uses a presentation similar to her Northyard app (reference: `/workspace/design/northyard-style.md` and `northyard-tokens.css`):
- Warm paper/ink palette in light mode (canvas `#f3efe7`, ink `#1a1916`) and charcoal canvas in dark mode (`#12110f`). Bronze accent (`#8c6742` light / `#c4a27a` dark). Hairline borders (`#d8d0c4` / `#2e2b27`).
- Cormorant Garamond for titles, Outfit for UI and body (Noto Serif SC / Noto Sans SC for Chinese). Dark theme by default, as in Northyard.
- Square controls, hairline section rules, tabular numerals for figures. Chart colors come from the tokens.
- Layout: composite gauge at top, header strip of index levels, then a grid of indicator cards grouped by category. Estimate, freshness and "Source not configured" labels are shown as small square on-token chips.
- Status colors beyond the Northyard palette (e.g., for gauge bands) are not decided: **D15**.

---

## 9. Out of scope

- Building, hosting or deploying the app. Delivery is pending D6 and the Page offer.
- Placing trades, connecting to brokerage accounts, or issuing buy/sell instructions.
- Paid data sources, paid APIs or paid hosting features.
- Price prediction or guaranteed bottom timing.
- Registering accounts on external data sites on Jenny's behalf.

---

## 10. Data Sources (new in v1.0)

### 10.1 Principles

- **yfinance is the primary source (v0.2)** for index levels, stocks, VIX/VIX3M, options volume and open interest, ^TNX, volume, moving averages, drawdowns and correlations. It is a free, **unofficial** Python library that reads Yahoo Finance endpoints. It needs no API key, but Yahoo can change or throttle those endpoints without notice. So:
  - pin the library version and log the version used for each pull;
  - batch requests (e.g., one download for several tickers) and cache results;
  - retry with backoff (Section 12.4), and treat empty or partial responses as failures, not as zero values;
  - validate each value (non-null, plausible range, correct trading date) before storing it.
- **Free data only** (NFR-5). Any external source must be free. Sources that need an account, an API key or payment are Jenny's decision, and no account is registered for her.
- **Fallback (v0.2).** If a source is TBD or not configured, the indicator's card shows **"Source not configured"** and the indicator is **excluded from the composite**. If a configured source fails, FR-12 applies. A proxy may be used only if Jenny approves it, and it is labeled **"Estimated"** (FR-4).
- **Tickers** below are the standard Yahoo Finance symbols. Confirm each one returns data when implementation starts. All tickers live in the editable mapping file.

### 10.2 Source table by indicator

"History depth" is the minimum history needed to compute meaningful percentiles or compare with past extremes. The exact percentile window is **D4**.

| Indicator | Source | Ticker(s) / fields | Frequency | History depth needed | Status |
| --- | --- | --- | --- | --- | --- |
| Header: S&P 500 | yfinance | `^GSPC`: Open, High, Low, Close, Volume | Intraday + EOD | 1+ year (for context) | Primary |
| Header: Nasdaq Composite | yfinance | `^IXIC`: OHLC, Volume | Intraday + EOD | 1+ year | Primary (optional alongside QQQ) |
| Header: Nasdaq-100 (QQQ) | yfinance | `QQQ`: OHLC, Volume, Adj Close | Intraday + EOD | 1+ year | Primary |
| Header: Dow | yfinance | `^DJI`: OHLC, Volume | Intraday + EOD | 1+ year | Primary |
| Header: TSX (secondary) | yfinance | `^GSPTSE`: OHLC, Volume | EOD (intraday optional) | 1+ year | Primary |
| Other secondary markets | yfinance | e.g., `^FTSE`, `^N225`, `^GDAXI`, `000001.SS`, `^HSI` (candidates only) | EOD | 1+ year | Which markets: **D12** |
| Secondary-market correlation (FR-7) | yfinance (computed) | Daily returns of the secondary index (e.g., `^GSPTSE`) vs `^GSPC` | EOD | Window per D4 | Primary (computed) |
| VIX level | yfinance | `^VIX`: OHLC, Close | Intraday + EOD | 10+ years (covers 2008, 2020) | Primary |
| VIX term structure | yfinance | `^VIX`, `^VIX3M`: Close; ratio VIX/VIX3M | EOD (intraday optional) | 10+ years (`^VIX3M` history may be shorter; check) | Primary |
| Put-call ratio | yfinance option chains | `SPY` / `QQQ` / `^SPX` chains: put vs call `volume` and `openInterest`, `contractSymbol`, expiry | EOD snapshot (chains show current day only) | Needs daily snapshots accumulated over time; no free chain history | Primary (v0.2: options volume and OI via yfinance). History builds up from the first snapshot |
| AAII bull-bear spread (retail survey) | External | Bull %, Bear %, Neutral %, spread | Weekly | 10+ years | **External/TBD** (v0.2) |
| CNN Fear & Greed | External | Index 0–100, 7 component values | Daily | Several years | **External/TBD** (v0.2). The CNN feed could not be fetched from the box |
| CAPE / Shiller P/E | External | CAPE value | Monthly | 20+ years | **External/TBD** (v0.2) |
| Earnings yield vs bond yield (Fed model) | yfinance for bond yield; earnings-yield source not decided | `^TNX` (10-year Treasury yield, quoted in %); index earnings yield | Daily (yield), earnings per reporting cycle | 10+ years | Bond yield: primary. Earnings yield: **D13** |
| High-yield (junk) credit spreads | External | HY option-adjusted spread (e.g., ICE BofA US HY OAS) | Daily | 10+ years | **External/TBD** (v0.2) |
| Breadth: advance-decline line, new highs/lows, breadth thrusts, % above MAs | External | Advances, declines, new highs, new lows, % above 50/200-day MA | Daily | 5–10+ years | **External/TBD**, source per **D1** |
| Moving-average signals | yfinance (computed) | `^GSPC` / `QQQ` / `^GSPTSE` Close; 50-day and 200-day MA | EOD | 10+ years (needs 200 trading days before first MA) | Primary (computed) |
| Drawdown from peak / from 200-day MA | yfinance (computed) | Close vs rolling all-time / 52-week high; Close vs 200-day MA | EOD | Full available history | Primary (computed) |
| Volume / capitulation | yfinance (computed) | Volume, Close; volume vs its average; down-day volume | EOD | 10+ years | Primary (computed) |
| Social Media Sentiment | External | Post counts, bullish/bearish share or sentiment score, after noise filtering | TBD (intraday to daily) | Enough to compute percentiles (e.g., 1+ year) | **External, TBD** (v0.3) |

### 10.3 External sources still TBD (kept open)

CNN Fear & Greed, high-yield spreads, AAII, CAPE, breadth (per D1), and Social Media Sentiment (v0.3). These stay open as recorded in v0.2/v0.3. This document does not choose sources for them.

---

## 11. Data Storage (new in v1.0)

### 11.1 Requirements

| ID | Requirement |
| --- | --- |
| DS-1 | **Raw daily snapshots.** Store every fetched raw value per indicator, ticker and trading date, with fetch time and source, so readings can be recomputed or audited. |
| DS-2 | **Intraday snapshots** (if intraday refresh is enabled, D10/D8): store timestamped intraday values separately from official EOD values. |
| DS-3 | **Computed sub-scores.** Store each indicator's percentile sub-score and each category score per date, with the scoring-rule version used. |
| DS-4 | **Composite history.** Store the composite score per date, the number of indicators included, and which ones were excluded and why. |
| DS-5 | **Source and freshness metadata.** Store source name, source status (ok / failed / not configured), last successful fetch, as-of time and freshness state. |
| DS-6 | **Estimate flags.** Store whether each value is estimated or proxied, and why. |
| DS-7 | **Backtest history.** Store historical indicator values and composite scores for past bottom episodes (FR-8). |
| DS-8 | **Job logs.** Store each scheduled run: job name, start/end time, status, rows written, errors. |
| DS-9 | **Idempotent upserts.** Each table has a natural unique key (e.g., indicator + ticker + trading date + snapshot type). Re-running a job updates the existing row instead of inserting a duplicate. |
| DS-10 | **Retention.** How long raw, intraday, computed and log data are kept: **D9**. Data must at least cover the percentile window (D4) and backtests. |
| DS-11 | **Backups.** Backup frequency, location and restore test: **D9**. |
| DS-12 | **Config separation.** Tickers, sources, thresholds and weights stay in the editable mapping file, not in the database schema or code. |
| DS-13 | **No secrets.** Connection details, if any, come from environment variables, never from committed files. |

### 11.2 Recommended option — Proposed — pending Jenny's decision (D7)

**Proposed — pending Jenny's decision:** a single local **SQLite** database file on the machine that runs the dashboard. Reasons: free, no server to run, easy to back up (copy the file), enough for one user and daily data volumes, and readable with standard tools. Alternatives for Jenny to consider: flat CSV/Parquet files, or an existing database engine already on her homelab. Nothing is chosen here.

### 11.3 Schema outline (Proposed, for SQLite)

| Table | Key columns | Notes |
| --- | --- | --- |
| `source` | `source_id`, `name`, `kind` (yfinance / external / computed), `status` (configured / not_configured), `notes` | One row per data source |
| `indicator` | `indicator_id`, `name`, `category`, `market`, `source_id`, `tier`, `is_scored` | Indicator catalogue; tier from Appendix B |
| `raw_snapshot` | `indicator_id`, `ticker`, `trading_date`, `snapshot_type` (intraday / eod), `observed_at`, `field`, `value`, `source_id`, `fetched_at`, `fetch_status` | Unique: (`indicator_id`, `ticker`, `trading_date`, `snapshot_type`, `observed_at`, `field`) |
| `indicator_reading` | `indicator_id`, `market`, `trading_date`, `value`, `percentile`, `is_estimated`, `estimate_reason`, `freshness_state`, `as_of`, `rule_version` | Unique: (`indicator_id`, `market`, `trading_date`) |
| `sub_score` | `indicator_id`, `market`, `trading_date`, `score`, `included_in_composite`, `exclusion_reason`, `rule_version` | Unique: (`indicator_id`, `market`, `trading_date`, `rule_version`) |
| `category_score` | `category`, `market`, `trading_date`, `score`, `n_included`, `rule_version` | Average of indicator percentile sub-scores (FR-5) |
| `composite_score` | `market`, `trading_date`, `score`, `band`, `n_included`, `n_total`, `excluded_list`, `rule_version`, `computed_at` | Weighted combination of category scores; weights per D2, band per D3 |
| `correlation` | `market`, `benchmark_market`, `trading_date`, `window`, `value` | Secondary-market correlation (FR-7) |
| `freshness_status` | `indicator_id`, `last_success_at`, `last_attempt_at`, `as_of`, `state` (fresh / delayed / stale / unavailable / not_configured), `last_error` | Current state per indicator |
| `backtest_episode` | `episode_id`, `market`, `peak_date`, `bottom_date`, `notes` | Past bottom episodes (FR-8) |
| `backtest_result` | `episode_id`, `indicator_id`, `trading_date`, `value`, `sub_score`, `composite_score`, `rule_version` | History around each episode |
| `job_run` | `run_id`, `job_name`, `started_at`, `finished_at`, `status`, `rows_written`, `error_message`, `library_versions` | Scheduler log (DS-8) |

---

## 12. Automation / Scheduled Data Pulls (new in v1.0)

Requirements only. **No cron job or scheduler is created by this document.**

### 12.1 Job list

| Job | Purpose | When (America/Toronto) | Depends on |
| --- | --- | --- | --- |
| J1 Intraday refresh | Refresh header strip and fast-moving indicators (VIX, indices) during US market hours (9:30–16:00 ET, same as Toronto time) | Every N minutes during market hours; N = **D10** | FR-2 |
| J2 End-of-day close capture | Store official closing values for US indices, VIX, VIX3M, ^TNX, and **TSX** (^GSPTSE), plus option-chain volume/OI snapshots | After 16:00, with a buffer for late data; buffer = **D10** | |
| J3 Weekly external sources | Pull weekly sources once configured (e.g., AAII, published weekly) | Day/time = **D10**, after publication | External source TBD |
| J4 Monthly external sources | Pull monthly sources once configured (e.g., CAPE) | Day/time = **D10** | External source TBD |
| J5 History backfill | One-off / on-demand load of historical data for percentiles, correlations and backtests | Manual or first run | Window per D4 |
| J6 Recompute scores | Compute readings, percentiles, correlations, sub-scores, category scores and composite from stored raw data | After J2 (and after J1 if intraday scores are shown) | D2, D4, D5 |
| J7 Health check | Check job runs, source status and staleness; update freshness labels | Periodically, interval = **D10** | D6 for alerts |

### 12.2 Example crontab lines — EXAMPLES ONLY

These illustrate timing in America/Toronto. They are **not** a decision on schedule, frequency or scheduler, and the script names are placeholders.

```cron
# EXAMPLES ONLY — America/Toronto. Not installed.
CRON_TZ=America/Toronto

# J1 intraday refresh, example every 15 min, 09:30–16:00, Mon–Fri
# */15 9-15 * * 1-5   /path/to/jobs/intraday_refresh.sh
# 0,15,30,45 16 * * 1-5  /path/to/jobs/intraday_refresh.sh   (example only; stop at close)

# J2 end-of-day close capture, example 16:30 Mon–Fri (incl. TSX)
# 30 16 * * 1-5      /path/to/jobs/eod_close_capture.sh

# J6 recompute scores, example 16:45 Mon–Fri
# 45 16 * * 1-5      /path/to/jobs/recompute_scores.sh

# J3 weekly external sources, example Saturday 09:00
# 0 9 * * 6          /path/to/jobs/weekly_external.sh

# J4 monthly external sources, example 1st of month 09:00
# 0 9 1 * *          /path/to/jobs/monthly_external.sh

# J7 health check, example hourly
# 5 * * * *          /path/to/jobs/health_check.sh

# J5 history backfill: run manually, not scheduled
```

### 12.3 Scheduler choice — Proposed — pending Jenny's decision (D8)

**Proposed — pending Jenny's decision:** options are (a) host **cron**, (b) **systemd timers**, or (c) a scheduler inside a **Docker** container (e.g., the dashboard's own container or a sidecar). Market Desk on Jenny's homelab already runs in Docker with a configurable daily refresh, which is one precedent for (c). Where the jobs run, and whether they run on the homelab, is tied to **D6**.

### 12.4 Reliability requirements

| ID | Requirement |
| --- | --- |
| AU-1 | **Retry / backoff.** A failed fetch is retried a limited number of times with increasing delays. Retry count and delays: **D10**. After the last retry, keep the previous good value, mark the source failed, and log it. |
| AU-2 | **Holiday / weekend handling.** Jobs check the exchange calendar (NYSE for US, TSX for Canada). On closed days they skip fetching and do not mark data stale just because the market was closed. Early-close days are handled by the same calendar. |
| AU-3 | **Idempotency.** Every job can be re-run safely; writes use upserts on natural keys (DS-9). A lock prevents the same job from running twice at once. |
| AU-4 | **Logging.** Each run writes to `job_run` (DS-8) and a log file, including source, rows written, duration and errors. Logs rotate so they cannot fill the disk. No secrets in logs. |
| AU-5 | **Failure alerts.** Repeated failures or stale data raise an alert. Whether alerts are wanted and which channel is used are part of **D6**. No email is sent unless Jenny asks for it. |
| AU-6 | **Staleness thresholds → freshness labels.** Each indicator has a staleness threshold by source frequency (intraday, daily, weekly, monthly). Passing it changes the freshness label (FR-11). Thresholds: **D10**. |
| AU-7 | **Rate limits.** Jobs batch requests, space out calls and cache results to avoid throttling by yfinance or external sites. |
| AU-8 | **Time zone.** All schedules and stored timestamps use or record America/Toronto. Source timestamps in other zones are converted. |
| AU-9 | **Manual run.** Each job can be run by hand for a given date, for backfill or repair. |
| AU-10 | **Refresh duration.** Each refresh run completes in under 5 minutes (NFR-2). |

---

## 13. Open decisions (all unresolved)

### 13.1 From v0.1 (D1–D6, kept open, not resolved)

| ID | Decision | Status |
| --- | --- | --- |
| D1 | Breadth data source. | Open |
| D2 | Category weights. | Open |
| D3 | Gauge bands. | Open |
| D4 | Percentile history window. | Open |
| D5 | Whether CNN Fear & Greed counts in the composite. | Open |
| D6 | Hosting, port and alerts. | Open |

### 13.2 New in v1.0 (D7 onward)

| ID | Decision |
| --- | --- |
| D7 | Data storage engine: SQLite file (Proposed) vs flat files vs another existing engine; and where the data file lives. |
| D8 | Scheduler: cron vs systemd timers vs Docker-based scheduling (Proposed: none chosen). |
| D9 | Retention periods and backup policy (frequency, location, restore test) for raw, intraday, computed and log data. |
| D10 | Schedules and thresholds: intraday refresh interval, EOD buffer after 16:00, weekly/monthly pull times, health-check interval, retry count/backoff, and staleness thresholds per source frequency. |
| D11 | Noise-filtering rules for Social Media Sentiment (FR-10): which filters, thresholds and minimum sample sizes. |
| D12 | Which secondary markets besides TSX are included, and which indicators are computed for them. |
| D13 | Earnings-yield source for the Fed model (earnings yield vs bond yield). |
| D14 | Which category Social Media Sentiment belongs to, and whether it is scored or shown for information only. |
| D15 | Status/gauge-band colors beyond the Northyard palette. |

*Merged into D1–D6: the earlier "failure alerts" item is part of D6 (alerts), and scoring weights are D2. Dropped: the earlier put-call source item, because v0.2 makes yfinance (options volume and open interest) the primary source for it.*

---

## Appendix A — CNN Fear & Greed Index (from the call; component definitions from general knowledge)

**What it is.** A daily 0–100 gauge of US stock-market sentiment published by CNN. Low values mean fear and high values mean greed. Standard bands: 0–25 extreme fear, 25–45 fear, 45–55 neutral, 55–75 greed, 75–100 extreme greed. Extreme fear often appears near market lows, which is why it is used as a bottom indicator, but it does not time bottoms exactly.

**Components (7, equally weighted).** Each is compared with its own recent history and normalized to 0–100:

1. **Stock price momentum:** S&P 500 vs its 125-day moving average.
2. **Stock price strength:** number of NYSE stocks at 52-week highs vs 52-week lows.
3. **Stock price breadth:** volume in advancing vs declining NYSE stocks (McClellan Volume Summation Index).
4. **Put and call options:** 5-day average put/call ratio.
5. **Market volatility:** VIX vs its 50-day moving average.
6. **Safe-haven demand:** difference in 20-day returns of stocks vs Treasuries.
7. **Junk bond demand:** spread between yields on junk bonds and investment-grade bonds.

**Reading on Dec 11, 2026: 24 — Extreme Fear.**

| Component | Value |
| --- | --- |
| Momentum | 1.6 |
| Strength | 30.8 |
| Breadth | 57.4 |
| Put/call | 18.8 |
| VIX | 50 |
| Junk bonds | 5.4 |
| Safe haven | 4.6 |

The components are equally weighted. Source of the reading: aggregator sites, because the CNN feed could not be fetched.

**Status in this PRD.** External/TBD (v0.2). Whether it counts in the composite is **D5**.

## Appendix B — Indicator ranking, Tiers 1–3 (from the call)

All one-line verdicts are **from general knowledge**.

| Tier | Indicator | One-line verdict (from general knowledge) |
| --- | --- | --- |
| Tier 1 | High-yield credit spreads | Sharp spread widening marks credit stress that often peaks near equity lows. |
| Tier 1 | VIX term structure (backwardation) | VIX above VIX3M signals acute panic, a classic washout sign. |
| Tier 1 | Breadth thrusts and new-lows contraction | New lows shrinking while the index falls, or a breadth thrust, often confirms a bottom. |
| Tier 1 | Capitulation volume | Extreme down-volume spikes often mark forced selling near lows. |
| Tier 1 | Fed-pivot candidate | Markets positioning for a Fed easing turn can support a bottom. |
| Tier 2 | VIX level | High VIX shows fear, but spikes can come before the final low. |
| Tier 2 | Put-call ratio | Elevated put buying shows hedging and fear; noisy day to day. |
| Tier 2 | Drawdown from the 200-day MA | Large gaps below the 200-day MA mark stretched sell-offs. |
| Tier 2 | Fed model (earnings yield vs bond yield) | Useful valuation context, but slow-moving and distorted by rate regimes. |
| Tier 2 | F&G composite (CNN Fear & Greed) | Good summary of fear; extreme fear often clusters near lows but can persist. |
| Tier 2 | MA alignment (50/200-day) | Trend confirmation; bottoms are usually confirmed after price reclaims key MAs. |
| Tier 2 | % of stocks above their MAs | Breadth confirmation; washouts show very low readings. |
| Tier 2 | Insider buying | Insiders buying heavily can signal undervaluation, with a lag. |
| Tier 2 | Copper/gold ratio | Risk-appetite proxy; weak as a standalone timing tool. |
| Tier 2 | Yield curve | Macro/recession context, not a precise bottom signal. |
| Tier 3 | AAII | Contrarian retail sentiment; noisy week to week. |
| Tier 3 | CAPE | Long-term valuation; poor short-term timing. |
| Tier 3 | Margin debt | Leverage context; lags. |
| Tier 3 | Standalone F&G components | Individually noisier than the composite. |
| Tier 3 | Crypto and meme-stock sentiment | Speculative-sentiment gauge; loosely tied to equity bottoms. |

## Appendix C — Glossary

- **CAPE:** cyclically adjusted price-to-earnings ratio (Shiller P/E).
- **Fed model:** comparison of the stock market's earnings yield with the 10-year Treasury yield.
- **Breadth:** how many stocks participate in a move (advances vs declines, new highs vs lows).
- **Backwardation:** here, short-term VIX trading above 3-month VIX, a sign of acute fear.
- **Capitulation:** a sharp sell-off on very high volume, often seen near lows.
- **Freshness label:** shows whether a reading is current, delayed or stale.

## Appendix D — Remaining open points

1. **Category 5 grouping.** The six categories are confirmed with CNN Fear & Greed as the sixth. Trend/drawdown and volume/capitulation are grouped together as category 5 so the count works out; the original v0.1 grouping of those indicators was not restated.
2. **Gauge-band meaning.** D3 is "gauge bands". This document reads it as the score ranges and labels shown on the composite gauge.

---

信息整理，不是买卖建议
