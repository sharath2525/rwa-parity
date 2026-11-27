# Release & Submission Checklist (`v2.4.0`)

Target Track: **Real World Assets** — **Build with CMC: API Hackathon Round 2** (`#BuildwithCMC`)

## Local Verification & Readiness Gate

Run all verification commands cleanly before pushing to a public repository:

```powershell
# 1. Node.js syntax + 33 unit & integration tests
npm run check

# 2. Staged repository secret & private-path audit
npm run release-check

# 3. Python 3.13 independent test suite (5 tests) & CLI receipt verifier
python -m unittest discover -s python -p "test_*.py" -v
python python/cmc_research_cli.py verify-receipt data/receipt-check.json
```

## Hackathon Submission Artifacts

- **Endpoint Ledger & Sanitized Evidence:** [docs/API_EVIDENCE.md](API_EVIDENCE.md)
- **Developer Feedback:** [docs/CMC_API_FEEDBACK.md](CMC_API_FEEDBACK.md)
- **Unit Qualification Policy:** [docs/UNIT_REVIEW.md](UNIT_REVIEW.md)
- **Render Deployment Config:** `render.yaml` (`node server.js`, health check `/api/status`, optional persistent `DATA_DIR`)

## Before Pushing to GitHub

1. Confirm `.env` and `data/*` remain untracked (`git status` must exclude them).
2. Run `node scripts/release-check.js` across staged files (`0 release-blocking finding(s)`).
3. Verify external DoraHacks submission and demo recording links manually before sharing.
