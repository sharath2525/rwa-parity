<p align="center">
  <img src="public/favicon.svg" alt="RWA Parity Logo" width="64" height="64">
</p>

<h1 align="center">RWA Parity</h1>
<p align="center"><strong>Real-World Asset Market Intelligence &amp; Parity Verification</strong></p>

<p align="center">
  <a href="https://dorahacks.io/hackathon/coinmarketcap-api-202611/"><img src="https://img.shields.io/badge/Build%20with%20CMC-Round%202%20(RWA%20Track)-5046E5?style=flat-square" alt="Build with CMC Round 2"></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20%20Zero--Deps-08783E?style=flat-square" alt="Node.js >= 20">
  <img src="https://img.shields.io/badge/Python-3.13%20Stdlib-3776AB?style=flat-square" alt="Python 3.13">
  <img src="https://img.shields.io/badge/SHA--256-Dual--Runtime%20Verified-18181B?style=flat-square" alt="SHA-256 Verified">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-625B50?style=flat-square" alt="MIT License"></a>
</p>

**RWA Parity** is a full-stack market-intelligence, analytics, and forensic verification terminal for tokenized Real World Assets (RWAs), built for the **Real World Assets** track of **Build with CMC: API Hackathon Round 2** (`#BuildwithCMC`). It runs natively on **Node.js `>= 20`**, **Vanilla ES JavaScript**, **HTML5**, **CSS3**, and **Python 3.13** with zero external npm/pip dependencies and zero TypeScript/build steps.

---

## Why Tokenized RWAs Need Parity Verification

Tokenized wrappers sharing a single CoinMarketCap `rwa_id` frequently mix incompatible units, synthetic derivatives, duplicate symbols, and fragmented liquidity:

- **Unit & Scale Mixing:** CMC's Gold group (`rwa_id=1`) combines 1 troy oz spot wrappers (`PAXG`, `XAUt`, `XAUM` ≈ \$3,615) with ~1 gram tokens (`CGO`, `VNXAU` ≈ \$117) and derivatives (`XAU`). Naive `(max - min) / mean` alerts fabricate phantom `>185%` arbitrage signals.
- **Equity Wrapper Divergence:** SpaceX (`rwa_id=9`) mixes differently scaled pre-IPO share split wrappers (`PreStocks` vs `Backed` / `Ondo`), while `QQQ` (`rwa_id=118`) exposes duplicate symbols across issuers (`Hyperliquid` vs `Robinhood`) alongside unlisted tokens (`crypto_id: 39839`).
- **Missing Timestamps & Thin DEX Pools:** Group-level `last_updated` timestamps and sub-\$50k DEX liquidity (`THIN_DEX_LIQUIDITY`) create false confidence if illiquid pools or stale quotes are not isolated.

### What RWA Parity Does

| Capability | How It Works |
|---|---|
| **Two-Tier Spread Qualification** | Emits `cross_token_spread_pct` **only** for formally verified denominators (`GOLD_UNITS`: `PAXG`, `XAUt`, `XAUM`); isolates derivatives (`DERIVATIVE_SYNTHETIC`), unpriced tokens (`UNPRICED_INACTIVE`), and `>15%` scale outliers (`SCALE_OUTLIER`) into separate diagnostic `unverified_cluster_spread_pct` metrics. |
| **On-Chain DEX & Execution Depth** | Resolves blockchain contracts via `/v2/cryptocurrency/info` and probes live DEX pool depth (`/v4/dex/spot-pairs/latest`), feeding the **Execution Route & Slippage Calculator** (`THIN_DEX_LIQUIDITY < $50k`). |
| **Multi-Asset Discovery & Visualization** | Renders a TradingView-style `24h %` squarified **Heatmap** (plus `Parity`, `Spread`, `Liquidity`, `By Sector`, `Expand ⤢`, and an **Unweighted Market Cap** strip), **Bubble Map**, **Market Breadth Gauge** (`↑ / ↓ / → / n/a`), **Sector Performance Bars**, **14d OHLC Candlesticks**, and `All 4.8k Stocks` expansion via `0`-credit `/v5/real-world-assets/map`. |
| **BTC/ETH Benchmarking & 7-Lens Screener** | Slices one cached `count=90` daily OHLCV query across `14D / 30D / 90D` windows with strict overlapping-date Pearson correlations, **6 Evidence-Backed Intelligence** cards, and a **7-Lens Opportunity Screener**. |
| **Portfolio, Watchlist & Dual Compare** | Tracks manual local holdings (**Allocation HHI**, **Asset Allocation Donut**, Sector/Issuer exposure, 4 stress shock scenarios), cooldown-gated **Watchlist Alerts**, 4-asset basket comparison, and **Same-Asset Wrapper Dissection**. |
| **Dual-Runtime SHA-256 Receipts & MCP** | Computes byte-identical ECMA-262 canonical JSON + SHA-256 signatures verifiable in both **Node.js** and **Python 3.13** (`POST /api/python-verify`, CLI, and stdio MCP server `python/mcp_server.py`). |

