"""Zero-dependency Python 3.13 stdio MCP server exposing RWA Parity research tools."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from parity_analytics import (
    VERSION,
    audit_capture_store,
    cluster_diagnostics,
    issuer_hhi,
    verify_receipt,
)

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_STORE = ROOT_DIR / "data" / "parity-v2.json"

TOOLS = [
    {
        "name": "list_rwa_captures",
        "description": "List tokenized Real World Assets from retained CMC captures with cluster spreads, outliers, and HHI concentration.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "limit": {"type": "integer", "minimum": 1, "maximum": 100, "default": 20},
                "asset_type": {"type": "string", "description": "Optional filter: stock, commodity, etf, government_security, currency, real_estate"}
            }
        }
    },
    {
        "name": "analyze_rwa_group",
        "description": "Analyze one CMC rwa_id from retained captures, separating spot wrappers, derivatives, and denomination scale outliers.",
        "inputSchema": {
            "type": "object",
            "properties": {"rwa_id": {"type": "integer"}},
            "required": ["rwa_id"]
        }
    },
    {
        "name": "verify_passport_receipt",
        "description": "Independently verify an exported RWA Parity JSON passport SHA-256 receipt and raw CMC response hashes.",
        "inputSchema": {
            "type": "object",
            "properties": {"receipt_path": {"type": "string"}},
            "required": ["receipt_path"]
        }
    },
    {
        "name": "check_rwa_claim",
        "description": "Evaluate a numeric threshold claim (spread_pct or hhi) against a retained RWA group.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "rwa_id": {"type": "integer"},
                "metric": {"type": "string", "enum": ["unverified_cluster_spread_pct", "hhi"]},
                "operator": {"type": "string", "enum": ["<", "<=", ">", ">="]},
                "value": {"type": "number"}
            },
            "required": ["rwa_id", "metric", "operator", "value"]
        }
    }
]


def _load_latest_group(rwa_id: int, store_path: Path = DEFAULT_STORE) -> tuple[dict[str, Any] | None, str | None]:
    if not store_path.exists():
        return None, None
    data = json.loads(store_path.read_text(encoding="utf-8"))
    found = None
    observed_at = None
    for cap in data.get("captures", []):
        for g in cap.get("groups", []):
            if str(g.get("rwa_id")) == str(rwa_id):
                found = g
                observed_at = cap.get("source", {}).get("retrieved_at")
    return found, observed_at


def call_tool(name: str, args: dict[str, Any], store_path: Path = DEFAULT_STORE) -> dict[str, Any]:
    if name == "list_rwa_captures":
        summary = audit_capture_store(store_path)
        assets = summary.get("assets", [])
        if args.get("asset_type"):
            assets = [a for a in assets if a.get("asset_type") == args["asset_type"]]
        limit = max(1, min(100, int(args.get("limit", 20))))
        return {"capture_count": summary.get("capture_count", 0), "assets": assets[:limit]}

    if name == "analyze_rwa_group":
        rwa_id = int(args["rwa_id"])
        group, observed_at = _load_latest_group(rwa_id, store_path)
        if not group:
            return {"error": f"RWA ID {rwa_id} not found in capture store."}
        reps = group.get("representations", [])
        return {
            "rwa_id": rwa_id,
            "symbol": group.get("symbol"),
            "name": group.get("name"),
            "observed_at": observed_at,
            "diagnostics": cluster_diagnostics(reps),
            "issuer_concentration": issuer_hhi(reps),
            "note": "Use PAXG/XAUt/XAUM unit review for qualified Gold parity; cluster spread is diagnostic only."
        }

    if name == "verify_passport_receipt":
        target = Path(str(args["receipt_path"]))
        if not target.exists():
            return {"valid": False, "reason": f"File not found: {target}"}
        return verify_receipt(json.loads(target.read_text(encoding="utf-8")))

    if name == "check_rwa_claim":
        rwa_id = int(args["rwa_id"])
        group, observed_at = _load_latest_group(rwa_id, store_path)
        if not group:
            return {"verdict": "UNVERIFIABLE", "reason": f"RWA ID {rwa_id} not found."}
        reps = group.get("representations", [])
        diag = cluster_diagnostics(reps)
        conc = issuer_hhi(reps)
        metric = str(args["metric"])
        observed = diag.get("unverified_cluster_spread_pct") if metric == "unverified_cluster_spread_pct" else conc.get("hhi")
        if observed is None:
            return {"verdict": "UNVERIFIABLE", "metric": metric, "observed": None}
        ops = {
            "<": lambda a, b: a < b,
            "<=": lambda a, b: a <= b,
            ">": lambda a, b: a > b,
            ">=": lambda a, b: a >= b
        }
        threshold = float(args["value"])
        op = str(args["operator"])
        verdict = "SUPPORTED" if ops[op](float(observed), threshold) else "CONTRADICTED"
        return {
            "rwa_id": rwa_id,
            "observed_at": observed_at,
            "metric": metric,
            "operator": op,
            "value": threshold,
            "observed": observed,
            "verdict": verdict
        }

    raise ValueError(f"Unknown tool: {name}")


def handle_rpc(request: dict[str, Any], store_path: Path = DEFAULT_STORE) -> dict[str, Any] | None:
    req_id = request.get("id")
    method = request.get("method")
    params = request.get("params") or {}

    if method == "notifications/initialized":
        return None
    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": "2024-11-05",
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "rwa-parity-python-mcp", "version": VERSION}
            }
        }
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}}
    if method == "tools/call":
        try:
            payload = call_tool(str(params.get("name", "")), params.get("arguments") or {}, store_path)
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {"content": [{"type": "text", "text": json.dumps(payload, indent=2)}]}
            }
        except Exception as exc:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "error": {"code": -32602, "message": str(exc)}
            }
    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"}
    }


def main() -> None:
    for line in sys.stdin:
        text = line.strip()
        if not text:
            continue
        response = handle_rpc(json.loads(text))
        if response is not None:
            sys.stdout.write(json.dumps(response) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
