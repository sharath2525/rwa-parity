# CoinMarketCap API Developer Feedback (`Build with CMC: Hackathon Round 2`)

Constructive, reproducible technical observations gathered while building **RWA Parity** across `/v5/real-world-assets/*`, `/v2/cryptocurrency/*`, `/v4/dex/*`, `/v3/fear-and-greed/latest`, `/v1/global-metrics/*`, and `/v1/key/info` on **26–27 November 2026**.

---

## 1. What the CoinMarketCap API Enabled

1. **Canonical `rwa_id` Multi-Wrapper Grouping:** Mapping heterogeneous token wrappers (`PAXG`, `XAUt`, `XAUM`, `CGO`, `VNXAU`, `XAUT0`, `XAU`) under one shared `rwa_id` enabled institutional cross-issuer dispersion tracking without brittle regex or ticker guessing.
2. **Zero-Credit Full-Catalog Discovery (`/v5/real-world-assets/map`):** Paginating `4,686` live tokenized equity entries at `0` credits lets Startup-tier apps offer global symbol lookup (`All 4.8k Stocks`, `TLT`) while reserving paid calls for active screening and analytics.
3. **Cross-Product Graph Composition:** Bridging RWA `tokens[].crypto_id` into `/v2/cryptocurrency/info` (contracts & `64x64` logos), `/v4/dex/spot-pairs/latest` (Uniswap v3 depth), and batched `/v2/cryptocurrency/ohlcv/historical` (`90`-day daily bars for `BTC`/`ETH`/RWAs in `1` credit) powers multi-asset correlation and liquidity root-cause analysis on a tight credit budget.

---

## 2. Reproducible API Friction & Improvement Suggestions

### A. Missing Token-Level Denominator / Unit Metadata on `/v5/real-world-assets/quotes/latest`
- **Observed Behavior:** `rwa_id=1` (`GOLD`) groups `1 troy oz` tokens (`PAXG` `$3,658`, `XAUt` `$3,661`) together with `~1 gram` tokens (`CGO` `$117.75`, `VNXAU` `$116.56`) and synthetic derivatives (`XAU` by `NA (Derivatives)`) under one group, without a `unit_scale`, `unit_name`, or `is_derivative` field on `tokens[]`.
- **Impact:** Naive `(max - min) / mean` calculations across `tokens[]` fabricate `>185%` phantom parity alerts on Gold and Equities (`SPCX` share split wrappers).
- **Suggestion:** Add optional `unit_denominator` (e.g., `"1_troy_oz"`, `"1_gram"`, `"1_share"`, `"fractional"`) and `instrument_type` (`"spot_backed"`, `"bridged_omnichain"`, `"synthetic_perp"`) fields to `/v5/real-world-assets/quotes/latest` and `/assets/list`.

### B. Group-Level `last_updated` vs. Per-Wrapper Timestamps
- **Observed Behavior:** Inside `/v5/real-world-assets/quotes/latest`, quotes often carry `last_updated` only at the parent `rwa_asset` object rather than fresh per-token timestamps inside `tokens[]`.
- **Impact:** Prevents detecting whether one specific illiquid wrapper stopped updating hours earlier than the high-volume leader (`PAXG`).
- **Suggestion:** Include `tokens[].quote.USD.last_updated` on every wrapper row consistently.

### C. Catalog Identity Gaps (`rwa_id: null`), Unlisted Tokens, & Symbol Multiplicity
- **Observed Behavior:**
  - Live `/v5/real-world-assets/assets/list` entry `HON` (Honeywell International Inc) returned `tokenized_market_cap: $52.47M` with `rwa_id: null`.
  - `rwa_id=118` (`QQQ`) returned multiple tokens with identical `symbol: "QQQ"` across different issuers (`Hyperliquid` vs `Robinhood`) plus unlisted `crypto_id: 39839` (causing batch `/v2/cryptocurrency/info` failures unless `skip_invalid=true` is explicitly added), and `SILVER` included `symbol: null`.
- **Suggestion:** Guarantee non-null `rwa_id` for listed entries, enforce fallback `symbol` strings, and consider documenting `skip_invalid=true` prominently alongside `v5 -> v2` batch recipes.

### D. `/v4/dex/spot-pairs/latest` Query Parameter Semantics
- **Observed Behavior:** Querying `/v4/dex/spot-pairs/latest` without `dex_slug` fails with `HTTP 400`, and filtering by `base_asset_id=5176` (`XAUt`) returned unrelated `USDC/WETH` pools unless `base_asset_contract_address` was paired with strict local `base_asset_contract_address` verification. Meanwhile, `/v2/cryptocurrency/info` returned `"slug": "robinhood-placeholder"` for `NVDAon` (`38093`), preventing automatic DEX slug resolution.
- **Suggestion:** Support `base_asset_id` matching strictly without requiring `dex_slug`, and expose canonical chain/DEX slugs cleanly.

### E. Sector Taxonomy Empty Buckets & Startup-Tier Sub-Endpoint Boundaries
- **Observed Behavior:**
  - Filtering `/v5/real-world-assets/assets/list` by `government_security`, `currency`, or `real_estate` returns `0` groups directly (Treasury ETFs such as `TLT` live inside `etf`).
  - `/v5/real-world-assets/quotes/historical` and `/v5/real-world-assets/market-pairs/list` return `HTTP 403` on the Startup tier key.
- **Suggestion:** Clarify in v5 OpenAPI docs which `asset_type` values are currently populated, and allow basic `14d` summary read access on `quotes/historical` for hackathon Startup keys to eliminate reliance on `v2` crypto token proxy candles.
