# Release and submission checklist

The local app and real CMC integration have been verified. **No public Git repository, hosted demo, screen recording, DoraHacks submission, or X post has been created by this workspace work.** Those need a destination/account and a final public review. The hackathon brief supplied by the user states that submission closes **30 September 2026 at 23:59 UTC (1 October 05:29 IST)**; check the organizer's current page before relying on that deadline.

## Local acceptance

- `npm run check` passes the native Node tests and syntax checks.
- Browse Live → Gold → wrapper overview → History → Evidence lab → API trace. Export a JSON passport and run `npm run verify-receipt -- <path>`; changing one byte must fail.
- Browse Demo and confirm its illustrative banner. Switch to Replay and open one retained Gold capture. Do not call replay live evidence.
- Save an asset once, reload, and check its source-specific watchlist. Run an explicit saved-asset check and inspect event timestamps.
- Confirm account allowance and subkey cap in Data & API usage. The smaller number constrains usable credits; the configured app budget is an additional ceiling.
- Test narrow and mobile widths, keyboard navigation, no-key Demo, invalid asset IDs, network errors, and a clean checkout.

## Public-source review

This directory did **not** contain a Git repository when first inspected. A fresh local repository has now been initialized, and the intended public files staged for review. Before publishing, choose a remote destination and inspect the exact staged files. `.gitignore` excludes `.env*` except `.env.example`, `data/*`, legacy checkpoints/archives, recovery backups, logs, and `.bak` files. Do not force-add ignored files. The private source capture and legacy `data/snapshots.json` remain local. A local staged-content check found no configured CMC key or private paths; repeat that check and inspect any imported history before publishing. Do not claim an MIT license until an owner-approved license file actually exists.

## Hosting

`render.yaml` describes a free **preview** with `DISABLE_WORKER=1`; its local files may disappear on restart and it cannot be described as durable monitoring. For the full monitoring feature, deploy the Node service to an always-on host with a persistent volume mounted as `DATA_DIR`, protect `CMC_API_KEY` as a host secret, use HTTPS, then inspect `/api/status`, perform a live Gold request, and inspect `/api/ready`. Check provider limits before reducing the default daily budget or enlarging the worker scope. Application storage is bounded to 96 quote responses or 24 MB; export evidence that must live longer. Browser watchlists and acknowledgements are local to that browser profile.

## Two-minute recording outline

1. Show the Live badge and Data & API usage, including the real effective key cap. Do not show the key.
2. Open Live Gold. Point to CMC's asset identity, three reviewed troy-ounce wrappers, and four exclusions. Contrast the qualified spread with raw price dispersion.
3. Open API Trace and the real HTTP 200 CMC response excerpt, then Evidence lab and an exact JSON export.
4. Open History and Replay. Explain that retained observations are local and source timestamps may be group-level.
5. Show a saved asset, compare panel, and Demo banner. State that other live assets await unit review.
6. Close with one useful API request: token-denominator and wrapper-level timestamp fields for the RWA quotes family.

## Submission material to fill after publishing

- **Track:** Real World Assets.
- **Repository:** `<public repository URL>`.
- **Demo or video:** `<public deployed URL or recording URL>`.
- **Endpoints:** list only the endpoints actually exercised in the final public journey. Core evidence is in [API_EVIDENCE.md](API_EVIDENCE.md).
- **API made possible:** `rwa_id` links wrappers to a single RWA identity, allowing a repeatable comparison and issuer view.
- **API friction:** missing token-denominator and individual wrapper timestamps in observed quotes; one live catalog row missing `rwa_id`; local history collection required.
- **X post:** after the DoraHacks submission exists, write a post with the submission link, demo video, and `#BuildwithCMC`. The user should review all public claims and links first.

Judging rank cannot be guaranteed. A truthful, working Gold story with real response evidence is the strongest current demo; broadening qualified comparisons needs verified unit terms per token, not a blind switch.
