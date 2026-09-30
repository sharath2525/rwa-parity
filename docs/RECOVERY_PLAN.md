# RWA Parity: audit and application recovery plan

Prepared 30 September 2026. Scope: the supplied hackathon brief and the project in `D:/CoinMarketCapTool`. This is a planning deliverable; application code has not been repaired in this audit. Implementation tickets and release checks are in [IMPLEMENTATION_BACKLOG.md](IMPLEMENTATION_BACKLOG.md).

## 1. Recommendation

Keep **RWA Parity** as the product and submit in the **Real World Assets** track. Its useful promise is:

> Compare the tokenized representations CMC links to one asset, find observable price disagreement, and export the evidence behind the finding.

The project is recoverable. The native Node server, calculation engine, demo fixtures, trace collection, and snapshot work are useful foundations. The immediate problem is a broken frontend initialization, followed by inconsistent data contracts and a redesign that introduced unsupported claims. Adding more dashboards before fixing those problems would increase the recovery cost.

The interface calls itself “CMC SIGNAL — Institutional Intelligence,” while package metadata and documentation call the product “RWA Parity.” Choose RWA Parity everywhere, with “Powered by CoinMarketCap data” as attribution. Avoid suggesting that CMC operates or endorses the application.

Build one coherent journey: **Explore → Investigate → Compare → Monitor → Export**. Evidence is available throughout that journey. General crypto health, sectors, and anomaly scanners can become an optional context area later.

### Primary user and job

The primary user is an RWA researcher who wants to know which asset group needs investigation and why. A secondary user is an issuer or ecosystem analyst monitoring their wrappers. A general trader is not the first target: this app does not establish execution prices, redemption rights, or a hedging strategy.

Example: a researcher opens NVIDIA, sees two priced representations, checks observed spread and timestamp coverage, compares issuer activity, saves the asset, and exports a reproducible research snapshot. If timestamps or comparable units are missing, the app explains the limitation instead of showing reassuring green status.

### Why this fits the brief

The supplied weights favor functionality and usefulness: 30 + 25 points. Spend the largest effort there. Interesting API use is the relationship between asset, wrapper, issuer, and evidence—not the number of endpoint names in a README. Documentation and presentation then make that working behavior easy to judge.

The supplied deadline is **30 September 2026, 23:59 UTC / 1 October, 05:29 IST**. Treat the short submission rescue and the longer product roadmap as separate scopes. The DoraHacks page could not be retrieved during this audit; the deadline and submission requirements here come from the user-supplied brief, not independently confirmed event status.

## 2. What was checked

Reviewed the active HTML, JavaScript, CSS, Node server, analytics engine, demo data, tests, deployment configuration, README, architecture/API/submission documentation, and relevant checkpoint differences. Started a temporary localhost server with no API key, inspected the browser, called demo routes, and ran targeted calculation probes.

| Check | Result |
|---|---|
| `npm test` | 9 passed, 0 failed; README incorrectly says 12 |
| Node syntax checks | `server.js` and `public/app.js` parse successfully |
| Browser startup | Fails: `ReferenceError: initLayout is not defined`, `app.js:2299` |
| Navigation in current browser | Clicking Health did not change the view after startup failure |
| Demo status/list/analysis/scan/history/receipt/health routes | Returned HTTP 200 in local smoke checks |
| Demo catalog | 20 groups; scan returns 20 summaries |
| Invalid demo identity | `rwa_id=999999` returns NVIDIA, rather than not found |
| Demo symbol identity | `symbol=GOLD` returns NVIDIA |
| Claim verification | Reproduced incorrect handling of negation, comparison direction, and mixed legal/market claims |
| Snapshot file | 6,220 rows, 93 asset IDs, 36 duplicate asset/timestamp pairs; about 8.6 MB |
| Snapshot date range | 17–27 September 2026; rows label themselves `live` |
| Repository state | This folder has no usable Git repository; public repo status cannot be established here |
| Credential backup | `.env.bak` contains a nonempty key assignment; value was not printed or used |
| Live CMC integration | Not authenticated or exercised during this audit |

