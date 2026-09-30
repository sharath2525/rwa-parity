# RWA Parity implementation backlog

Planning status: **implementation underway**. Prepared 30 September 2026; updated 1 October 2026. R01–R05 and R07–R12 have working local implementations, with limitations documented in [README](../README.md). R06 publication steps remain open. R13–R15 have partial local capture/replay/event support but still need durable hosted storage, stronger monitoring delivery, and broader incident views. R16 was removed from the release because unsupported market context was misleading. R17 is partly complete (server modules, contract tests, self-hosted CSS); R18 requires actual user interviews. Read the [recovery plan](RECOVERY_PLAN.md) for rationale, scope, and evidence. Ticket estimates below are historical planning estimates, not remaining-time estimates.

## Submission rescue

### R01 — Restore startup and visible core navigation

**Priority:** P0. **Estimate:** 30–90 minutes. **Depends on:** none.

Files: `public/app.js` initialization and router; `public/index.html` utility controls.

- Replace the undefined layout initialization with the actual density initializer.
- Wire handlers independently of successful data loading. Catch and render startup errors visibly.
- Expose search, source status, refresh, and primary navigation. Remove placeholder destinations from the release.
- Inventory every visible control against its actual handler; make status filter pills filter real rows or remove them.

**Accept:** reload from clean browser state, see populated demo data and explicit demo badge, open each retained workspace, and use density/theme/search with no uncaught startup errors. A failed catalog request leaves navigation and retry usable.

### R02 — Remove unsupported claims and disconnected decoration

**Priority:** P0. **Estimate:** 45–90 minutes. **Depends on:** R01 for verification.

Files: `public/index.html`, active `renderDetail()`, mode rendering, README.

- Remove static block/TPS/uptime/oracle/LBMA/Merkle claims, invented latency, hardcoded KPI/filter counts, and unmeasured market-close causation.
- Remove “integrity” or portfolio safety claims from unvalidated scores. Display measured source time and actual trace latency.
- Use RWA Parity consistently. Show fixture data as demo on screen and in exports.
- Label all requested history windows with actual available coverage.

**Accept:** every displayed market value can be traced to a fixture labeled demo or a captured provider field/calculation. Disconnect upstream access and confirm the page never claims healthy live ingestion.

### R03 — Enforce exact asset identity and valid requests

**Priority:** P0. **Estimate:** 45–90 minutes. **Depends on:** none.

Files: `server.js` demo resolver, search, analyze/claim/receipt routes.

- Resolve symbol, ID, and slug deliberately; require exactly one supported identifier where relevant.
- Unknown asset returns 404. Ambiguity returns a choice or explicit error, never the first asset.
- Validate integer pagination and finite thresholds; reject conflicting identifiers, malformed JSON, and unsupported values with documented 4xx responses.

**Accept:** GOLD resolves to GOLD; nonexistent ID never resolves to NVIDIA; analyze, claim, history, and export consistently refer to the same requested identity.

### R04 — Unify display contracts and status rules

**Priority:** P0. **Estimate:** 2–4 hours. **Depends on:** R03.

Files: engine policy, frontend formatters and summary/detail/compare/threshold renderers.

- Use canonical `metrics.reference_price`, `total_market_cap`, and `total_volume_24h` mappings.
- Preserve null and zero distinctly, including ages and percentages.
- Apply one threshold policy; frontend must not override stale/insufficient evidence with a spread-only classification.
- Keep threshold inputs synchronized with persisted applied settings; update scores/events/exports consistently or omit them until supported.
- Separate observed numeric spread from freshness/comparability qualification.

**Accept:** the same captured asset produces identical status, values, units, thresholds, and evidence state in all views and export. Watch and alert equality cases agree. No-price/one-wrapper cases remain insufficient.

### R05 — Recover one real evidence export

**Priority:** P0. **Estimate:** 1–3 hours. **Depends on:** R02–R04 and valid live credentials.

