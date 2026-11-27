"""Unit tests for Python 3.13 receipt auditing, cluster diagnostics, MAD scoring, and MCP RPC."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from antigravity_rwa_agent import build_mcp_server_spec, environment_status
from mcp_server import handle_rpc
from parity_analytics import (
    cluster_diagnostics,
    issuer_hhi,
    rolling_mad_scores,
    sha256_hex,
    verify_receipt,
)


class ParityPythonTests(unittest.TestCase):
    def test_verify_real_receipt_fixture_and_detect_tamper(self):
        receipt_file = Path(__file__).resolve().parent.parent / "data" / "receipt-check.json"
        if not receipt_file.exists():
            self.skipTest("data/receipt-check.json not present locally")
        receipt = json.loads(receipt_file.read_text(encoding="utf-8"))
        ok = verify_receipt(receipt)
        self.assertTrue(ok["valid"], f"Expected receipt-check.json to verify cleanly: {ok}")

        receipt["payload"]["analysis"]["status"] = "TAMPERED"
        tampered = verify_receipt(receipt)
        self.assertFalse(tampered["valid"])
        self.assertFalse(tampered["payload_match"])

    def test_cluster_diagnostics_separates_scale_outliers_and_derivatives(self):
        reps = [
            {"symbol": "SPCXx", "issuer_name": "Backed Assets", "price": 165.9, "volume_24h": 50000},
            {"symbol": "SPCXon", "issuer_name": "Ondo Assets", "price": 165.4, "volume_24h": 30000},
            {"symbol": "SPACEX", "issuer_name": "PreStocks Assets", "price": 590.5, "volume_24h": 20000},
            {"symbol": "SPCX", "issuer_name": "NA (Derivatives)", "price": 165.5, "volume_24h": 100000},
            {"symbol": "SPCX.D", "issuer_name": "Dinari Assets", "price": None, "volume_24h": None},
        ]
        diag = cluster_diagnostics(reps)
        self.assertEqual(diag["spot_wrapper_count"], 3)
        self.assertEqual(diag["derivative_count"], 1)
        self.assertEqual(diag["unpriced_count"], 1)
        self.assertEqual(diag["in_cluster_count"], 2)
        self.assertEqual(len(diag["outliers"]), 1)
        self.assertEqual(diag["outliers"][0]["symbol"], "SPACEX")
        self.assertLess(diag["unverified_cluster_spread_pct"], 0.4)

    def test_issuer_hhi_and_mad_anomalies(self):
        conc = issuer_hhi([
            {"issuer_name": "Paxos", "volume_24h": 75.0},
            {"issuer_name": "Tether", "volume_24h": 25.0},
        ])
        self.assertAlmostEqual(conc["hhi"], 0.625, places=4)
        self.assertEqual(conc["largest_issuer"], "Paxos")

        scores = rolling_mad_scores([0.2, 0.22, 0.19, 0.21, 0.2, 2.5])
        self.assertTrue(scores[-1]["anomaly"])
        self.assertGreater(scores[-1]["mad_score"], 3.5)

    def test_mcp_rpc_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            store_path = Path(tmpdir) / "parity-v2.json"
            raw = json.dumps({"status": {"error_code": "0"}})
            store_path.write_text(
                json.dumps({
                    "version": 2,
                    "captures": [{
                        "id": "cap1",
                        "source": {"retrieved_at": "2026-11-26T12:00:00Z", "response_sha256": sha256_hex(raw)},
                        "groups": [{
                            "rwa_id": 9,
                            "symbol": "SPCX",
                            "name": "SpaceX",
                            "asset_type": "stock",
                            "tokenized_market_cap": 1000000,
                            "representations": [
                                {"symbol": "SPCXx", "issuer_name": "Backed", "price": 165.0, "volume_24h": 1000},
                                {"symbol": "SPCXon", "issuer_name": "Ondo", "price": 166.0, "volume_24h": 1000},
                            ],
                        }],
                    }],
                }),
                encoding="utf-8",
            )
            init = handle_rpc({"jsonrpc": "2.0", "id": 1, "method": "initialize"}, store_path)
            self.assertEqual(init["result"]["serverInfo"]["name"], "rwa-parity-python-mcp")

            tools = handle_rpc({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}, store_path)
            self.assertEqual(len(tools["result"]["tools"]), 4)

            claim = handle_rpc({
                "jsonrpc": "2.0",
                "id": 3,
                "method": "tools/call",
                "params": {
                    "name": "check_rwa_claim",
                    "arguments": {
                        "rwa_id": 9,
                        "metric": "unverified_cluster_spread_pct",
                        "operator": "<",
                        "value": 1.0,
                    },
                },
            }, store_path)
            parsed = json.loads(claim["result"]["content"][0]["text"])
            self.assertEqual(parsed["verdict"], "SUPPORTED")

    def test_antigravity_agent_spec_and_status(self):
        spec = build_mcp_server_spec()
        self.assertEqual(spec["name"], "rwa-parity")
        self.assertTrue(spec["args"][0].endswith("mcp_server.py"))
        status = environment_status()
        self.assertTrue(status["mcp_server_exists"])
        self.assertIn("aistudio.google.com", status["api_key_setup_url"])


if __name__ == "__main__":
    unittest.main()
