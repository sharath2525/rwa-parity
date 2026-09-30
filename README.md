# RWA Parity

**One asset. Every difference.** RWA Parity is a research workspace for tokenized real-world assets. It groups wrappers by CoinMarketCap's `rwa_id`, checks which prices can actually be compared, and makes the source response and calculation inspectable. Built for the **Real World Assets** track of [Build with CMC](https://dorahacks.io/hackathon/coinmarketcap-api-202609/).

The live Gold example makes the problem tangible. CMC groups tokens quoting about $4,160 per troy ounce alongside tokens quoting about $134 per smaller, unreviewed unit. A naive price spread would be enormous. Parity includes only three issuer-documented one-ounce tokens in its *qualified* spread and shows every excluded wrapper with its reason. CMC grouping alone does not prove equal legal rights or token units.

![Live Gold passport showing the qualified spread and evidence coverage](docs/live-gold.png)

[View the captured live API trace](docs/live-trace.png) · [See an observation replay](docs/replay-gold.png) · [Read the dated response excerpt](docs/API_EVIDENCE.md)

## Run

Requires Node.js 20 or later; there are no npm runtime dependencies.

```powershell
Copy-Item .env.example .env
# Put your own CMC_API_KEY in .env for live data. Without it, Demo still runs.
npm start
```

Open `http://127.0.0.1:3000`. The key stays server-side. Demo is explicitly illustrative; Live uses the configured key; Replay uses retained real quote captures at their capture time. The source selector never silently falls back to fabricated data. Run `npm run check` for syntax checks and contract tests. `npm run audit-history` reports duplicate legacy observations without changing them.

`CMC_DAILY_BUDGET` defaults to **250 provider credits per UTC day for this app**. The gateway also reads `/v1/key/info` and treats the smaller of the account allowance and subkey cap as the effective allowance. A captured check on 30 September showed a 450,000 monthly account allowance and a 10,000 monthly cap for this key; these are account-specific observations, not defaults or a promise of future access. Catalog results cache for one hour, quotes for three minutes, and concurrent identical requests share one upstream call. The 15-minute server worker samples the top 50 catalog assets while the process runs. Set `DISABLE_WORKER=1` for local testing; use a persistent `DATA_DIR` for durable monitoring in a deployment.

## Product workflow

1. **Explore:** Browse a paginated CMC catalog, filter, search, and scan loaded assets. Research leads rank observed issuer-volume concentration only where wrapper volume coverage is sufficient. Rows with missing provider identity are marked unavailable for investigation.
2. **Investigate:** Read wrapper prices, reviewed units, timestamp scope, exclusions, a qualified spread, issuer volume concentration, and five visible evidence gates. Threshold changes recalculate the same captured observation without another API call.
3. **History and changes:** Read retained v2 quote captures. Replay compares a selected capture with its preceding distinct observation under the same rule. Threshold crossings, evidence loss/restoration, issuer-share movement, and rolling median/MAD anomalies use prior comparable samples. Gaps over one hour do not fabricate crossings.
4. **Evidence lab:** Evaluate one selected numeric claim against the displayed observation. Export a JSON passport containing the analysis and raw source responses, or a Markdown research brief. Verify the JSON's canonical SHA-256 hashes with `npm run verify-receipt -- path/to/passport.json` or the in-app file picker. Hashes detect changes; they are not CMC signatures.
5. **Monitor and compare:** Save a browser-local watchlist and up to three comparisons per source mode. Browser notifications, if enabled, require the page to be open and a fresh check to run. This is a research watchlist, not a holdings or P&L portfolio.
6. **Issuer directory:** Inspect provider-reported issuer records. Venue evidence is optional and explicitly reports when the endpoint is unavailable on the configured plan.

Live qualified unit review currently covers PAXG, XAUt, and XAUM in the Gold group. Other live groups can still be investigated for identity, issuer composition, timestamp coverage, and raw prices, but their unit-unverified prices do not generate qualified parity alerts. This limitation is deliberate and visible throughout the app.