Files: CMC gateway/trace bundle, receipt route, API Trace and export UI.

- Capture a genuine successful response without exposing credentials.
- Export the observation already displayed, not a separate refresh with different values.
- Include real endpoint parameters, timestamps, source mode, formulas/thresholds, exclusions, and receipt version.
- Give hashes accurate names and a documented verification procedure. Connect the export button to one canonical receipt implementation.

**Accept:** exported identity and values equal the displayed analysis; repeat calculation from captured inputs agrees; receipt verification passes and fails after a deliberate one-byte change. Demo receipts cannot be confused with real API evidence.

### R06 — Make publication and submission claims verifiable

**Priority:** P0. **Estimate:** 45–90 minutes plus recording. **Depends on:** R01–R05 for a release.

- Preserve the current project and snapshot file before implementation; use a clean Git history/staging review for the intended public source.
- Exclude environment backups, generated data, private captures, logs, and obsolete public backup files. Check archives as well as active code for secrets before publishing.
- Confirm whether an existing public repo exists; do not infer it from README checkboxes.
- Correct the test count, dependency claims, endpoint list, and license badge/file mismatch.
- Record the minimum complete journey and prepare submission text with actual links and actual API feedback.

**Accept:** a clean checkout runs using the documented instructions; a signed-out visitor can access the submitted repo/demo/video; genuine API evidence and required endpoint list are present; no key is in the intended public files or history.

If time runs out, ship only R01–R06's smallest coherent journey. Disable claim verification and composite scores rather than rushing an incorrect version into the demo.

## Dependable MVP

### R07 — Replace unsafe free-text verification

**Priority:** P0 if retained, otherwise remove from rescue scope. **Estimate:** 2–4 hours. **Depends on:** R04–R05.

Offer selected metric + operator + numeric threshold with a generated human-readable statement. Bind verification to an immutable observation. Define `<`, `<=`, `>`, `>=`, and supported units exactly. Reject unsupported predicates, multiple contradictory clauses, negation, unavailable metrics, and legal/custody/redemption assertions. A legal assertion cannot become supported just because its sentence contains a valid spread clause.

**Accept:** operator boundary cases match arithmetic; unknown or stale/unsupported evidence returns an explicitly limited/unverifiable result. Test the three incorrect phrases reproduced in the audit and a compound sentence containing two supported-looking but contradictory conditions.

### R08 — Add explicit CMC adapters and coverage accounting

**Priority:** P1. **Estimate:** 1 day. **Depends on:** R03–R04.

Normalize observed response schemas with fixtures: `data.rwa_assets`, flat and `quotes[]` currency values, nested metadata, issuer records, timestamp scope, and `tradfi_markets`. Prefer valid explicit metadata over default placeholders. Respect `data.total_size` and `has_more`. Fix prewarm unwrap/identifier and name-search fallback.

**Accept:** documented fixtures and sanitized real responses normalize without silent data loss; unknown shapes produce diagnostics. A 250-group scan either analyzes its full chosen scope in batches or reports partial coverage truthfully. Search works for a symbol, a name with spaces, no result, and an ambiguous identifier.

### R09 — Correct concentration, freshness, and quality semantics

**Priority:** P1. **Estimate:** 1 day. **Depends on:** R08.

Add eligibility reasons, timestamp scope/skew, reference kind, known/unknown issuer coverage, and denominator coverage. Reject invalid/future dates under a documented clock policy. Missing volume produces unknown HHI. Separate completeness from investigation priority; remove market-cap size as proof of evidence quality. Enforce explicit quote currency and unit assumptions.

**Accept:** partial timestamps cannot be presented as complete freshness; changing market cap alone cannot improve field completeness. Unknown issuer share remains visible. Coverage exclusions explain why a spread or concentration result is unavailable.

### R10 — Repair interaction lifecycle and saved state

**Priority:** P1. **Estimate:** half to one day. **Depends on:** R01/R04.

