"""Independent Python 3.13 RWA Parity analyzer, cryptographic receipt verifier, and CMC probe helper."""

from __future__ import annotations

import hashlib
import json
import math
import os
import statistics
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

VERSION = "2.1.0"


def ecma_number(value: int | float) -> str:
    """Format finite int/float identically to ECMAScript Number::toString (V8/JSON.stringify)."""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    if not math.isfinite(value):
        return "null"
    if value == 0:
        return "0"
    if value.is_integer() and abs(value) < 1e21:
        return str(int(value))

    sign = "-" if value < 0 else ""
    abs_val = abs(value)
    if 1e-6 <= abs_val < 1e21:
        # Use shortest repr digits and shift decimal point per ECMA-262 fixed-point window
        raw = repr(abs_val)
        if "e" not in raw and "E" not in raw:
            return sign + raw
        mantissa, exp_str = raw.lower().split("e")
        exp = int(exp_str)
        digits = mantissa.replace(".", "")
        dot_pos = (mantissa.index(".") if "." in mantissa else len(mantissa)) + exp
        if dot_pos <= 0:
            return f"{sign}0.{'0' * (-dot_pos)}{digits}"
        if dot_pos >= len(digits):
            return f"{sign}{digits}{'0' * (dot_pos - len(digits))}"
        return f"{sign}{digits[:dot_pos]}.{digits[dot_pos:]}"

    raw = repr(abs_val).replace("e-0", "e-").replace("e+0", "e+")
    return sign + raw