---

## Screenshots

| Dark Editorial Monitor & `24h %` Heatmap | Warm Parchment Light Mode |
|---|---|
| ![RWA Parity Dark Monitor and 24h Heatmap](docs/screenshots/rwa-monitor-dark.png) | ![RWA Parity Light Monitor](docs/screenshots/rwa-monitor-light.png) |

| Bubble Map (Volume × 24h % × Market Cap) | Evidence-Backed Intelligence & BTC/ETH Matrix |
|---|---|
| ![RWA Bubble Map](docs/screenshots/bubble-map-dark.png) | ![Screener and BTC/ETH Correlation](docs/screenshots/screener-btc-dark.png) |

| Portfolio Allocation Donut & Stress Scenarios | Slide-Over Asset Passport (Gold Verified Parity) |
|---|---|
| ![Portfolio Exposure Analyzer](docs/screenshots/portfolio-light.png) | ![Gold Asset Passport Drawer](docs/screenshots/passport-gold-dark.png) |

---

## Workspaces & Analytical Engine Details

### 7 Interactive Workspaces + Slide-Over Asset Passport
1. **RWA Monitor (`#view-explore`):** Live ticker strip (`BTC Dominance`, `Global Cap`, `CMC Fear & Greed`, top RWAs), 5 executive KPI cards (`Market Breadth Gauge` with positive/negative/unchanged/`n/a` denominator breakdown), 6 clickable **Sector Performance Bars** (equally-weighted mean 24h % across quoted groups per sector), advanced filters (`Cap`, `24h Perf`, `Multi-Issuer / TradFi`), **Squarified Heatmap / Bubble Map**, **Priority Queue**, **24h Movers & Turnover**, **Issuer Concentration (HHI) Leads**, **14d OHLC Candlesticks**, and sortable **Universe Table** with 1-second live tick delta flashes.
2. **Slide-Over Asset Passport (`#passportDrawer`):**
   - **Overview:** Market Session Gap (`America/New_York` open/closed context without dropping crypto quotes), Execution Route & Slippage calculator, Wrapper Price Divergence dumbbell chart, linked representations table, DEX pool liquidity cards, custom monitoring thresholds, and related sector assets.
   - **History:** Rolling Median/MAD anomaly score, transition event ledger, and 14d daily wrapper spread reconstruction.
   - **Evidence Lab:** 5-gate Evidence Completeness Score (`0–100`, explicitly not a custody/safety score), Deterministic Claim Verifier, JSON/Markdown receipt export, and Node.js + Python 3.13 dual-runtime SHA-256 check.
   - **API Trace:** Raw CoinMarketCap request parameters, HTTP latency, cache state, SHA-256 response hash, and formatted JSON excerpts.