Use one event handler for Pin. Protect asset selection with cancellation or request-generation checks. Namespace watchlists/threshold state by source and schema version. Unify compare normalization and retain explicit unknowns. Export references the selected analysis, even if a background refresh finishes.

**Accept:** one Pin click changes membership once and survives reload. Rapid A→B selection always ends on B, including when A's request resolves last. Switching demo/live cannot carry a demo ID into a live query. Compare two assets without empty market-cap fields caused by incompatible contracts.

### R11 — Reconnect evidence/history and simplify screens

**Priority:** P1. **Estimate:** 1 day. **Depends on:** R05/R07/R09/R10.

Restore verified evidence/history components; remove duplicate dead renderers. Build Explore, Investigate, and Monitor navigation. Keep issuer drilldown and compare contextual. Replace Portfolio with Watchlist summary. Add missing/loading/partial/error/plan-restricted states with clear recovery actions.

**Accept:** no “logic goes here” content; keyboard navigation reaches every retained control; narrow-screen data remains readable; table and detail show the same facts. No spinner persists after failure without an explanation.

### R12 — Bound gateway cost and fix refresh behavior

**Priority:** P1. **Estimate:** half to one day. **Depends on:** R08.

Add canonical keys, in-flight deduplication, bounded cache, explicit TTL zero handling, capability tracking, response-age metadata, request budget/concurrency limits, and retry policy. Respect 429 retry guidance and stop repeated failures on denied optional endpoints. Separate source mode from automatic polling.

**Accept:** ten concurrent identical requests share one upstream operation; stale cached data retains its original source time; pause stops browser refresh work without relabeling source. A forced refresh has documented behavior and cannot bypass global quota controls.

## Monitoring and expansion

### R13 — Move snapshots to idempotent durable ingestion

**Priority:** P1. **Estimate:** 1–2 days. **Depends on:** R08/R09/R12.

Back up and migrate existing observations with a dry-run report; retain uncertainty in old rows. Store observations by source identity/time/hash and analysis separately by policy version. Make read routes read-only. Add atomic/transactional persistence, retention, visible write failures, and worker overlap prevention. Select storage/hosting with compatible durability.

**Accept:** repeated fetch/read/export of one observation does not increase history count; crash/restart does not corrupt stored data; duplicates are reported and migration is reversible. No false “new observation” is created solely by a threshold change.

### R14 — Build event transitions and reliable monitoring

**Priority:** P1. **Estimate:** 1–2 days. **Depends on:** R13.

Stable event key uses asset, rule version, event type, and underlying observation identity. Persist transitions and acknowledgements; separate event key from evidence receipt hash. Add cooldown/confirmation policy, worker heartbeat, and delivery status. Browser-only checks clearly advertise their limits.

**Accept:** repeated unchanged data creates no duplicate alert; one threshold crossing emits one event; recovery emits a clear event; late/duplicate observations do not fabricate crossings. Restart continues from persisted state. Optional SSE reconnect resynchronizes current state.

### R15 — Add deterministic replay and incident explanation

**Priority:** P2. **Estimate:** 1–2 days. **Depends on:** R05/R13/R14.

Replay immutable captures with original timestamps and engine version. Offer before/after quote, issuer-share, freshness, and rule comparisons. Show gaps and distinguish source updates from rule edits.

**Accept:** the same capture/configuration yields the same calculations; replay never calls itself live; an old incident can be reconstructed from referenced inputs.

### R16 — Correct or remove broad market context

**Priority:** P1 if shown, P2 if hidden. **Estimate:** 1–2 days. **Depends on:** response contracts and gateway.

Fix sector field meanings, missing data, score totals, timestamp freshness, and outlier labels. Cross-sectional volume outliers are labeled as such; temporal spike/collapse claims require a per-asset historical baseline. Verify actual provider fields using fixtures before adding 1h/7d columns.

**Accept:** no volume statistic is labeled as seven-day price change; all scores match their displayed components; identical unchanged context does not generate new event identities merely because time advanced.

