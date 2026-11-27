# CoinMarketCap API Evidence Ledger (`26–27 November 2026`)

Every endpoint below was executed against `https://pro-api.coinmarketcap.com` over IPv4 TLS (`lib/cmc.js` `family: 4`) using a server-side Startup-tier `CMC_API_KEY`. Zero API keys or auth headers appear in this repository. Restricted endpoints (`403`) are clearly separated and never treated as passing.

## Sanitized Request Pattern (Server-Side Gateway)

```js
// Exact request pattern in lib/cmc.js (API key injected only from process.env.CMC_API_KEY)
const parsed = new URL(`https://pro-api.coinmarketcap.com${endpoint}?${search}`);
const req = https.request({
  hostname: parsed.hostname,
  port: 443,
  path: `${parsed.pathname}${parsed.search}`,
  method: 'GET',
  family: 4,
  headers: { 'X-CMC_PRO_API_KEY': '[REDACTED]', Accept: 'application/json' }
});
```

---

## Executed Endpoint Inventory (`12` Live Observed + `2` Startup-Gated Paths)

| # | Endpoint & Version | Params (Sample) | HTTP Status | Observed Timestamp (UTC) | `credit_count` | Cache TTL / SWR | Plan Limit / State | Powering UI Workspace |
| --- | --- | --- | --- | --- | ---: | --- | --- | --- |
| 1 | `GET /v1/key/info` | *(none)* | **`200`** | `2026-11-27T10:49:49.051Z` | **`0`** | `1h` / — | Monthly `450,000`, Subkey cap `10,000`, `600` RPM (`AVAILABLE`) | Header allowance & `Data & API Usage` |
| 2 | `GET /v5/real-world-assets/assets/list` | `limit=250&start=1&sort=tokenized_market_cap&convert=USD` | **`200`** | `2026-11-27T10:49:50.118Z` | **`1`** | `1h` / `6h` SWR | `7,942` total catalog items observed (`AVAILABLE`) | Universe Table, Sector Strip, Squarified Heatmap, Portfolio |
| 3 | `GET /v5/real-world-assets/quotes/latest` | `rwa_id=1&convert=USD` or batched `rwa_id=1,2,...` | **`200`** | `2026-11-27T10:49:49.463Z` | **`1`** | `3m` / `10m` SWR | Max batch `100` IDs; group `last_updated` (`AVAILABLE`) | Parity Spread Engine, Drawer Passport, Wrapper Dissection, Screener |
| 4 | `GET /v5/real-world-assets/info` | `rwa_id=1,2,118` | **`200`** | `2026-11-27T10:25:07.676Z` | **`1`** | `24h` / `48h` SWR | Returns `rwa_rank`, `cik`, `primary_exchange`, `tradfi_markets` (`AVAILABLE`) | Passport Fundamentals, SEC EDGAR & Venue links |
| 5 | `GET /v5/real-world-assets/map` | `asset_type=stock&limit=250&start=1` | **`200`** | `2026-11-27T08:15Z` | **`0`** | `24h` / `48h` SWR | Paginated max `250/page`; indexed `4,686` stocks (`AVAILABLE`) | Quick Search & `All 4.8k Stocks` full equity index |
| 6 | `GET /v5/real-world-assets/issuers/list` | `limit=100` | **`200`** | `2026-11-27T10:25:26.930Z` | **`1`** | `24h` / `48h` SWR | Directory metadata & issuer logos (`AVAILABLE`) | `Issuers` Directory tab |
| 7 | `GET /v2/cryptocurrency/info` | `id=4705,5176,34212&skip_invalid=true` | **`200`** | `2026-11-27T10:49:50.773Z` | **`1`** | `24h` / `48h` SWR | Resolves `64x64` PNG logos, contracts & whitepapers (`AVAILABLE`) | Table/Heatmap/Passport Logos & Ethereum DEX Lookup |
| 8 | `GET /v2/cryptocurrency/quotes/latest` | `id=4705,5176,36992&skip_invalid=true` | **`200`** | `2026-11-27T10:25:30.723Z` | **`1`** | `3m` / `10m` SWR | Returns `1h`/`24h`/`7d` % changes & `num_market_pairs` (`AVAILABLE`) | Market Breadth KPI, 24h Movers, Performance Heatmap, 1s Delta Flashes |
| 9 | `GET /v2/cryptocurrency/ohlcv/historical` | `id=1,1027,4705,36992,37057&count=90&interval=daily&convert=USD` | **`200`** | `2026-11-27T10:25:14.594Z` | **`1`** | `1–4h` / `24h` SWR | Up to `90d` daily OHLCV batched across 5 IDs (`AVAILABLE`) | 14d OHLC Candlestick Chart & `14d/30d/90d` BTC/ETH Correlation Matrix |
| 10 | `GET /v4/dex/spot-pairs/latest` | `network_slug=ethereum&dex_slug=uniswap-v3&base_asset_contract_address=0x4580...&limit=5` | **`200`** | `2026-11-27T10:25:23.051Z` | **`1`** | `10m` / `30m` SWR | Requires `dex_slug` + contract verification (`AVAILABLE`) | On-Chain Uniswap v3 Pool Depth & `THIN_DEX_LIQUIDITY` gate |
| 11 | `GET /v1/global-metrics/quotes/latest` | `convert=USD` | **`200`** | `2026-11-27T10:24:45.656Z` | **`1`** | `5m` / `15m` SWR | Observed `BTC Dominance 58.77%`, `Total Cap $2.11T` (`AVAILABLE`) | Top Ticker Strip & Macro Regime Card |
| 12 | `GET /v3/fear-and-greed/latest` | *(none)* | **`200`** | `2026-11-27T10:25:03.639Z` | **`1`** | `5m` / `15m` SWR | Observed `11 (Extreme fear)` (`AVAILABLE`) | Top Ticker Strip & Macro Regime Card |
| 13 | `GET /v5/real-world-assets/quotes/historical` | `rwa_id=1&interval=1d` | **`403`** | `2026-11-27T10:25:10.889Z` | `0` | Negative cached `15m`/`1h` | `RESTRICTED`: *"Your API Key subscription plan doesn't support this endpoint."* | Triggers `/v2/cryptocurrency/ohlcv/historical` daily reconstruction + local snapshot fallback |
| 14 | `GET /v5/real-world-assets/market-pairs/list` | `rwa_id=1` | **`403`** | Probed Nov 26–27 | `0` | Negative cached `1h` | Growth+ gated (`RESTRICTED` on Startup tier) | Optional Passport **Check CMC venues** button degrades cleanly |

*(Also integrated: `GET /v5/real-world-assets/issuers?issuer_id=...` on clicking single issuer inspection cards.)*

---

## Sanitized Sample JSON Responses (Verified Live Captures)

### Sample A — `/v5/real-world-assets/quotes/latest?rwa_id=1&convert=USD` (Gold)

```json
{
  "status": {
    "timestamp": "2026-11-26T14:31:51.911Z",
    "error_code": "0",
    "elapsed": 5,
    "credit_count": 1
  },
  "data": {
    "rwa_assets": [{
      "rwa_id": 1,
      "symbol": "GOLD",
      "name": "Gold",
      "last_updated": "2026-11-26T14:31:15.830Z",
      "average_tokenized_price": 3566.1322120071545,
      "tokenized_market_cap": 4371376666.372676,
      "tokens": [
        {"crypto_id": 4705, "symbol": "PAXG", "issuer_name": "Paxos", "price": 3565.992538140774},
        {"crypto_id": 5176, "symbol": "XAUt", "issuer_name": "Tether Holdings", "price": 3567.759659532623},
        {"crypto_id": 34212, "symbol": "XAUM", "issuer_name": "Matrixdock", "price": 3566.652776748546},
        {"crypto_id": 20245, "symbol": "CGO", "issuer_name": "Comtech Gold", "price": 114.57701222810881},
        {"crypto_id": 22492, "symbol": "VNXAU", "issuer_name": "VNX", "price": 114.30931527091954},
        {"crypto_id": 37082, "symbol": "XAUT0", "issuer_name": "Tether Holdings", "price": 3523.3588074732484},
        {"crypto_id": 39344, "symbol": "XAU", "issuer_name": "NA (Derivatives)", "price": 3577.179075504424}
      ]
    }]
  }
}
```
- **Gold Receipt Hash (`data/receipt-check.json`, verified identically in Node.js v22 & Python 3.13):** `513c39a0756e23fdf468f15992ec68ac6511f8de800e0d9448fb9251c2c2d81a`
- **Live 27 Nov Gold Spread Observed (`phase2-verify.cjs`, `10:40:24Z`):** Qualified 1-oz spread **`0.098%`** (`ALIGNED`, `3/7` eligible wrappers, basket vol `$219.45M`); diagnostic spot-cluster **`0.416%`** across non-derivative spot wrappers.

### Sample B — `/v1/key/info` (Observed 27 Nov 2026)

```json
{
  "status": {
    "timestamp": "2026-11-27T10:49:49.051Z",
    "error_code": 0,
    "error_message": null,
    "elapsed": 6,
    "credit_count": 0
  },
  "data": {
    "plan": { "credit_limit_monthly": 450000, "subkey_monthly_credit_cap": 10000, "rate_limit_minute": 600 },
    "usage": { "subkey_monthly_credit_usage": { "credits_left": 9422 } }
  }
}
```

### Sample C — 6-Sector Taxonomy Verification (`assets/list` + `/map`, 27 Nov 2026)

| Sector (`asset_type`) | Live Indexed on CMC `v5` | Key Empirical Observations |
| --- | ---: | --- |
| `commodity` | `4` | `GOLD`, `SILVER`, `CL`, `XPD`; `SILVER` combines oz & gram units + unlabeled `symbol: null` derivative |
| `stock` | `4,812` | `NVDA` (`Binance EQ_NVDA` TradFi link), `SPCX`, `CRCL`; `4,686` indexed at `0` credits via `/map` |
| `etf` | `3,126` | `QQQ` (`3` tokens sharing identical `"QQQ"` symbol + unlisted `39839`), `SPY`, `TLT` (bond ETF), `SOXL` |
| `government_security`, `currency`, `real_estate` | `0` direct groups | Explicitly surfaced as empty direct CMC v5 sectors (`TLT` linked under `etf`; Demo mode illustrates schemas) |
