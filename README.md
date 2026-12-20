# ALFA PAPER · GitHub Pages

Read-only, public dashboard migrated from the ALFA PAPER ChatGPT Site source commit `90a310a002e2cc41f40a00f676ffe5e0e25eec02`. The dashboard reads only the public `yule4kamamchur-ai/ALFA` `alfa-runtime` branch at `state/multi_scanner_state.json`. It has no order, account, messaging, ingestion, credential or write routes. No runtime snapshots, secrets, private memory or BZU data are committed here.

## Publishing
In repository Settings → Pages, choose Deploy from a branch → `main` → `/ (root)` → Save. No build step is required. The existing ChatGPT Site is retained as a fallback until the GitHub Pages dashboard is verified.

## Data and freshness
`pages-reader.js` applies the original read-only allowlist projection in the browser. It probes the fixed public ALFA Raw branch path with a 15-second cache window; when the last verified generation approaches 110 seconds old, it compares an alternate Raw branch spelling and, after 130 seconds, the documented GitHub Contents API (fixed ref, throttled to at most one attempt per 75 seconds per open reader, with Retry-After/rate-limit-reset backoff). Full state and event index share a single in-flight read; newer verified generations win and older generations never replace them. Only public GitHub GET requests are made with credentials omitted, and no ChatGPT endpoint is required. Invalid/unavailable data fails closed; the displayed time remains the verified scanner timestamp. The dashboard probes every 15 seconds; actual state generation depends on the independent ALFA scanner and GitHub publication/CDN. MEXC charts/quotes use their existing public REST/WebSocket feed. After updating the site code, reload the page once to activate it. Browser CORS, GitHub publication, API rate limiting and delivery latency remain possible; do not claim a new two-minute scanner generation from a browser refresh alone.

## QA
`node --test tests/*.test.mjs` (Node 22+). Maintain these tests and run on each dashboard change. The source of truth for bot state is ALFA, not this website. This website must not write to ALFA or touch BZU.
