"""Optional Google Antigravity SDK autonomous RWA analyst connected via local stdio MCP.

Core RWA Parity runtime (server.js + python/mcp_server.py) requires zero external dependencies.
To run live LLM synthesis with this optional companion agent:
  1. pip install google-antigravity
  2. Set GEMINI_API_KEY (https://aistudio.google.com/app/api-keys) or use LiteRTAgentConfig locally
  3. python python/antigravity_rwa_agent.py --prompt "Compare active RWA outliers in captures"
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
MCP_SERVER_PATH = ROOT_DIR / "python" / "mcp_server.py"
DEFAULT_PROMPT = (
    "Inspect loaded CoinMarketCap RWA captures using list_rwa_captures and analyze_rwa_group. "
    "Summarize any scale outliers, derivative wrappers, and concentrated HHI issuers."
)


def build_mcp_server_spec() -> dict[str, Any]:
    """Return the stdio MCP configuration binding this agent to python/mcp_server.py."""
    return {
        "name": "rwa-parity",
        "command": sys.executable,
        "args": [str(MCP_SERVER_PATH)],
    }


def environment_status() -> dict[str, Any]:
    """Inspect optional SDK installation and Gemini API key readiness without printing secrets."""
    sdk_installed = False
    try:
        import google.antigravity  # noqa: F401
        sdk_installed = True
    except ImportError:
        sdk_installed = False

    return {
        "mcp_server_script": str(MCP_SERVER_PATH),
        "mcp_server_exists": MCP_SERVER_PATH.exists(),
        "google_antigravity_installed": sdk_installed,
        "gemini_api_key_configured": bool(os.environ.get("GEMINI_API_KEY")),
        "api_key_setup_url": "https://aistudio.google.com/app/api-keys",
    }


async def run_agent(prompt: str, use_local_litert: bool = False) -> int:
    """Launch a Google Antigravity SDK Agent wired to the local RWA Parity MCP server."""
    try:
        from google.antigravity import Agent, LocalAgentConfig, types
    except ImportError:
        print(
            "Optional package 'google-antigravity' is not installed.\n"
            "Install it (`pip install google-antigravity`) and set GEMINI_API_KEY "
            "(https://aistudio.google.com/app/api-keys), or pass LiteRT for on-device execution.",
            file=sys.stderr,
        )
        return 1

    if not use_local_litert and not os.environ.get("GEMINI_API_KEY"):
        print(
            "GEMINI_API_KEY is missing. Get an API key at https://aistudio.google.com/app/api-keys "
            "or run with --litert for local on-device models.",
            file=sys.stderr,
        )
        return 1

    spec = build_mcp_server_spec()
    stdio_server = types.McpStdioServer(
        name=spec["name"],
        command=spec["command"],
        args=spec["args"],
    )

    if use_local_litert:
        from google.antigravity import LiteRTAgentConfig

        config = LiteRTAgentConfig(mcp_servers=[stdio_server])
    else:
        config = LocalAgentConfig(mcp_servers=[stdio_server])

    async with Agent(config) as agent:
        response = await agent.chat(prompt)
        print(await response.text())
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Optional Google Antigravity SDK RWA Research Agent")
    parser.add_argument("--check", action="store_true", help="Print MCP spec and SDK readiness JSON without calling LLMs")
    parser.add_argument("--prompt", default=DEFAULT_PROMPT, help="Research question to ask the agent")
    parser.add_argument("--litert", action="store_true", help="Use on-device LiteRTAgentConfig instead of hosted Gemini")
    args = parser.parse_args(argv)

    if args.check:
        print(json.dumps({"status": environment_status(), "mcp_spec": build_mcp_server_spec()}, indent=2))
        return 0

    return asyncio.run(run_agent(args.prompt, use_local_litert=args.litert))


if __name__ == "__main__":
    sys.exit(main())
