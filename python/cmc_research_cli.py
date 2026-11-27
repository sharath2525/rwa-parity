"""Command-line research and receipt-auditing tool for RWA Parity (Python 3.13)."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from parity_analytics import (
    audit_capture_store,
    cluster_diagnostics,
    fetch_cmc_json,
    issuer_hhi,
    verify_receipt,
)


def cmd_verify_receipt(target: str) -> int:
    raw = sys.stdin.read() if target == "-" else Path(target).read_text(encoding="utf-8")
    result = verify_receipt(json.loads(raw))
    print(json.dumps(result, indent=2))
    return 0 if result["valid"] else 1


def cmd_audit_store(store_file: str, limit: int) -> int:
    summary = audit_capture_store(store_file)
    summary["assets"] = summary.get("assets", [])[:limit]
    print(json.dumps(summary, indent=2))
    return 0


def cmd_inspect(store_file: str, rwa_id: int, live: bool) -> int:
    if live:
        res = fetch_cmc_json("/v5/real-world-assets/quotes/latest", {"rwa_id": rwa_id, "convert": "USD"})
        groups = res["body"].get("data", {}).get("rwa_assets", [])
        if not groups:
            print(json.dumps({"error": f"RWA {rwa_id} not found in live response."}))
            return 1
        group = groups[0]
        reps = group.get("tokens", [])
        out = {
            "source": "live",
            "rwa_id": group.get("rwa_id"),
            "symbol": group.get("symbol"),
            "name": group.get("name"),
            "response_sha256": res["response_sha256"],
            "diagnostics": cluster_diagnostics(reps),
            "issuer_concentration": issuer_hhi(reps)
        }
        print(json.dumps(out, indent=2))
        return 0

    summary = audit_capture_store(store_file)
    match = next((row for row in summary.get("assets", []) if str(row.get("rwa_id")) == str(rwa_id)), None)
    if not match:
        print(json.dumps({"error": f"RWA {rwa_id} not present in {store_file}."}))
        return 1
    print(json.dumps({"source": "retained_store", **match}, indent=2))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="RWA Parity Python 3.13 CLI Auditor")
    sub = parser.add_subparsers(dest="command", required=True)

    p_verify = sub.add_parser("verify-receipt", help="Verify canonical receipt SHA-256 and raw source hashes")
    p_verify.add_argument("file", help="Path to passport JSON or '-' for stdin")

    p_audit = sub.add_parser("audit-store", help="Audit retained captures in data/parity-v2.json")
    p_audit.add_argument("--store", default="data/parity-v2.json")
    p_audit.add_argument("--limit", type=int, default=15)

    p_inspect = sub.add_parser("inspect", help="Inspect one RWA group from retained store or live CMC")
    p_inspect.add_argument("--rwa-id", type=int, required=True)
    p_inspect.add_argument("--store", default="data/parity-v2.json")
    p_inspect.add_argument("--live", action="store_true")

    args = parser.parse_args(argv)
    if args.command == "verify-receipt":
        return cmd_verify_receipt(args.file)
    if args.command == "audit-store":
        return cmd_audit_store(args.store, args.limit)
    if args.command == "inspect":
        return cmd_inspect(args.store, args.rwa_id, args.live)
    return 1


if __name__ == "__main__":
    sys.exit(main())
