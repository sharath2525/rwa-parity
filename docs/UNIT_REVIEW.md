# Extending qualified comparisons

The engine deliberately refuses to treat a shared CMC `rwa_id` as proof that token prices have the same denominator. A candidate becomes eligible only after an analyst verifies the **exact CMC `crypto_id` and symbol**, the issuer's product, the amount of underlying exposure per token, and the date and source of that ratio. Review corporate actions, rebasing, wrappers, and fees that can make the ratio change. Keep a source URL in the profile. The application still checks positive USD prices, quote age, and timestamp skew at runtime.

## Current reviewed group

Gold (`rwa_id=1`) has three one-troy-ounce profiles in `lib/analysis.js`: PAXG (`crypto_id=4705`, [Paxos](https://www.paxos.com/blog/bringing-paxg-to-solana)), XAUt (`5176`, [Tether](https://gold.tether.to/Tether%20Gold%20Whitepaper.pdf)), and XAUM (`34212`, [Matrixdock](https://www.matrixdock.com/xaum)). CGO, VNXAU, XAUT0, and the XAU derivative remain visible but excluded. Their similar ticker or price is not unit evidence.

## Next candidate: NVIDIA

The observed CMC NVIDIA group (`rwa_id=2`) contained the following `crypto_id` and symbol pairs: `36992/NVDAX`, `28616/NVDA.D`, `38093/NVDAon`, `38153/NVDA`, `40215/NVDAB`, `40605/rNVDA`, `40685/NVDA`, and `37270/WNVDAX`. One had no current positive price. All remain unreviewed in the release.

[Backed's NVIDIA xStock page](https://assets.backed.fi/products/nvidia-xstock) identifies a tracker certificate, but its introductory page alone does not establish the exact token-to-share ratio needed for this app's spread. [Ondo's stock-token explanation](https://ondo.finance/blog/global-markets-is-live) explains price linkage; a [venue admission notice for NVDAon](https://bin.bnbstatic.com/static/cms/cg08ou2ak0tn7mcplvfg/file/f954b96e31689dfe6ff1aadacebcfdf0a4fca19cff5746a45266c640888f8cea.pdf) points users to a *current ratio*, so assuming a permanently fixed ratio would be unsafe. [Robinhood's Classic Stock Token agreement](https://cdn.robinhood.com/assets/robinhood/legal/eu-crypto-user-agreement.pdf) describes one share per Classic token, while [its other Stock Token product](https://robinhood.com/rhj/stocktokens/) says the token can represent more than one share over time. The CMC record must be matched to the exact product before assigning either term.

For each proposed profile, record issuer, contract/product identity, source URL, denominator, whether the ratio varies, effective date, and a test using an actual capture. If the denominator is dynamic, fetch it from a documented source with a timestamp and treat missing or stale ratio data as `UNIT_UNVERIFIED`. Any expansion should keep claims narrow: comparable nominal price is not equivalent ownership, redemption, custody, reserve quality, or executable spread.

## Tier-2 Diagnostic Spot Clustering & Execution Calculator (`v2.3.0`)

Because unreviewed equity/ETF RWAs (such as `NVDA`, `SPCX`, and `QQQ`) cannot safely receive a qualified Tier-1 spread without per-issuer share-ratio verification, `lib/analysis.js` isolates them inside a separate Tier-2 diagnostic (`unverified_cluster_spread_pct`):

1. Classifies every representation as `SPOT_WRAPPER`, `DERIVATIVE_SYNTHETIC`, or `UNPRICED_INACTIVE`.
2. Computes the median across spot candidates and excludes deviations `>15%` as `SCALE_OUTLIER` (e.g., `1 gram` gold wrappers or different pre-IPO share split units).
3. Feeds only coherent `IN_CLUSTER` spot wrappers into the Passport **Execution Route & Slippage Calculator**, surfacing DEX pool liquidity (`THIN_DEX_LIQUIDITY`) alongside price deltas without promoting unreviewed clusters to qualified alerts.