Stored rows labeled `live` do not independently prove a genuine API response. Existing tests verify narrow engine behavior, not frontend startup, endpoint contracts, or correctness of every analytic claim. Checks here are a product/code audit, not a comprehensive security assessment or production load test.

## 3. Findings and proposed fixes

Priority meanings: **P0** blocks a credible submission; **P1** blocks a dependable MVP; **P2** is product expansion or maintenance.

### P0: startup and frontend integration

1. **Undefined startup function.** `public/app.js:2299` calls `initLayout()`, while the active implementation defines `initDensity()` at line 174. Execution stops before status lookup, data loading, and most navigation listeners. Repair the call and add a browser boot smoke check. This is the first blocker, not proof that it is the only runtime error.
2. **Disconnected redesign.** `public/index.html:527` hides real controls, including refresh, sorting, pagination, scanner, help, and the mode badge, inside `hidden-utilities`. Make required actions visible and remove obsolete control contracts rather than preserving invisible DOM elements solely to satisfy JavaScript.
3. **Unfinished detail tabs.** `public/app.js:1315` and `1317` render placeholder text for Receipts and Drift. Older evidence/history renderers still exist but are not used by those tabs. Reconnect and verify them, or remove the tabs from the submission scope.
4. **Duplicate watchlist handlers.** The Pin button has a direct listener at `app.js:1381` and a document-level listener at `2516`. A click can toggle twice. Keep one event path, and verify persistence after reload.
5. **Wrong field names.** The current passport reads `identity.reference_price`; the engine supplies `metrics.reference_price`. The compare board reads `metrics.tokenized_market_cap` and `tokenized_volume_24h`, while full analyses expose `total_market_cap` and `total_volume_24h`. Define one view model and map it once.

### P0: truthfulness and calculations

6. **Fabricated telemetry.** The HTML includes fixed block numbers, TPS, uptime, an LBMA chart, a 134.12% drift claim, oracle consensus, and Merkle terminology. `app.js:1303` invents HTTP latency with `Math.random()`. Remove these or replace them with actual measured values. Nothing in the reviewed implementation establishes that oracle, blockchain attestation, or independent LBMA integration.
7. **Demo status is obscured.** `setMode()` labels demo data “STANDARD MODE,” while the badge is hidden. A badge click changes frontend state but does not change the server's source selection. Make demo/live source explicit and server-authoritative. Pausing polling must not change data provenance.
8. **Status disagreement.** The frontend uses different equality boundaries than the engine and overwrites backend `STALE` with a spread-only status. Detail/threshold code also substitutes zero for missing spread. One shared classification policy must govern table, dossier, watchlist, exports, and events.
9. **Missing values can look measured.** `Number(null)` makes several money/share/age formatters display zero or “0s ago.” Preserve null; display “Not supplied” or an em dash. Unknown spread is never 0%.
10. **Claim verifier overclaims.** With a test spread below 1%, “The spread is not below 1%” returns SUPPORTED. “The volume is below $1 million” uses a `>=` rule. A sentence mixing legal redeemability with a supported spread condition can return SUPPORTED for the entire claim. Replace free-text interpretation with structured metric/operator/value templates for MVP. Unsupported clauses, stale evidence, and unavailable fields must not receive a positive verdict.
11. **Invalid identity silently substitutes an asset.** `server.js:438` falls back to the first demo group. Resolve symbols explicitly, return 404 for unknown IDs, and reject ambiguous/multiple identifiers. Never issue evidence about the wrong asset.
12. **Publication hygiene is incomplete.** `.gitignore` ignores `.env` but not `.env.bak`; the backup contains a nonempty credential assignment. Expand secret exclusions and inspect the exact public staging set before publishing. Exposure has not been established. Rotate the key if evidence shows it was published. README also marks public repository and real-call evidence complete without verifiable artifacts in this checkout; uncheck until proven. A claimed MIT license file is absent.

### P1: data reliability