3. **Screener & BTC Matrix (`#view-benchmarks`):** 6 balanced **Evidence-Backed Intelligence** cards, normalized `14D / 30D / 90D` RWA vs BTC/ETH curves, strict date-aligned Pearson **Correlation Matrix**, and **7-Lens Opportunity Screener** (`Qualified Spread`, `Diagnostic Dispersion`, `Momentum 24h`, `Liquidity Leaders`, `Issuer HHI Risk`, `Historical MAD`, `Emerging Liquid`) with CSV export.
4. **Watchlist & Alerts (`#view-monitor`):** Mode-scoped local surveillance (`Price ≥`, `Price ≤`, `24h Volume Floor`, `Cooldown min`) with deterministic alert logging and acknowledgement.
5. **Dual Compare (`#view-compare`):** Compare up to **4 RWA passports** (with weighted systemic **Basket Issuer HHI**) or dissect every wrapper token inside one RWA (`Same-Asset Wrapper Dissection`).
6. **Portfolio Exposure (`#view-portfolio`):** Local USD or token holdings, **Portfolio Allocation HHI** (strictly distinct from CMC trading-volume HHI), multi-segment **Allocation Donut**, sector/issuer breakdown, 4 shock scenarios (`Global Equity -10%`, `BTC -15%`, `Gold +5%`, `Parity +1%`), CSV export, and print view.
7. **Issuers & Data / API Usage (`#view-issuers`, `#view-system`, `Methodology`):** Official CMC issuer cards with cached search & sort filters, linked RWA reverse-lookups, live `/v1/key/info` quota bar, per-endpoint credit/SWR telemetry table, retained capture browser, and formula reference modal.

### Key Quantitative Rules (`lib/analysis.js`, `lib/evidence.js`, `python/parity_analytics.py`)
- **Qualified & Cluster Spread:** $\text{Spread \%} = \frac{P_{\max} - P_{\min}}{\bar{P}} \times 100$ (missing quotes stay `null`, never coerced to `0`).
- **Issuer Volume Concentration:** $\text{HHI} = \sum_i \left(\frac{V_i}{V_{\text{total}}}\right)^2$ when volume coverage permits.
- **Scale Outlier Guard:** Median spot price computed across `SPOT_WRAPPER` candidates; deviations $>15\%$ are labeled `SCALE_OUTLIER`.
- **Freshness & Skew Gate:** Qualified spread requires positive USD quotes, age $\le 15\text{ min}$, and inter-wrapper timestamp skew $\le 5\text{ min}$.

---

## Architecture & Repository Layout

```mermaid
flowchart LR
  UI["Browser SPA (HTML5 + CSS3 + Vanilla JS + WebMCP)"] -->|/api/*| SRV["server.js (Node.js HTTP + CSP + Worker)"]
  SRV --> SVC["lib/service.js & lib/analysis.js"]
  SVC --> GW["lib/cmc.js (IPv4 keepAlive + SWR Cache + Single-Flight)"]
  GW -->|X-CMC_PRO_API_KEY server-side| CMC["CoinMarketCap Pro API (v5 RWA, v4 DEX, v2 Crypto, v3 F&G, v1 Metrics/Key)"]
  SVC --> EV["lib/evidence.js (Rolling MAD + SHA-256 Receipts)"]
  SVC --> ST["lib/store.js (Bounded Captures -> data/parity-v2.json)"]
  EV <-->|POST /api/python-verify| PY["python/ (Python 3.13 CLI Auditor, MCP Server, Antigravity Agent)"]
```

```text
├── api/index.js          # Vercel Node.js serverless entrypoint
├── vercel.json           # Vercel routing & function bundle config
├── render.yaml           # Render persistent worker deployment blueprint
├── server.js             # Native HTTP server, CSP, worker & /tmp serverless fallback
├── lib/                  # Zero-dep core: cmc.js, service.js, analysis.js, evidence.js, store.js, demo-data.js
├── public/               # Vanilla ES SPA: index.html, styles.css, app.js, favicon.svg
├── python/               # Python 3.13 stdlib verifier, CLI, stdio MCP server & optional Antigravity agent
├── scripts/              # probe-cmc.js, release-check.js, verify-receipt.js, audit-history.js
├── test/                 # 33 Node.js unit, transport, SWR cache & integration tests
└── docs/                 # API_EVIDENCE.md, CMC_API_FEEDBACK.md, VERCEL_DEPLOY.md, screenshots/
```

