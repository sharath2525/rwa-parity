# Deploying RWA Parity to Vercel (Complete Step-by-Step Guide)

**RWA Parity** is built with zero runtime dependencies and zero external bundlers (vanilla Node.js >= 20, ES Modules, HTML5, CSS3, and Python 3.13 stdlib). It runs serverlessly on Vercel out of the box via [`api/index.js`](../api/index.js) and [`vercel.json`](../vercel.json).

---

## 1. Prerequisites Checklist

Before deploying, ensure you have:
1. **GitHub Account & Repository**: Pushed code to `https://github.com/sharath2525/rwa-parity.git` (or your repository).
2. **Vercel Account**: Sign up or log in at [vercel.com](https://vercel.com).
3. **CoinMarketCap API Key** *(Optional)*: If you want live CMC quotes. If omitted, RWA Parity automatically runs in verified **Demo Mode** with real historical snapshots.
4. **Clean Secret Check**: Ensure no API keys or secrets are committed. Running `node scripts/release-check.js` should output `0 findings`.

---

## 2. Step 1: Push Your Code to GitHub

Open your terminal or command prompt in `d:\CoinMarketCapTool` and push your latest code:

```bash
# 1. Check status and ensure working tree is clean
git status

# 2. Verify release safety (verifies 0 secret leaks)
node scripts/release-check.js

# 3. Add all files and commit
git add -A
git commit -m "feat: complete Vercel serverless deployment config with high-speed CMC caching"

# 4. Set main branch and push
git branch -M main
git push -u origin main
```

---

## 3. Step 2: Import Project on Vercel Dashboard

1. Navigate to your [Vercel Dashboard](https://vercel.com/dashboard).
2. Click the **"Add New..."** button (top right) and select **"Project"**.
3. Under **"Import Git Repository"**, find and select `sharath2525/rwa-parity` (or your repo name) and click **"Import"**.

---

## 4. Step 3: Configure Project Settings

In the **Configure Project** screen, configure the build and output settings:

| Setting | Value | Why? |
|---|---|---|
| **Project Name** | `rwa-parity` *(or your custom name)* | App URL will be `https://<project-name>.vercel.app` |
| **Framework Preset** | **Other** | Pure Node.js serverless — do NOT select Next.js, Vite, or React |
| **Root Directory** | `./` | Root of the repository contains `api/index.js` and `package.json` |
| **Build Command** | *Leave Empty / Disabled* | No bundler needed (`zero-build` architecture) |
| **Output Directory** | *Leave Empty / Disabled* | Static files are served directly from `public/` |
| **Install Command** | *Leave Empty / Disabled* | Zero npm dependencies |

---

## 5. Step 4: Configure Environment Variables

Scroll down to the **Environment Variables** section on the same page. Add the following key-value pairs:

| Variable Name | Recommended Value | Description |
|---|---|---|
| `CMC_API_KEY` | `your_actual_cmc_api_key` | *(Optional)* Enables live market data from CoinMarketCap. If left blank, the app runs in **Demo Mode**. |
| `CMC_DAILY_BUDGET` | `3000` | Recommended. Prevents exhausting CoinMarketCap daily credit limits. |
| `DISABLE_WORKER` | `1` | **Required on Vercel**. Disables continuous background timer loops that are incompatible with serverless environments. |
| `NODE_ENV` | `production` | Enables production security headers, strict CSP, and high-performance caching. |

> [!IMPORTANT]
> **API Key Safety**: Vercel securely encrypts environment variables at rest. `server.js` and `lib/cmc.js` strictly prevent `CMC_API_KEY` from being sent to the browser or logged in response payloads.

---

## 6. Step 5: Click "Deploy"

1. Click the blue **Deploy** button.
2. Vercel will create the serverless bundle in under 15 seconds.
3. Once finished, you will see a preview screen with celebratory confetti and your live domain:
   ```text
   https://rwa-parity.vercel.app
   ```

---

## 7. Step 6: Post-Deployment Verification

Verify your live deployment with these quick checks:

### A. Health & Storage Status Endpoint
Open:
```text
https://<your-app>.vercel.app/api/status
```
Verify the JSON response returns:
- `"application": "RWA Parity"`
- `"storage": { "directory": "/tmp/rwa-parity-data", "error": null }`
- `"cmc_configured": true` *(if `CMC_API_KEY` was provided)*

### B. Readiness Probe
Open:
```text
https://<your-app>.vercel.app/api/ready
```
Ensure HTTP `200 OK` is returned.

### C. Live Dashboard Verification
Open:
```text
https://<your-app>.vercel.app/
```
1. **Heatmap & Bubble Map**: Verify that the top 50 RWA cards load with instant green/red performance colors and token logos.
2. **Gold Parity Spreads**: Open `#parity` and check that PAXG vs XAUt cross-token spreads compute accurately.
3. **Dark / Light Mode**: Toggle themes in the top header to confirm high-contrast fintech styling.
4. **Search / Screener**: Verify token search and filter controls function immediately.

---

## 8. Serverless Caveats & Architecture Details

### Read-Only Filesystem Handling (`/tmp`)
Vercel serverless containers mount the repository directory as **read-only (`EROFS`)**.
- RWA Parity automatically detects `process.env.VERCEL` and writes all runtime cache files, credit ledgers, and verified quote snapshots to:
  ```text
  /tmp/rwa-parity-data/
  ```
- This ensures zero disk-write errors during operation.

### Serverless Execution Timeouts
- **Vercel Hobby (Free Tier)** has a default **10-second timeout** per request (max 30s on Pro via `vercel.json` `maxDuration: 30`).
- RWA Parity is optimized for this: when switching to Live mode, it scans the **top 50 market-cap assets first (~2 seconds)** so the visual heatmap and priority queue render instantly, while remaining assets load incrementally.

### Background Worker vs Persistent Poller
- On serverless platforms like Vercel, continuous `setInterval` polling workers do not persist across requests when functions go cold.
- That is why `DISABLE_WORKER=1` is recommended for Vercel.
- **Want a 24/7 background worker with multi-day Replay archives on a mounted volume?**
  Use the included [`render.yaml`](../render.yaml) or deploy to a persistent container/VPS with `PORT=10000`.

---

## 9. Troubleshooting Common Issues

| Issue | Cause | Solution |
|---|---|---|
| **Function Timed Out (504)** | Slow network request or first cold start scan | The app is already tuned to scan top-50 assets first. Ensure `vercel.json` has `"maxDuration": 30`. |
| **`EROFS: read-only file system`** | Code attempting to write to `./data/` | Fixed automatically in `server.js` via `/tmp` fallback when `VERCEL` env var is present. |
| **All prices say Demo instead of Live** | `CMC_API_KEY` is not set or invalid | Check Vercel Dashboard -> Settings -> Environment Variables, verify key, and **Redeploy** (Deployments -> Redeploy). |
| **Heatmap tiles grey / loading slow** | First-time batch query to CMC API | Wait 2-3 seconds for CMC batch quote to cache. All subsequent calls serve from memory cache in `< 5ms`. |

---

## 10. Updating Your Deployment in the Future

Any new commit pushed to the `main` branch on GitHub will automatically trigger a zero-downtime deployment on Vercel:

```bash
git add -A
git commit -m "feat: updated styling and new RWA sectors"
git push origin main
```
Vercel will build and deploy the update in ~10 seconds.