13. **Freshness is overstated.** Engine normalization inherits asset timestamps into tokens without recording timestamp scope. Two tokens with no timestamps can still become ALIGNED. Track token-specific versus group-level timestamps, missing/invalid/future timestamps, and observation skew. Show numeric disagreement separately from whether the evidence qualifies for a fresh signal.
14. **Missing volume gives HHI = 0.** A runtime probe with no volume returned zero concentration. That means insufficient volume evidence, not perfect diversification. Compute HHI only with an explicit eligible denominator; expose coverage and missing issuer identity.
15. **“Reference” is ambiguous.** Current reference may be a tokenized aggregate or a computed wrapper mean. Neither establishes an independent underlying asset price. Store `reference_kind` and label it. Compare units, ratios, quote currency, and rights-related caveats before describing economic parity; same `rwa_id` alone is a discovery relationship.
16. **Score presentation differs from implementation.** UI describes parity as out of 40, engine out of 30; UI introduces oracle/Merkle semantics absent from the score. Another confidence score awards 40 points for market-cap size. Use an explainable data-completeness measure and a separate investigation priority. Market size is context, not proof of data quality or safety.
17. **Adapter gaps.** `normalizeGroup()` handles flat fields and `quote.USD`, but not currency `quotes[]`, nested `about`, or `tradfi_markets[]`. Current documented examples also contain flat quote values, so this is not evidence that every response fails. Add fixtures for exact observed shapes and explicit metadata merges; generic default values must not overwrite real metadata.
18. **Pagination and scan coverage.** `paginationMeta()` reads totals from `status` instead of `data`. `liveCatalogScan()` can list 250 groups but analyze only the first 100 and return listing metadata. Display discovered/loaded/analyzed counts separately and continue in batches until the selected scope is actually scanned.
19. **Search and prewarm defects.** Search attempts symbol lookup before name fallback; an API error can prevent fallback. Prewarm uses `recordsFrom(rwaMap.body)` without unwrapping data, then an `id` parameter for the list request. Use the normalized map and correct identifier parameter; share the exact canonical cache key with consumers.
20. **Cache behavior.** `ttlMs || 30000` ignores an intentional zero. There is no in-flight request deduplication or explicit size bound. Adding a timestamp to the browser request does not bypass analysis cache. Keep source age visible, deduplicate concurrent requests, bound cache growth, and document refresh semantics.
21. **History integrity and persistence.** GET analysis/scan/export paths can write another snapshot of an already cached observation. The file is repeatedly read and rewritten synchronously; write failures are swallowed. Deduplicate by source observation identity, move ingestion to one worker, and make errors visible. Existing duplicates should be preserved in a backup and migrated deliberately, not silently deleted.
22. **Async selection can race.** `selectGroup()` has no request identity/abort guard before assigning a response to the selected view. A slow response for A can overwrite a more recent selection B. Protect every selection-dependent render and export.
23. **Market context metrics are mislabeled.** Sector code maps `volume_change` to `change_7d`; volume change is not seven-day price performance. The anomaly scanner compares each asset's volume with other assets, then calls it a spike/collapse or declining volume. Cross-sectional outliers are not changes over time. Correct the labels or build an actual per-asset historical baseline.
24. **Scores and events can be inconsistent.** Demo market-health total is 72 while displayed components sum to 89. Market receipt hashes include current time, so the background engine can treat unchanged signals as new. Separate stable event identity from receipt identity; make totals match components.
25. **Market hours overreach.** Session logic applies US cash hours to stocks and even LSE/TSX strings, without holiday/early-close calendars. Use “indicative session context” where only a heuristic is available. Never automatically explain a divergence as caused by market closure.
26. **Portfolio is a watchlist summary.** It uses counts and aggregate asset market caps, not actual holdings, quantities, costs, or exposures. Rename it “Watchlist summary” now. Do not present its HIGH/LOW categories as portfolio risk measurement.

### P1/P2: operations and maintainability

The README claims no frameworks, but the active page depends on Tailwind's remote runtime and Google Fonts. Two checkpoints and many `.archive` patch scripts show accumulated revisions; both inspected checkpoints retain unfinished tabs. Preserve them for reference, not as a presumed stable release.