def canonical_json(value: Any) -> str:
    """Serialize JSON canonically to match Node.js lib/analysis.js canonical()."""
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return ecma_number(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ",".join(canonical_json(item) for item in value) + "]"
    if isinstance(value, dict):
        items = []
        for key in sorted(value.keys()):
            items.append(f"{json.dumps(str(key), ensure_ascii=False)}:{canonical_json(value[key])}")
        return "{" + ",".join(items) + "}"
    return json.dumps(value, ensure_ascii=False)


def sha256_hex(value: Any) -> str:
    """Compute SHA-256 hex digest over UTF-8 string or canonical JSON object."""
    text = value if isinstance(value, str) else canonical_json(value)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def verify_receipt(receipt: dict[str, Any]) -> dict[str, Any]:
    """Independently verify canonical receipt hash and every captured raw source SHA-256."""
    payload = receipt.get("payload") if isinstance(receipt, dict) else None
    receipt_hash = receipt.get("receipt_hash") if isinstance(receipt, dict) else None
    sources = payload.get("sources") if isinstance(payload, dict) else None

    if not isinstance(payload, dict) or not isinstance(sources, list) or not isinstance(receipt_hash, str):
        return {
            "valid": False,
            "payload_match": False,
            "sources_match": False,
            "source_count": 0,
            "reason": "Malformed receipt envelope."
        }

    computed_payload_hash = sha256_hex(payload)
    payload_match = computed_payload_hash == receipt_hash
    sources_match = all(
        isinstance(src, dict)
        and isinstance(src.get("raw"), str)
        and sha256_hex(src["raw"]) == src.get("response_sha256")
        for src in sources
    )
    return {
        "valid": bool(payload_match and sources_match),
        "payload_match": payload_match,
        "sources_match": sources_match,
        "source_count": len(sources),
        "computed_receipt_hash": computed_payload_hash,
        "verifier": f"python-{VERSION}"
    }


def classify_wrapper(token: dict[str, Any]) -> str:
    """Categorize wrapper as SPOT_WRAPPER, DERIVATIVE_SYNTHETIC, or UNPRICED_INACTIVE."""
    price = token.get("price")
    if price is None or not isinstance(price, (int, float)) or price <= 0:
        return "UNPRICED_INACTIVE"
    fingerprint = f"{token.get('issuer_name', '')} {token.get('name', '')}".lower()
    if any(word in fingerprint for word in ("derivative", "perpetual", "hyperliquid")):
        return "DERIVATIVE_SYNTHETIC"
    return "SPOT_WRAPPER"


def cluster_diagnostics(representations: list[dict[str, Any]]) -> dict[str, Any]:
    """Separate in-cluster spot wrappers from derivatives and >15% denomination outliers."""
    spot = [row for row in representations if classify_wrapper(row) == "SPOT_WRAPPER"]
    prices = [float(row["price"]) for row in spot]
    if not prices:
        return {
            "spot_wrapper_count": 0,
            "derivative_count": sum(1 for r in representations if classify_wrapper(r) == "DERIVATIVE_SYNTHETIC"),
            "unpriced_count": sum(1 for r in representations if classify_wrapper(r) == "UNPRICED_INACTIVE"),
            "cluster_median_price": None,
            "unverified_cluster_spread_pct": None,
            "outliers": []
        }

    median_price = statistics.median(prices)
    in_cluster = []
    outliers = []
    for row in spot:
        price = float(row["price"])
        dev_pct = ((price - median_price) / median_price) * 100.0 if median_price > 0 else 0.0
        if abs(dev_pct) <= 15.0:
            in_cluster.append(price)
        else:
            outliers.append({
                "symbol": row.get("symbol"),
                "issuer": row.get("issuer_name"),
                "price": price,
                "deviation_from_median_pct": round(dev_pct, 2)
            })

    cluster_spread = None
    if len(in_cluster) >= 2:
        mean_price = sum(in_cluster) / len(in_cluster)
        if mean_price > 0:
            cluster_spread = round(((max(in_cluster) - min(in_cluster)) / mean_price) * 100.0, 4)

    return {
        "spot_wrapper_count": len(spot),
        "derivative_count": sum(1 for r in representations if classify_wrapper(r) == "DERIVATIVE_SYNTHETIC"),
        "unpriced_count": sum(1 for r in representations if classify_wrapper(r) == "UNPRICED_INACTIVE"),
        "in_cluster_count": len(in_cluster),
        "cluster_median_price": round(median_price, 6),
        "unverified_cluster_spread_pct": cluster_spread,
        "outliers": outliers
    }


def issuer_hhi(representations: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute Herfindahl-Hirschman Index from known 24h wrapper volumes."""
    volumes = [
        float(row["volume_24h"])
        for row in representations
        if isinstance(row.get("volume_24h"), (int, float)) and row["volume_24h"] >= 0
    ]
    total_volume = sum(volumes) if volumes else 0.0
    if not volumes or total_volume <= 0:
        return {"hhi": None, "total_volume_24h": None, "largest_issuer": None, "largest_share": None}

    by_issuer: dict[str, float] = {}
    for row in representations:
        vol = row.get("volume_24h")
        if isinstance(vol, (int, float)) and vol >= 0:
            name = str(row.get("issuer_name") or row.get("issuer_id") or "Unknown")
            by_issuer[name] = by_issuer.get(name, 0.0) + float(vol)

    shares = sorted(((name, vol / total_volume) for name, vol in by_issuer.items()), key=lambda x: x[1], reverse=True)
    hhi = sum(share ** 2 for _, share in shares)
    return {
        "hhi": round(hhi, 4),
        "total_volume_24h": round(total_volume, 2),
        "largest_issuer": shares[0][0] if shares else None,
        "largest_share": round(shares[0][1], 4) if shares else None
    }


def rolling_mad_scores(series: list[float], window: int = 24) -> list[dict[str, Any]]:
    """Compute causal rolling Median Absolute Deviation z-scores (prior points only)."""
    results = []
    for idx, value in enumerate(series):
        baseline = [v for v in series[max(0, idx - window):idx] if v is not None and math.isfinite(v)]
        if value is None or len(baseline) < 5:
            results.append({"index": idx, "value": value, "mad_score": None, "anomaly": False})
            continue
        med = statistics.median(baseline)
        mad = statistics.median(abs(v - med) for v in baseline)
        delta = value - med
        score = (0.6745 * delta) / mad if mad > 1e-9 else None
        anomaly = abs(delta) >= max(0.05, abs(med) * 0.25) and (delta != 0 if score is None else abs(score) >= 3.5)
        results.append({
            "index": idx,
            "value": value,
            "mad_score": round(score, 3) if score is not None else None,
            "anomaly": anomaly
        })
    return results


def audit_capture_store(store_path: str | Path) -> dict[str, Any]:
    """Summarize retained CMC captures in data/parity-v2.json."""
    path = Path(store_path)
    if not path.exists():
        return {"error": f"Store file not found: {path}", "assets": []}
    data = json.loads(path.read_text(encoding="utf-8"))
    captures = data.get("captures", [])
    latest_by_rwa: dict[str, tuple[dict[str, Any], str]] = {}
    for cap in captures:
        retrieved_at = cap.get("source", {}).get("retrieved_at", "")
        for group in cap.get("groups", []):
            latest_by_rwa[str(group.get("rwa_id"))] = (group, retrieved_at)

    rows = []
    for rwa_id, (group, retrieved_at) in latest_by_rwa.items():
        reps = group.get("representations", [])
        diag = cluster_diagnostics(reps)
        conc = issuer_hhi(reps)
        rows.append({
            "rwa_id": group.get("rwa_id"),
            "symbol": group.get("symbol"),
            "name": group.get("name"),
            "asset_type": group.get("asset_type"),
            "tokenized_market_cap": group.get("tokenized_market_cap"),
            "wrappers": len(reps),
            "spot_wrappers": diag["spot_wrapper_count"],
            "derivatives": diag["derivative_count"],
            "scale_outliers": len(diag["outliers"]),
            "unverified_cluster_spread_pct": diag["unverified_cluster_spread_pct"],
            "hhi": conc["hhi"],
            "largest_issuer": conc["largest_issuer"],
            "observed_at": retrieved_at
        })

    rows.sort(key=lambda item: float(item.get("tokenized_market_cap") or 0), reverse=True)
    return {
        "capture_count": len(captures),
        "unique_assets": len(rows),
        "ledger": data.get("ledger", {}),
        "assets": rows
    }


def load_env_key(env_path: str | Path = ".env") -> str:
    """Load CMC_API_KEY from environment or .env without exposing it."""
    if os.environ.get("CMC_API_KEY"):
        return os.environ["CMC_API_KEY"].strip()
    path = Path(env_path)
    if not path.exists():
        return ""
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.strip().startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        if k.strip() == "CMC_API_KEY":
            return v.strip().strip('"').strip("'")
    return ""


def fetch_cmc_json(endpoint: str, params: dict[str, Any] | None = None, api_key: str | None = None) -> dict[str, Any]:
    """Execute a read-only GET request to CoinMarketCap Pro API using server-side credentials."""
    key = api_key or load_env_key()
    if not key or "YOUR_" in key:
        raise RuntimeError("CMC_API_KEY is not configured in environment or .env.")
    query = urllib.parse.urlencode({k: v for k, v in (params or {}).items() if v is not None and v != ""})
    url = f"https://pro-api.coinmarketcap.com{endpoint}" + (f"?{query}" if query else "")
    req = urllib.request.Request(
        url,
        headers={"X-CMC_PRO_API_KEY": key, "Accept": "application/json"},
        method="GET"
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = resp.read().decode("utf-8")
    return {
        "endpoint": endpoint,
        "status": resp.status,
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "response_sha256": sha256_hex(raw),
        "body": json.loads(raw)
    }
