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

**RWA Parity** is an institutional market-intelligence and forensic verification terminal for tokenized Real World Assets (RWAs), built for the **Real World Assets** track of **Build with CMC: API Hackathon Round 2** (`#BuildwithCMC`). It runs purely on **Node.js `>= 20`**, **Vanilla ES JavaScript**, **HTML5**, **CSS3**, and **Python 3.13** with zero third-party runtime dependencies or build bundlers.

---

## Why Same-Asset RWA Tokens Are Not Automatically Comparable

Tokenized wrappers grouped under a single CoinMarketCap `rwa_id` regularly mix incompatible physical denominators, derivative synthetics, and fragmented liquidity venues:

- **Unit & Scale Mixing:** CMC's Gold group (`rwa_id=1`) bundles 1 troy oz spot wrappers (`PAXG`, `XAUt`, `XAUM` ≈ \$3,615–\$3,658) with ~1 gram tokens (`CGO`, `VNXAU` ≈ \$117) and derivatives (`XAU`). Naive `(max - min) / mean` alerts fabricate phantom `>185%` arbitrage signals.
- **Equity Wrapper Divergence:** SpaceX (`rwa_id=9`) mixes pre-IPO share split units (`PreStocks` vs `Backed` / `Ondo`), while `QQQ` (`rwa_id=118`) carries duplicate ticker symbols across issuers (`Hyperliquid` vs `Robinhood`) alongside unlisted tokens (`crypto_id: 39839`).
- **Missing Timestamps & Thin DEX Pools:** Group-level `last_updated` timestamps and sub-\$50k DEX pools (`THIN_DEX_LIQUIDITY`) distort execution if treated as uniform spot quotes.

**How RWA Parity Solves It:** RWA Parity separates **verified-unit spreads** (`cross_token_spread_pct` via documented profiles like `GOLD_UNITS`) from **Tier-2 spot-cluster diagnostics** (`unverified_cluster_spread_pct`), excludes derivatives and `>15%` scale outliers, checks real on-chain Uniswap/DEX liquidity, tracks TradFi Market Session (`ET`) without suppressing live crypto quotes, and signs every analytical payload with **canonical V8 SHA-256 receipts** verifiable in both Node.js and Python 3.13.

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

## Main Features & 7 Workspaces

1. **RWA Monitor (`#view-explore`):**
   - Sticky live ticker strip (`BTC Dominance`, `Global Cap`, `CMC Fear & Greed`, top RWA prices/deltas), 5 executive KPI cards including an SVG **Market Breadth Gauge** (`positive↑` / `negative↓` / `flat→` / `n/a` denominator breakdown), and 6 clickable **Sector Performance Bars** (`Commodities`, `Equities`, `ETFs / Funds`, `Treasuries`, `Fiat FX`, `Real Estate`).
   - **Squarified Heatmap & Bubble Map:** Area-weighted treemap defaulting to a 7-step `24h %` diverging scale (`#A51D2D` → `#057A3F`) with `Parity`, `Spread`, `Liquidity`, `By Sector`, fullscreen `Expand ⤢`, official CMC medallion logos, and a dedicated **Unweighted / Unavailable Market Cap** strip (never assigning synthetic areas). Toggle cleanly to the **Bubble Map** (`Trading volume ->` vs `24h performance` vs `Market Cap` area).
   - **Priority Queue, 24h Movers & Turnover, HHI Leads, 14d OHLC Candlesticks, and Sortable Universe Table:** Supports `All 4.8k Stocks` expansion via `0`-credit `/v5/real-world-assets/map`, 1s live tick flashes, and drilldown into the accessible slide-over **Asset Passport** drawer (`Overview`, `History`, `Evidence Lab`, `API Trace`) with Execution Route calculator and Uniswap v3 pool depth.
2. **Screener & BTC Matrix (`#view-benchmarks`):** 6 symmetrical **Evidence-Backed Intelligence** cards, cached `14D` / `30D` / `90D` normalized RWA vs BTC/ETH curves, strict date-aligned Pearson **Correlation Matrix**, and **7-Lens Opportunity Screener** (`Qualified Spread`, `Diagnostic Dispersion`, `Momentum 24h`, `Liquidity Leaders`, `Issuer HHI Risk`, `Historical MAD`, `Emerging Liquid`) with CSV export.
3. **Watchlist & Alerts (`#view-monitor`):** Browser-local rule persistence per mode (`Price ≥`, `Price ≤`, `24h Volume Floor`, `Cooldown min`) with deterministic trigger ledger and acknowledgement.
4. **Dual Compare (`#view-compare`):** Side-by-side 4-asset comparison with weighted systemic **Basket Issuer HHI**, plus **Same-Asset Wrapper Dissection** across every wrapper token in a single `rwa_id`.
5. **Portfolio Exposure (`#view-portfolio`):** Local USD/token holdings, **Allocation HHI** (strictly distinct from CMC volume HHI), multi-segment SVG **Allocation Donut**, sector/issuer bars, and 4 deterministic shock stress scenarios.
6. **Issuers Directory (`#view-issuers`):** Official CMC issuer cards, search & sort filters, token counts, and linked asset modals.
7. **Data & API Usage (`#view-system`) & Methodology Dialog:** Live `/v1/key/info` allowance, daily ceiling safeguards (`CMC_DAILY_BUDGET`), SWR telemetry per endpoint, retained captures browser, and formula documentation.

---

## Architecture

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

---

## CoinMarketCap Endpoints Used Explicitly