The server combines transport, ingestion, normalization, analytics, storage, and routing. The frontend is about 2,588 lines with overlapping renderers. Split these by responsibility after the critical behavior is repaired. Add bounded request validation, quota protection, worker overlap prevention, graceful shutdown, and observable failures. Check static-path containment using a path-relative boundary, and deploy only intended public assets; `.bak` files and a patch script currently sit inside `public`.

Render's free web service can sleep and loses local filesystem changes on restart/redeploy; it cannot attach a persistent disk. Therefore the current `render.yaml` plus local JSON history cannot support a durable always-running monitor. Use a durable store and suitable worker hosting, or explicitly offer an on-demand demo with a recording. [Render free service documentation](https://render.com/docs/free)

## 4. Application modes: three independent decisions

Do not use “mode” to mean data origin, user expertise, theme, and auto-refresh simultaneously.

### A. Workspaces: what the user is doing

| Workspace | Main question | Features | Priority |
|---|---|---|---|
| Explore | Which RWA deserves attention? | Search, catalog, filters, sortable table, scan coverage, investigation queue | Submission core |
| Investigate | What differs, and what supports that conclusion? | Asset passport, wrappers, issuer concentration, comparison, source trace, structured claims, export | Submission core |
| Monitor | What changed since the last observation? | Watchlist, thresholds, observation history, deduplicated event inbox | Basic watchlist now; durable alerts next |

Comparison is a tool within Investigate, not a separate product. Evidence Lab is a passport tab and export workflow. Issuer exploration is a drilldown from asset or issuer rows. Market Context can be an optional fourth workspace later, after its data semantics are corrected.

### B. Data source modes: where observations come from

| Source | Behavior | Required label | Switching rules |
|---|---|---|---|
| Demo | Deterministic fictional scenarios; no CMC calls | “Demo · illustrative data” on screen and every export | Always available; own ID namespace and saved state |
| Live | Server obtains CMC responses using its key | “CMC live source · observed at … · fetched at …” | Available only after a successful capability check |
| Replay | Saved real response or fixture, analyzed at its recorded time | “Recorded CMC response · captured …” or “Demo replay” | Add after genuine recordings are available; never imply current market state |

Fresh, stale, partial, loading, empty, unavailable, unauthorized, rate-limited, and plan-restricted are **data states**, not source modes. A live request failure preserves last successful data with a stale/error label. Never silently replace it with demo values. Switching source cancels old requests, clears incompatible selection/cache state, and preserves separate watchlists. Replay must retain capture dates and provenance; historical stored summaries alone do not supply raw-response proof.

Refresh is independently **Automatic / Paused / Refresh now**. Server errors cannot be fixed by relabeling the browser as live. The server is authoritative about source; the client can request a supported source explicitly.

### C. Presentation preferences

- Dark / light / system theme, using one token system.
- Comfortable / compact density; both keep readable numeric data and keyboard targets.
- Overview / advanced detail: progressively disclose formulas and raw responses within the same workflow.
- Mobile: catalog first, then a full-width asset screen; do not squeeze the desktop terminal into three columns.
- Optional guided demo: walk through labeled demo scenarios; it changes presentation, never data authenticity.

No login is required for the hackathon. Watchlists can be local-only with an explicit “saved in this browser” note. Cross-device accounts and team sharing belong to a later phase.

## 5. Screen-by-screen feature plan

### Global shell and first visit

Show product name, source badge, last successful update, search, and three workspace destinations. Settings contains thresholds, refresh preference, theme, density, and data explanation. First visit explains the product in two sentences and offers the available live source or labeled demo. Missing credentials produce a usable demo, not a fake healthy connection.

### Explore

Use a table as the primary interface: asset name/symbol, type, priced/known wrappers, measured spread, evidence state, observed issuer concentration, activity, and update time. Default ordering prioritizes actionable discrepancies among sufficiently comparable observations, then data-quality problems in a separate queue.

Filters: asset type, signal status, evidence state, issuer, minimum priced wrappers, spread range, and saved-only. Use canonical API types; the current treasury UI omits `government_security`. Do not offer ISIN/contract/proof-root search until those identities are actually indexed.