## Calculations and data contract

`spread % = (maximum − minimum) / mean × 100`, applied to fresh, positive USD prices normalized to a reviewed common unit. Two eligible wrappers are required; an individual or asset timestamp older than 15 minutes fails, and eligible quote timestamps more than five minutes apart fail as a group. Asset-level timestamps are marked as such. Default bands are Watch at `≥0.5%` and Spread alert at `≥1%`. Null means unknown, never zero. The displayed CMC tokenized aggregate is a separate field, not an independent underlying market benchmark. Issuer HHI uses reported wrapper volume shares; missing volumes leave concentration unknown.

The completeness score counts five displayed field gates and is not a safety, credit, custody, liquidity, or investment score. The tool cannot attest to reserves, redemption rights, legal equivalence, or executable arbitrage. Raw price dispersion can mix units and is shown only as a diagnostic.

## CMC endpoints

The server contains these explicitly wired requests. Availability varies with the key's plan; an endpoint listed here is not represented as a successful call unless evidenced below.

| Endpoint | Actual use |
|---|---|
| `/v5/real-world-assets/assets/list` | Paginated catalog |
| `/v5/real-world-assets/quotes/latest` | Single and batched wrapper quotes; source captures |
| `/v5/real-world-assets/info` | Asset details on investigation |
| `/v5/real-world-assets/map` | Name/symbol identity search |
| `/v5/real-world-assets/issuers/list` | Issuer directory |
| `/v5/real-world-assets/issuers` | One issuer's metadata |
| `/v5/real-world-assets/market-pairs/list` | Optional on-demand venue coverage |
| `/v1/key/info` | Actual account and key allowances |

See [a real, redacted API response](docs/API_EVIDENCE.md) and the [official RWA reference](https://coinmarketcap.com/api/documentation/pro-api-reference/real-world-assets). The Live API Trace includes actual parameters, response time, HTTP status, provider status, raw-response hash, and excerpt. No real key or private raw capture is included in the repository-ready files.

## Architecture and deployment

`server.js` serves a static, dependency-free frontend and a same-origin API. `lib/cmc.js` manages provider calls and credit limits; `lib/service.js` handles identity and workflows; `lib/analysis.js` calculates qualified results; `lib/evidence.js` handles events, claims, and receipts; `lib/store.js` atomically retains bounded quote captures. The v1 `data/snapshots.json` remains untouched and is excluded from v2 history because its comparison rules were different. Storage is local; `DATA_DIR` must be placed on a persistent volume in production. A sleeping free web host cannot run continuous monitoring or provide durable captures.

The current `render.yaml` defines a **free web preview only**. It does not make the monitoring claim durable. See [deployment and submission steps](docs/RELEASE.md) before using a public link. Run the service behind HTTPS and configure the key as a secret environment variable on the host. `GET /api/status` is liveness/status; `GET /api/ready` reports whether live quotes have succeeded in this process.

## API feedback from implementation

- The first live catalog page contained a record without `rwa_id`; the app marks it as missing identity and excludes it from scanning instead of guessing.
- Asset-level `last_updated` is supplied for the group, while individual wrapper timestamps were absent in the observed Gold response. That limits the precision of freshness conclusions.
- Tokenized prices inside one `rwa_id` can reflect different quantities. A provider field for each token's denominator or unit would enable broader safe comparison.
- The RWA endpoint family did not supply a dedicated historical quote route in this integration, so this app records observations itself. Continuous history requires durable storage and an awake worker.
- Optional venue coverage has its own availability state because plan restrictions and missing routes must not become simulated data.

These are observations from this build, with scope noted. They are not claims about every CMC plan or every asset.

The [recovery plan](docs/RECOVERY_PLAN.md) and [implementation backlog](docs/IMPLEMENTATION_BACKLOG.md) record the audit and further engineering work. The [release checklist](docs/RELEASE.md) states what has and has not been published or submitted.
The [unit review guide](docs/UNIT_REVIEW.md) lists the exact evidence needed to add more qualified live assets without guessing token ratios.
