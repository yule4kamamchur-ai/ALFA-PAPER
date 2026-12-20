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