Search supports symbol/name first; ambiguous results show choices. Show “100 loaded / 80 analyzed / total …” rather than pretending all listed groups were scanned. Pagination, retry, and scan progress are visible. A treemap is optional secondary context with the same underlying dataset; every tile must have a keyboard-accessible table equivalent.

Acceptance: selecting a row opens that exact identity; filters update counts and empty states; absent values never become zero; the visible scope matches scan scope.

### Asset passport

Header: identity, CMC ID, asset type, source, capture age, Pin, Compare, and Export. Primary summary: observed cross-wrapper spread, eligible quote count, evidence limitations, and reason to investigate. Label the aggregate reference correctly.

Four tabs:

1. **Overview:** wrapper price table, issuer shares, activity proxy, and optional indicative market session.
2. **History:** actual observation range, spread series, threshold lines, gaps, baseline sample count, and events. Never show “30 days” if only 12 hours exist.
3. **Evidence:** completeness gates, supported structured claim checks, exclusion reasons, calculation inputs and outputs.
4. **API trace:** endpoint, non-secret parameters, HTTP status, provider status, retrieval time, cache status, measured latency, response hash, and available response evidence.

The wrapper table retains `crypto_id`, issuer ID/name, quote currency, unit context, quote timestamp/scope, and eligibility reason. Unknown issuer is an unknown bucket, not an invented issuer. Access metadata does not establish safety or legal equivalence.

### Compare

Allow two or three assets side by side using exactly the same normalized metrics, capture timestamps, and evidence labels. Group comparison is not a wrapper-arbitrage recommendation. A wrapper comparison inside one passport may compare eligible prices directly after units are checked. Warn when observations come from different times or sources.

### Monitor and event inbox

Pin/unpin with one click and persistence. Store per-asset overrides separately from global defaults. Show last checked, last successful quote, next scheduled attempt, worker state, and current evidence state. Local browser checks are explicitly active only while the page is open; durable background alerts require a deployed worker and persisted rules.

Define events by transitions: alert entered, alert cleared, freshness lost/restored, material issuer-share change, and historical anomaly with sufficient baseline. Use stable IDs and a configurable cooldown. Optional hysteresis or consecutive-observation confirmation reduces threshold flapping, but label those rules and version them. Acknowledge/snooze changes the inbox, not source evidence.

Begin with in-app events. Browser notifications are opt-in. Email/webhooks/Telegram are future work requiring destination configuration, delivery retries, deduplication, and user-controlled subscriptions.

### Evidence and exports

Export the exact observation on screen, including its threshold settings and source time. Do not fetch fresh data silently while exporting an older displayed result. Provide JSON and a readable Markdown research brief.

An evidence bundle contains schema/engine version, source mode, capture ID, CMC IDs, sanitized request, observation/fetch times, source hash, normalized inputs, calculation policy, exclusions, metrics, and limitations. Distinguish a raw-byte response hash from a canonical-JSON hash. Specify which bytes are hashed, exclude the hash field itself, and offer a verifier. A hash demonstrates consistency with captured bytes; it is not provider authentication, a digital signature, or a Merkle attestation.

Full response retention/sharing must follow the applicable API terms. Where only an excerpt may be distributed, say that the excerpt cannot reproduce a full-response hash. Submission evidence should include a genuine sanitized call and response, never a simulated trace passed off as live.

### Issuer explorer and future holdings

Issuer explorer: directory → issuer details → observed linked wrappers → linked asset groups. Show coverage and sample scope. A graph is optional; the directory and relationships must work first.

A real holdings module later needs individual token/chain identity, quantity, cost basis, cash flows, valuation currency, and dated prices. Portfolio value would be `sum(quantity × token price)`; exposure would be weighted by holding value. Transfers, fees, corporate actions, splits, dividends, and missing quotes need explicit treatment before PnL is credible. Until then, retain only a watchlist summary.

## 6. Calculation and data contract

### Proposed domain objects