### R17 — Modularize and make release checks repeatable

**Priority:** P1/P2. **Estimate:** 2–3 days incrementally. **Depends on:** stable contracts.

Extract gateway, adapters, routes, storage, worker, calculations, client state, and views without a simultaneous framework migration. Move CSS away from runtime CDN dependence. Add schema/policy versions, deployment environment documentation, graceful shutdown, metrics, and release checks. Keep archived patch scripts out of runtime/deployment paths.

**Accept:** a clean environment builds/runs documented assets, tests meaningful contracts, and executes the browser journey. Readiness reports CMC capability separately from liveness; the release checklist catches undefined startup functions.

### R18 — Validate demand before product expansion

**Priority:** P2. **Depends on:** reliable MVP.

Interview three to five intended users. Have them find an asset to investigate, explain the evidence, and export a useful report without coaching. Measure task completion, misunderstood terms, evidence they still need, and whether they return to monitor a saved asset. Use that evidence to choose issuer explorer, cross-device workspaces, real holdings, or read-only agent tools. Do not add all of them at once.

## Verification matrix

| Layer | Essential cases | Release expectation |
|---|---|---|
| Engine | 0/1/2 wrappers; null/zero/negative price; timestamp scope/missing/invalid/future/stale; threshold equality; unknown issuer/volume; units | Correct result or explicit insufficient evidence |
| Claims | Every operator boundary; unsupported/negated/compound claims; stale capture | No false support; references exact observation |
| Adapters | Captured success/partial payloads, empty lists, pagination, unsupported shape | No silent identity/field substitution |
| Gateway | 401/403/429, timeout, malformed response, retry limit, cache age, concurrent duplicates | Bounded calls and truthful error states |
| HTTP contracts | Missing/conflicting identifiers; invalid bounds; unknown IDs; invalid JSON | Documented 4xx; no guessed asset |
| Persistence | Duplicate capture, concurrent worker triggers, read-only requests, migration, failure/restart | No duplicate observations or silent loss |
| Browser | Cold start, search→asset→compare→Pin→export; rapid A→B; source switching; refresh failure | Correct identity, usable controls, no uncaught error |
| Presentation | Mobile, wide screen, zoom, keyboard, reduced motion, long/missing values | Readable and operable |
| Evidence | Hash recomputation, tamper change, on-screen/export equality, genuine live capture | Reproducible and accurately labeled |
| Submission | Clean checkout, signed-out links, endpoint list, recording, actual API response | Every required claim backed by evidence |

The current nine tests should be retained, but they are not the release definition. Add targeted regression tests for the reproduced defects and contract boundaries; avoid tests that merely duplicate HTML or implementation details.

## Audit reproduction notes

The unmodified app's browser reported:

```text
ReferenceError: initLayout is not defined
    at init (http://127.0.0.1:3187/app.js:2299:3)
    at http://127.0.0.1:3187/app.js:2575:1
```

With no configured API key, direct local HTTP checks returned:

```text
/api/rwa/list                    -> 200, demo, 20 groups
/api/scan                        -> 200, demo, 20 summaries
/api/analyze?rwa_id=999999        -> 200, NVDA, rwa_id 1001 (incorrect)
/api/analyze?symbol=GOLD          -> 200, NVDA, rwa_id 1001 (incorrect)
/api/snapshots?rwa_id=1001        -> 200, demo, 48 points
/api/receipt?rwa_id=1001          -> 200, demo
/api/market/health               -> score 72, component sum 89
```

Engine probe: two tokens priced 100 and 100.5, without timestamps or volume, produced ALIGNED and HHI 0. With that analysis, “The spread is not below 1%” and “This legally redeemable token has spread below 1%” both returned SUPPORTED. These are controlled reproduction inputs, not real market observations.

No live API success was demonstrated by this audit. Existing history's `live` labels and simulated demo trace hashes must not be used as a substitute for the required genuine response capture.
