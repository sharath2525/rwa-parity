# Architecture (`v2.4.0`)

```text
Browser SPA (HTML5 + CSS3 + Vanilla ES JS + WebMCP)
  │ Same-origin HTTP (/api/*) — Demo | Live | Replay
  ▼
server.js (Native Node.js HTTP Server + CSP + IPv4 Gateway + Worker)
  ├── lib/service.js ──→ lib/cmc.js (IPv4 single-socket keepAlive pool)
  │     │                 ├─ /v5/real-world-assets/{assets/list,quotes/latest,info,map,issuers*}
  │     │                 ├─ /v2/cryptocurrency/{info,quotes/latest,ohlcv/historical}
  │     │                 ├─ /v4/dex/spot-pairs/latest
  │     │                 └─ /v1/global-metrics/quotes/latest, /v3/fear-and-greed/latest, /v1/key/info
  ├── lib/analysis.js  (GOLD_UNITS qualification, Tier-2 diagnostics, Market Session ET, Pearson corr)
  ├── lib/evidence.js  (Rolling MAD anomalies, deterministic transition ledger, claims, SHA-256 receipts)
  ├── lib/store.js     (Atomic bounded captures: data/parity-v2.json)
  └── python/          (Python 3.13 CLI verifier, stdio JSON-RPC MCP server, optional Antigravity agent)
```

## Key Architectural Guarantees

- **Zero Runtime Dependencies & Zero TypeScript:** Uses Node.js `>= 20` built-ins and Python `3.13` standard library (`json`, `hashlib`, `statistics`, `urllib`). No `.ts`/`.tsx`, bundlers, or external CDN scripts.
- **Dual-Runtime Integrity Verification:** Both `lib/analysis.js` and `python/parity_analytics.py` implement ECMAScript `Number::toString` formatting inside canonical sorted JSON so SHA-256 receipt hashes match byte-for-byte across Node.js and Python 3.13 (`POST /api/python-verify`).
- **Strict Separation of Signals:** Qualified spread (`cross_token_spread_pct`) includes only documented unit profiles (`PAXG`, `XAUt`, `XAUM`), while unreviewed multi-wrapper RWAs expose separate `unverified_cluster_spread_pct` diagnostics (`SPOT_WRAPPER`, `DERIVATIVE_SYNTHETIC`, `SCALE_OUTLIER`, `UNPRICED_INACTIVE`).
- **Hardened Windows IPv4 Transport:** `lib/cmc.js` routes upstream CMC HTTPS traffic over a single-socket IPv4 `keepAlive` agent (`family: 4`), resetting the socket pool on transient resets with 4-attempt exponential backoff and key redaction.
- **Scale Without Credit Waste:** Default `250`-item ranked catalog (`1` credit), full `4,686+` equity index via `0`-credit `/v5/real-world-assets/map` pages (`24h` cache), batched `100`-ID logo/momentum lookups, shared `90d` OHLCV slices, and visibility-aware auto-polling (`CMC_DAILY_BUDGET=3000`).