| Object | Required information |
|---|---|
| Asset | `rwa_id`, symbol, name, canonical type, metadata provenance |
| Representation | `crypto_id`, asset ID, issuer ID, currency, unit/ratio when established |
| Observation | source mode, capture ID, price, optional volume/cap, provider timestamp, fetch time, timestamp scope |
| Analysis | eligible/excluded observations, reference kind, metrics, separate evidence state, policy version |
| Rule | asset scope, thresholds, freshness/skew limits, confirmation/cooldown settings, version |
| Event | stable identity, rule version, previous/current state, observation references |
| Receipt | immutable capture references, analysis inputs/output, canonicalization/hash version |

Keep optional numbers null until genuinely known. Numeric zero is a valid value and must not trigger a fallback. Demo IDs must not collide with live CMC IDs.

### Proposed metric policy

- Cross-wrapper spread: `(max eligible price − min eligible price) / mean eligible price × 100`, requiring at least two positive, comparable quotes. Report eligible and excluded counts. Make unit assumptions explicit when the API cannot verify them.
- Deviation: `(wrapper price − reference) / reference × 100`, with reference kind explicitly CMC tokenized aggregate, local wrapper mean, or independently sourced underlying price. Do not mix these labels.
- Signal bands: below watch is ALIGNED; watch inclusive to alert exclusive is WATCH; alert inclusive is ALERT. Validate `0 < watch < alert` and apply one policy everywhere.
- Data eligibility: missing/invalid/future timestamps and incompatible units prevent a fresh qualified signal. Group-level timestamps may support an explicitly qualified observation; they do not prove token-level freshness. Keep evidence state separate from the measured spread.
- HHI: sum of squared issuer shares of eligible observed volume, on the 0–1 scale. Missing/zero denominator yields unknown. State volume coverage and unknown issuer share.
- Activity: observed 24-hour volume divided by observed market cap, with coverage and zero-denominator handling. It is an activity ratio, not order-book liquidity.
- Historical MAD: use prior, deduplicated, comparable samples only; current observation is excluded from baseline. Show count, window, sampling gaps, and zero-MAD behavior. Do not manufacture a precise z-score when variability cannot be estimated.
- Completeness: explain field/identity/quote/timestamp coverage. Keep market size and concentration out of a claim of evidence truth. Hide the current composite monitoring score until its meaning and UI breakdown agree.

## 7. API integration and operating budget