---

## CoinMarketCap Endpoints Used & What CMC Enabled

| Endpoint | Observed Plan Behavior | Use in RWA Parity |
|---|---|---|
| `GET /v5/real-world-assets/assets/list` | HTTP `200` (`1` credit) | Ranked RWA catalog (`tokenized_market_cap`, `250/page`) |
| `GET /v5/real-world-assets/quotes/latest` | HTTP `200` (`1` credit) | Single & batched `100`-ID wrapper quotes; atomic replay capture |
| `GET /v5/real-world-assets/info` | HTTP `200` (`1` credit) | Underlying metadata, `rwa_rank`, `cik`, `primary_exchange`, `tradfi_markets` |
| `GET /v5/real-world-assets/map` | HTTP `200` (`0` credits) | Search index & `All 4.8k Stocks` pagination (`4,686` equities observed) |
| `GET /v5/real-world-assets/issuers/list` | HTTP `200` (`1` credit) | Institutional issuer directory & official issuer logos |
| `GET /v5/real-world-assets/issuers` | HTTP `200` (`1` credit) | Single-issuer detail modal |
| `GET /v5/real-world-assets/market-pairs/list` | HTTP `403` on Startup (`0` credits) | Optional venue check; degrades gracefully with Growth+ notice |
| `GET /v5/real-world-assets/quotes/historical` | HTTP `403` on Startup (`0` credits) | Probed once; triggers `/v2/cryptocurrency/ohlcv/historical` fallback |
| `GET /v2/cryptocurrency/info` | HTTP `200` (`1` credit) | `64x64` PNG logos (`skip_invalid=true`), contracts & whitepapers |
| `GET /v2/cryptocurrency/quotes/latest` | HTTP `200` (`1` credit) | Batched `1h`/`24h`/`7d` changes & `num_market_pairs` |
| `GET /v2/cryptocurrency/ohlcv/historical` | HTTP `200` (`1` credit) | 14d OHLC candlesticks & shared `90d` BTC/ETH correlation matrix |
| `GET /v4/dex/spot-pairs/latest` | HTTP `200` (`1` credit) | On-chain DEX pool liquidity & `THIN_DEX_LIQUIDITY` gate |
| `GET /v1/global-metrics/quotes/latest` | HTTP `200` (`1` credit) | Macro BTC dominance, global cap & 24h volume |
| `GET /v3/fear-and-greed/latest` | HTTP `200` (`1` credit) | Live sentiment regime gauge in ticker & Macro panel |
| `GET /v1/key/info` | HTTP `200` (`0` credits) | Monthly credit limits & remaining allowance checks |

- **What CMC Made Possible:** Unified `rwa_id` wrapper grouping across issuers (`GOLD`, `NVDA`, `SPCX`, `QQQ`), zero-credit global catalog discovery via `/v5/real-world-assets/map`, and cross-product enrichment connecting `v5` RWA assets directly into `v2` logos/OHLCV and `v4` Uniswap DEX pool depth within a strict `CMC_DAILY_BUDGET`.
- **Evidence & Feedback:** Full dated HTTP captures, SHA-256 traces, and reproducible API feedback appear in [docs/API_EVIDENCE.md](docs/API_EVIDENCE.md) and [docs/CMC_API_FEEDBACK.md](docs/CMC_API_FEEDBACK.md).

---

## Setup & Deployment (Local, Vercel & Render)

Requires **Node.js `>= 20`** and optionally **Python `3.13+`** (standard library only — nothing to `npm install` or `pip install`).

```powershell
git clone https://github.com/sharath2525/rwa-parity.git
cd rwa-parity
Copy-Item .env.example .env
# Edit .env and set CMC_API_KEY=<your-coinmarketcap-api-key> (optional; Demo mode works without a key)
npm start
```

