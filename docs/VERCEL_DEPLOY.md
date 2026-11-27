# Deploying RWA Parity on Vercel

**RWA Parity** runs on Vercel with zero build step and zero runtime npm dependencies via [api/index.js](../api/index.js) and [vercel.json](../vercel.json).

## 1. Prerequisites

- Push the clean repository to GitHub (`node scripts/release-check.js` passing with `0` findings).
- Create a free or Pro project at [vercel.com/new](https://vercel.com/new) (or install Vercel CLI `npm i -g vercel`).

## 2. Environment Variables (Vercel Dashboard -> Settings -> Environment Variables)

| Name | Value | Required | Notes |
|---|---|---|---|
| `CMC_API_KEY` | `<your-coinmarketcap-api-key>` | Optional | Leave unset to run Demo mode publicly; set for Live CMC mode |
| `CMC_DAILY_BUDGET` | `3000` | Recommended | Protects Startup-tier daily credit cap |
| `DISABLE_WORKER` | `1` | Recommended | Background intervals are unsupported in serverless functions |

> **Serverless Storage Behavior:** Vercel sets `VERCEL=1` and mounts the project directory read-only, so [server.js](../server.js) automatically writes runtime captures and credit ledgers under `/tmp/rwa-parity-data`. Demo and Live modes work out of the box on Vercel; for persistent multi-day Replay history across restarts, deploy with [render.yaml](../render.yaml) on a mounted disk (`DATA_DIR`).

## 3. Deploy via CLI or GitHub Integration

### Option A — GitHub Import (Recommended)
1. Click **Add New -> Project** in Vercel and import your GitHub repository.
2. Leave **Framework Preset** as **Other** and **Build Command** empty.
3. Add `CMC_API_KEY`, `CMC_DAILY_BUDGET=3000`, and `DISABLE_WORKER=1` under Environment Variables.
4. Click **Deploy**.

### Option B — Vercel CLI
```powershell
vercel --prod
```

## 4. Post-Deploy Verification

1. Open `https://<your-app>.vercel.app/api/status` — confirm `application: "RWA Parity"`, `cmc_configured: true` (if key set), and `storage.error: null`.
2. Open `https://<your-app>.vercel.app/` — verify Heatmap (`24h %` colors & CMC logos), Bubble Map, Screener & BTC Matrix, Compare, Portfolio, Issuers, and Asset Passport.

> **Vercel Function Timeout Note:** On Vercel Hobby (free), serverless execution limits default to `10s`; initial Live load scans the top 50 RWAs first (`~2s`) so the Heatmap and Priority Queue populate rapidly before background chunks finish. For heavy `All 4.8k Stocks` indexing or long-lived Replay capture storage, use `render.yaml` (`PORT=10000`, persistent `DATA_DIR`).