The current official RWA reference lists map, metadata, list, latest quotes, issuer directory/details, and market pairs. Latest quotes include linked tokens; metadata does not provide market quotes. Market pairs is Growth+ and should remain optional. Examples use `data.rwa_assets` and `data.total_size`/`has_more`. [CMC RWA reference](https://coinmarketcap.com/api/documentation/pro-api-reference/real-world-assets)

| Endpoint suffix under `/v5/real-world-assets` | Planned responsibility |
|---|---|
| `/map` | Identity index and search |
| `/assets/list` | Catalog discovery and ranking |
| `/info` | Static asset description |
| `/quotes/latest` | Batched wrapper observations |
| `/issuers/list` | Issuer directory |
| `/issuers` | Optional issuer drilldown; listed in current docs but not called by the reviewed server |
| `/market-pairs/list` | Optional venue context, capability-gated |

Use one API gateway with canonical parameter ordering, timeout, shared in-flight promises, bounded cache, 429 backoff with jitter and provider retry guidance, concurrency limits, and a credit ledger. One denied optional endpoint must not fail a whole asset screen. Do not retry invalid-key or invalid-parameter errors as transient failures.

Suggested initial policy: quotes every 60–120 seconds only for a bounded active set; catalog every 15–60 minutes; metadata and issuer information much less frequently. These are proposed application defaults, adjustable to actual response age, needs, and account quota. Batch IDs across clients; adding users should not multiply identical upstream requests.

Budget formula: `sum(request batches/day × credits/batch) + detail misses + retries + headroom`. A single one-credit batch every minute is 1,440 credits/day, roughly 43,200 per 30 days. Every 15 minutes is 96/day or 2,880 per 30 days. These examples exclude every other endpoint and additional pages/conversions.

The published pricing page currently lists Basic at 15,000 and Startup at 450,000 monthly credits; actual campaign account limits must be checked. It also advertises WebSocket support on Startup, so the README's blanket “no WebSocket” complaint is too broad. Verify RWA-specific availability before promising streaming. [CMC pricing](https://coinmarketcap.com/api/pricing/)

After event access changes, probe capabilities, reduce polling, preserve cached/replay access, and show the actual limit. Do not assume an API tier solely from an environment flag. SSE, if retained, distributes application observations; it is not itself a CMC live streaming feed.

## 8. Architecture and implementation approach

Keep the current Node/vanilla-JS stack for recovery. A framework migration is not required to fix the core failures. Use small modules and one source of domain truth; evaluate TypeScript or a component framework only after stabilization if ongoing UI complexity justifies it.

```text
Browser workspaces
  -> versioned application API
     -> normalized observation/analysis service
        -> CMC gateway: capability check, cache, batching, quota ledger
        -> pure calculation and structured claim engine
        -> observation / event / receipt store
Worker -> same gateway and engine -> durable observations/events
Browser polling or SSE <- stored updates
```

Suggested boundaries: `server/config`, `server/routes`, `server/cmc`, `server/normalizers`, `server/workers`, `server/storage`; `lib/analysis`, `lib/claims`, `lib/receipts`; `public/js/state`, `api`, `router`, `views`, `components`, `formatters`. Keep extraction incremental and tests around the contracts that cross these boundaries.

For one instance, SQLite with a compatible driver and a persistent volume is an option; do not assume every Node version allowed by the present package has built-in SQLite. For hosting with ephemeral disks or multiple instances, prefer a durable managed database. Put large raw captures in bounded durable storage if needed. Neither Redis nor microservices is necessary for the first reliable release.

Persist source observations independently from analysis runs. A threshold change recomputes analysis without creating a new market observation. Give ingestion an idempotency key and a single-flight worker lock. Retain historical policy versions so old events can be explained. Track worker heartbeat, successful fetch time, upstream errors, store failures, credit consumption, and scan progress.

Expose liveness separately from readiness/capability: an HTTP process responding does not prove that CMC data is available. Keep API credentials server-side, restrict accepted query parameters and sizes, rate-limit expensive public operations, and avoid secret-bearing logs. Own-key public demos need a bounded shared upstream budget.

## 9. UX and accessibility rules

Use ordinary research language: “observed spread,” “missing timestamp,” “issuer share,” and “response hash.” Reserve red for an actual qualified alert; stale and insufficient data need separate labels. Every number needs units, scope, and time where relevant.

Use real buttons, labeled inputs, semantic table headers/captions, visible focus, keyboard access, and predictable focus after navigation/dialogs. Do not communicate status by color alone. Follow the native HTML accessibility baseline. [MDN HTML accessibility guidance](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Accessibility/HTML)

Test narrow and wide screens, 200% zoom, long names, large/small prices, no CDN access, empty results, and errors. Respect reduced-motion preferences. Avoid continuously animated counters, fake tickers, hidden scrollbars, and dense 10px-only copy. Build/localize required styles for reliability; fonts need a readable local fallback.

## 10. Delivery phases and cut lines

Effort estimates below are planning ranges for one developer, not a guarantee. Unknown live-response issues may expand them.

| Phase | Deliverable | Exit gate | Indicative effort |
|---|---|---|---|
| A: submission rescue | Startup repaired, truthful UI, exact asset lookup, safe metric display, one live evidence export | Complete one genuine asset journey and labeled demo fallback | 4–8 focused hours; reduce scope if less time remains |
| B: dependable MVP | Correct adapter/status/claims, full selected scan coverage, coherent compare/watchlist, meaningful tests | No known P0; all retained features pass acceptance checks | 3–5 working days |
| C: monitoring product | Durable observations, versioned rules, deduplicated events, replay, quotas/operations | Restart recovery and reproducible event history demonstrated | 1–2 weeks |
| D: expansion | Issuer drilldown, holdings, collaboration, optional agent tools | Validated user need and clean contracts | Milestone-based |

**If only 2–3 hours are available:** remove broken/unsupported panels; deliver search → one passport → trace → JSON export, plus a clearly labeled demo. Hide free-text verification, composite scores, fake 30-day drift, portfolio risk, and general crypto dashboards. A recording is acceptable under the supplied brief, but it must show running code and genuine API evidence.

**If 4–8 hours are available:** add correct watchlist and two-asset compare only after the evidence journey works. Do not spend the deadline on a new framework, account system, AI chat, chain indexing, or a new visual identity.

## 11. Improvements ranked by value

| Improvement | Why useful | Dependency | Recommendation |
|---|---|---|---|
| Reproducible evidence export | Makes the project's claim inspectable | Correct observations and hashing | Highest priority |
| Missing-data explanation | Helps researchers avoid false conclusions | Unified evidence model | Highest priority |
| Replay a captured incident | Makes investigation and demos repeatable | Immutable captures and timestamps | Strong next differentiator |
| Explain what changed | Turns history into a useful workflow | Deduplicated history/events | Strong next differentiator |
| Shared issuer exposure view | Reveals repeated issuer dependence across assets | Correct issuer mappings and coverage | Useful MVP extension |
| Quota/capability panel | Keeps the product usable after the event | Gateway ledger | High operational value |
| MCP/read-only research tools | Lets agents retrieve structured evidence | Stable analysis API and bounded access | Later; expose search, passport, compare, events |
| AI-written research brief | Can explain structured evidence with references | Deterministic engine and cited inputs | Later; no invented calculations or legal verdicts |
| Actual holdings/PnL | Broadens use beyond research | Token units, transactions, prices, costs | Separate substantial phase |
| Automatic trading/arbitrage | Needs execution and legal/access information absent here | Entirely different system | Exclude from this product scope |

Keep the hackathon track RWA even if a future agent consumes the same evidence API. A second track is not needed to justify optional automation.

## 12. Submission and demo plan

Use an evidence-based checklist, not prechecked marketing claims:

- Public repository reachable from a signed-out browser, with a license decision and no credentials/backups in the published set.
- README installs/runs the actual version, states the real test count and external frontend dependencies, and identifies the new CMC integration.
- Working demo, deployment, or recording of the tested journey.
- One selected track: Real World Assets.
- Explicit list of endpoints actually called; separately label planned/optional endpoints.
- At least one genuine sanitized CMC request and successful response, visible in the demo and documented as appropriate.
- Short factual note on what CMC enabled and limitations actually encountered; do not copy undocumented complaints.
- DoraHacks submission link and an X post linking the submission and video with `#BuildwithCMC`, per the supplied brief. Drafting is separate from publishing.

Suggested 2–3 minute recording: state the research question; find one verified live asset; inspect two wrappers and qualified spread; explain a missing-data limitation; show a real API trace; export and reproduce a receipt; finish with one clear limitation and track selection. Do not rely on a spectacular divergence being present that day. A clearly labeled replay or demo scenario can demonstrate alerts after showing the real call.

Good feedback topics from this audit: whether timestamp scope is clear, how unit comparability is represented, ability to obtain historical RWA observations, and how plan restrictions are communicated. Report only what the real integration demonstrates. The normalizer currently has bugs of its own; those are not evidence that the API is defective.

## 13. Definition of done

A stranger can launch the app, distinguish illustrative from genuine data immediately, select an exact asset, understand eligible and missing observations, inspect the request behind a metric, and export the same analysis they saw. A failed refresh cannot turn unknown data into green status. Every visible feature has a working interaction or is removed. Retained history survives according to the explicitly chosen deployment model. Submission evidence is genuinely captured and the checklist is verifiable.

The audit used the modern-web-guidance skill's search step. Retrieval of an optional guide was blocked by automatic approval review because elevated third-party package execution was not approved; that package step was skipped. Official documentation and direct code/runtime inspection supported this plan. No deployment, credential changes, public posting, or application repair occurred.