Open `http://127.0.0.1:3000`.

- **Deploy to Vercel (Serverless):** Ready out of the box via [vercel.json](vercel.json) and [api/index.js](api/index.js) (automatically uses writable `/tmp/rwa-parity-data`). See [docs/VERCEL_DEPLOY.md](docs/VERCEL_DEPLOY.md) for environment variables and step-by-step instructions.
- **Deploy to Render (Persistent Worker):** Ready via [render.yaml](render.yaml) (`node server.js`, health check `/api/status`, optional mounted `DATA_DIR`).

### Environment Variables (`.env.example`)

| Variable | Default | Purpose |
|---|---|---|
| `CMC_API_KEY` | *(empty)* | Server-side CoinMarketCap Pro API key (never exposed to clients) |
| `HOST` | `127.0.0.1` | Bind host (`0.0.0.0` in Render deployment) |
| `PORT` | `3000` | HTTP port (`10000` in `render.yaml`) |
| `CMC_DAILY_BUDGET` | `3000` | Maximum app credits permitted per UTC day before gating |
| `DATA_DIR` | `./data` | Persistent storage path (`/tmp/rwa-parity-data` fallback on Vercel) |
| `DISABLE_WORKER` | `0` (`1` on Render/Vercel) | Disables 15-minute background capture worker when `1` |

---

## Demo, Live, and Replay Modes

- **Demo Mode (`mode=demo`):** 20 deterministic illustrative fixtures across all 6 RWA sectors (`lib/demo-data.js`) with zero external requests — clearly tagged `DEMO · ILLUSTRATIVE FIXTURES (NOT LIVE)`.
- **Live Mode (`mode=live`):** Real-time CoinMarketCap data over IPv4 TLS (`lib/cmc.js`) protected by SWR caches (`3m/10m` quotes, `5m/15m` macro, `10m/30m` DEX, `1h/6h` list, `24h/48h` `/info` & `/map`), negative `403`/`404` caching, single-flight coalescing, and priority Top-50 progressive loading.
- **Replay Mode (`mode=replay`):** Deterministic audit of retained real CoinMarketCap captures from `data/parity-v2.json` at their exact historical timestamps — operational even after hackathon API key expiration.

---

## Verification & Testing Commands

```powershell
# Syntax checks + 33 Node.js unit, transport & API integration tests
npm run check

# Release hygiene & secret scan across staged files
npm run release-check

# Probe live CMC endpoints over IPv4 (never prints API key)
npm run probe-cmc

# Independent Python 3.13 verification suite (5 tests), receipt CLI & stdio MCP server
python -m unittest discover -s python -p "test_*.py" -v
python python/cmc_research_cli.py verify-receipt data/receipt-check.json
python python/cmc_research_cli.py audit-store --limit 10
python python/mcp_server.py
```

---

## Data & Analytical Limitations

- **Denominator Verification Required:** Only verified unit profiles (`GOLD_UNITS`: `PAXG`, `XAUt`, `XAUM`) emit `cross_token_spread_pct`; unverified groups expose diagnostic `unverified_cluster_spread_pct` only and are not actionable arbitrage alerts.
- **CMC Sector Distribution:** Live `/v5/real-world-assets/assets/list` indexes `commodity`, `stock`, and `etf` directly while returning `0` direct groups for `government_security`, `currency`, and `real_estate` (Treasury ETFs like `TLT` appear under `etf`).
- **Startup Tier Boundaries & Market Hours:** `/v5/real-world-assets/quotes/historical` and `/market-pairs/list` return `403` on Startup keys; `session_context` flags NYSE/NASDAQ closing hours (`America/New_York`) for analyst context without suppressing live quotes.
- **Read-Only Scope:** Browser-local Watchlist alerts run only while the tab stays open; Portfolio & Execution tools provide analytical metrics only with zero wallet signing or custody.

---

## License

Licensed under the [MIT License](LICENSE).
