# ALFA PAPER · GitHub Pages

Read-only, public dashboard migrated from the ALFA PAPER ChatGPT Site source commit `90a310a002e2cc41f40a00f676ffe5e0e25eec02`. The dashboard reads only the public `yule4kamamchur-ai/ALFA` `alfa-runtime` branch at `state/multi_scanner_state.json`. It has no order, account, messaging, ingestion, credential or write routes. No runtime snapshots, secrets, private memory or BZU data are committed here.

## Publishing
In repository Settings → Pages, choose Deploy from a branch → `main` → `/ (root)` → Save. No build step is required. The existing ChatGPT Site is retained as a fallback until the GitHub Pages dashboard is verified.

## Data and freshness
`pages-reader.js` applies the original read-only allowlist projection in the browser. It probes the fixed public ALFA Raw branch path with a 15-second cache window; when the last verified generation approaches 110 seconds old, it compares an alternate Raw branch spelling and, after 130 seconds, the documented GitHub Contents API (fixed ref, throttled to at most one attempt per 75 seconds per open reader, with Retry-After/rate-limit-reset backoff). Full state and event index share a single in-flight read; newer verified generations win and older generations never replace them. Only public GitHub GET requests are made with credentials omitted, and no ChatGPT endpoint is required. Invalid/unavailable data fails closed; the displayed time remains the verified scanner timestamp. As in BZU, the browser probes a small revision manifest every 3 seconds at `https://yule4kamamchur-ai.github.io/ALFA/feed/latest.json` and downloads only a newer verified generation. The independent ALFA read-only Pages workflow publishes this feed after successful market cycles; Raw remains independently polled every 15 seconds. The dashboard never renders an unverified revision; actual state generation depends on the independent ALFA scanner and GitHub publication/CDN. MEXC charts/quotes use their existing public REST/WebSocket feed, updating on actual exchange messages rather than fabricated two-second candles. When WS is quiet or disconnected, a visible dashboard probes only the selected market and timeframe every two seconds via the existing public REST endpoint; requests serialize, and failures use exponential backoff and respect Retry-After. Scanner-confirmed bars remain authoritative. After updating the site code, reload the page once to activate it. Browser CORS, GitHub publication, API rate limiting and delivery latency remain possible; do not claim a new two-minute scanner generation from a browser refresh alone.

## QA
`node --test tests/*.test.mjs` (Node 22+). Maintain these tests and run on each dashboard change. The source of truth for bot state is ALFA, not this website. This website must not write to ALFA or touch BZU.


### Futures market stream
The static page uses the MEXC Futures public Protobuf WSS URL and sends JSON
subscriptions. Its bounded dependency-free decoder supports documented
`ContractWrapper` market fields `wsKline=2101` and `tickerDetail=2017`.
JSON control frames remain supported. A received historical candle does not
prove freshness of the current candle; the two-second REST fallback respects
visibility, in-flight requests, Retry-After and failure backoff.
See [MEXC integration](https://www.mexc.com/api-docs/futures/websocket-api/protocol-buffers-integration)
and [public schema](https://github.com/mexcdevelop/websocket-future-proto).
Offline wire tests do not prove a successful WebSocket handshake, regional
access, uninterrupted updates or a guaranteed two-second market push.
The strength badge distinguishes rank-only leaders/laggards and marks
positions pointing against the ranking. This is information, not an order.

### BTC Macro at PAPER admission (display only)
The history modal and active-position card classify **at admission** (LIMIT placement, not execution-time or today's BTC). The reader accepts only an exact native HF position in its verified admission generation (matching symbol, side, order type, entry, route, financial session, placement time and native HF decision/sizing witness). The tiny initial receipt table in `btc-admission.js` contains three derived observations from exact immutable public commit SHAs, not raw runtime data. When the dashboard reads new verified admissions it captures their minimal observations in a bounded browser-local cache (256 records) for later history/reload, with no extra network calls. Invalid/conflicting/missing evidence is UNKNOWN; a browser that missed a placement cannot infer it from a later macro. Browser-local observations are display evidence, not native financial/account records. The four passive ICT tag channels are displayed separately from the nine authorized entry routes; evidence of tags on admitted orders does not establish current flag status. No ALFA state, rules, order, or account changes.

### Native fill-time entry context and HF sample (draft UI)
The optional native backend contract is `ALFA_ENTRY_CONTEXT_V1`: actual
`entry_context` (FILL at the native ledger `opened_ts`), plus a separate
`placement_context` for LIMIT. BTC Macro, alignment, literal cross-sectional
leader and directional strength, SMT and reason/provenance are validated
against identity, event time and causal source clocks before projecting the
public fields. A modeled LIMIT bar-close fill is labeled as such; there is no
claim of an observed intraminute execution. Legacy admission observations
remain separately labeled **at admission/placement**, never used to infer
fill-time BTC. The current scanner macro, pressure side, browser cache and
later snapshots cannot substitute for a missing native fill receipt.

The compact sample is computed from the already-loaded native closed ledger,
within the verified V3 financial/evaluation scope, **only** actual HF
`HIGH_FREQ_PAPER_V1` trades closed by the bot. Manual/other-profile/out-of-scope
rows, unfilled LIMITs and open positions are excluded. Conflicting identities
are omitted, incomplete history is a lower bound, and absent/unverified history
never becomes a zero. The 20/30 milestones are display targets, not signals.
MARKET/LIMIT, BTC at FILL (including UNKNOWN), and five-base/four-ICT breakdowns
reconcile to the same closure sample. A stale API retains the last verified
sample and its own timestamp. No new network, exchange/data fetch or account
writes were added.

`tests/fixtures/native-entry-context-v1.json` contains **synthetic** native
producer outputs generated from the separate ALFA observer's documented test
helpers; the producing module's byte SHA-256 is recorded in the fixture.
The tests verify compatibility, fail-closed identity/freshness, independent
fill versus placement labels, exact sample grouping, and read-only failure/reload
behavior. Deploy only following backend contract approval and independent review;
the UI is backward-compatible with missing optional native receipts.
