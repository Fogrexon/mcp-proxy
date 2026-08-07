"""HTTP プロキシ経由の動作確認。先に `npx tsx src/cli.ts serve` を起動してください。"""

from __future__ import annotations

import asyncio
import json
import os

from mcp_proxy import McpProxyHttpClient


async def main() -> None:
    base = os.environ.get("MCP_PROXY_URL", "http://127.0.0.1:8787")
    async with McpProxyHttpClient(base) as client:
        print(await client.health())
        tools = await client.list_tools("demo")
        print("tools:", [t["name"] for t in tools["tools"]])
        result = await client.call_tool("demo", "echo", {"message": "hello from python sdk"})
        print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
