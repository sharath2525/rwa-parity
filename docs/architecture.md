# Architecture

```text
Browser (Explore / Investigate / Monitor / Compare / Issuers)
  │ same-origin HTTP; source choice is explicit
  ▼
server.js ──→ lib/service.js ──→ lib/cmc.js ──→ CMC Pro API
  │                  │                   │       key only on server
  │                  ▼                   ▼
  │           lib/analysis.js      credit ledger, cache,
  │                  │             queue and capability state
  │                  ▼                   │
  └────────→ lib/evidence.js             ▼
              events, claims,       lib/store.js
              JSON receipts         atomic bounded capture file
```

`lib/analysis.js` normalizes CMC responses and applies one unit, freshness, timestamp-skew, and threshold policy. `lib/evidence.js` derives transitions from retained observations and hashes each canonical receipt along with raw source bytes. `lib/service.js` preserves exact asset identity and handles paginated catalog, batch scan, history, replay, and issuer lookups. `lib/cmc.js` serializes upstream calls, deduplicates in-flight requests, caches by canonical query, tracks provider credits, and records endpoint availability. `lib/store.js` writes `data/parity-v2.json` atomically; legacy snapshots are preserved separately and not silently migrated into the new analysis policy.

The frontend uses local browser storage for per-source watchlists, comparison choices, rules, and acknowledgements. They do not sync across devices. The server samples the top 50 assets every 15 minutes only when its process stays awake and the worker is enabled. A free preview is not a reliable background monitor. Source response hashes demonstrate content integrity, not upstream signatures or legal proof.

The core API is documented by route behavior in `server.js`; tests in `test/recovery.test.js` cover identity, receipt, threshold, storage, gateway budget and deduplication, and mixed gold units. Optional API endpoints return an explicit unavailable state when the provider rejects them.