| Endpoint | Observed Plan Behavior | Use in RWA Parity |
|---|---|---|
| `GET /v5/real-world-assets/assets/list` | HTTP `200` (`1` credit) | Ranked RWA catalog (`tokenized_market_cap`, `250/page`) |
| `GET /v5/real-world-assets/quotes/latest` | HTTP `200` (`1` credit) | Single & batched `100`-ID wrapper quotes; atomic replay capture |
| `GET /v5/real-world-assets/info` | HTTP `200` (`1` credit) | Underlying asset metadata, `rwa_rank`, `cik`, `primary_exchange`, `tradfi_markets` |
| `GET /v5/real-world-assets/map` | HTTP `200` (`0` credits) | Search index & `All 4.8k Stocks` pagination (`4,686` equities observed) |
| `GET /v5/real-world-assets/issuers/list` | HTTP `200` (`1` credit) | Institutional issuer directory & official issuer logos |
| `GET /v5/real-world-assets/issuers` | HTTP `200` (`1` credit) | Single-issuer detail modal |
| `GET /v5/real-world-assets/market-pairs/list` | HTTP `403` on Startup (`0` credits) | Optional venue check; degrades gracefully with Growth+ notice |
| `GET /v5/real-world-assets/quotes/historical` | HTTP `403` on Startup (`0` credits) | Probed once; triggers `/v2/cryptocurrency/ohlcv/historical` fallback |
| `GET /v2/cryptocurrency/info` | HTTP `200` (`1` credit) | `64x64` PNG logos (`skip_invalid=true`), contract addresses & whitepapers |
| `GET /v2/cryptocurrency/quotes/latest` | HTTP `200` (`1` credit) | Batched `1h`/`24h`/`7d` changes & `num_market_pairs` |
| `GET /v2/cryptocurrency/ohlcv/historical` | HTTP `200` (`1` credit) | 14d OHLC candlesticks & shared 90d BTC/ETH correlation matrix |
| `GET /v4/dex/spot-pairs/latest` | HTTP `200` (`1` credit) | On-chain DEX pool liquidity & `THIN_DEX_LIQUIDITY` gate |
| `GET /v1/global-metrics/quotes/latest` | HTTP `200` (`1` credit) | Macro BTC dominance, global cap & 24h volume |
| `GET /v3/fear-and-greed/latest` | HTTP `200` (`1` credit) | Live sentiment regime gauge in ticker & Macro panel |
| `GET /v1/key/info` | HTTP `200` (`0` credits) | Monthly credit limits & remaining allowance checks |

For captured JSON responses, timestamps, and SHA-256 traces, see [docs/API_EVIDENCE.md](docs/API_EVIDENCE.md) and [docs/CMC_API_FEEDBACK.md](docs/CMC_API_FEEDBACK.md).

---

## Setup & Deployment (Local, Vercel & Render)

Requires **Node.js `>= 20`** and optionally **Python `3.13+`** (standard library only — nothing to `npm install` or `pip install`).

```powershell
git clone <your-repo-url>
cd CoinMarketCapTool
Copy-Item .env.example .env
# Edit .env and set CMC_API_KEY=<your-coinmarketcap-api-key> (optional; Demo mode works without a key)
npm start
```

Open `http://127.0.0.1:3000`.

- **Deploy to Vercel (Serverless):** Ready out of the box via [vercel.json](vercel.json) and [api/index.js](api/index.js) (automatically uses writable `/tmp/rwa-parity-data`). See [docs/VERCEL_DEPLOY.md](docs/VERCEL_DEPLOY.md) for exact environment variables and step-by-step instructions.
- **Deploy to Render (Persistent Worker):** Ready via [render.yaml](render.yaml) (`node server.js`, health check `/api/status`, optional mounted `DATA_DIR`).

### Environment Variables (`.env.example`)

| Variable | Default | Purpose |
|---|---|---|
| `CMC_API_KEY` | *(empty)* | Server-side CoinMarketCap Pro API key (never exposed to clients) |
| `HOST` | `127.0.0.1` | Bind host (`0.0.0.0` in Render deployment) |
| `PORT` | `3000` | HTTP port (`10000` in `render.yaml`) |
| `CMC_DAILY_BUDGET` | `250` (`3000` in `render.yaml`) | Maximum app credits permitted per UTC day before gating |
| `DATA_DIR` | `./data` | Persistent storage path for `parity-v2.json` captures |
| `DISABLE_WORKER` | `0` (`1` on Render preview) | Disables 15-minute background capture worker when `1` |

---

## Demo, Live, and Replay Modes

- **Demo Mode (`mode=demo`):** 20 deterministic illustrative fixtures across all 6 RWA sectors (`lib/demo-data.js`) with zero external requests — clearly tagged `DEMO · ILLUSTRATIVE FIXTURES (NOT LIVE)`.
- **Live Mode (`mode=live`):** Real-time data over IPv4 TLS (`lib/cmc.js`) protected by SWR caches (`3m/10m` quotes, `5m/15m` macro, `10m/30m` DEX, `1h/6h` list, `24h/48h` `/info` & `/map`), negative `403`/`404` caching, single-flight coalescing, and strict errors (live failures never silently fall back to Demo data).
- **Replay Mode (`mode=replay`):** Deterministic audit of retained real CoinMarketCap captures from `data/parity-v2.json` at their exact historical timestamps — operational even after Startup hackathon key expiration.

---

## Verification & Testing Commands

```powershell
# Syntax checks + 33 Node.js unit, transport & API integration tests
npm run check

# Release hygiene & secret scan across staged files
npm run release-check

# Probe live CMC endpoints over IPv4 (redacts credentials)
npm run probe-cmc

# Independent Python 3.13 verification suite (5 tests), capture audit & MCP stdio server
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
