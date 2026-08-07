"""直接接続の動作確認スクリプト。リポジトリルートで demo MCP を使います。"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

from mcp_proxy import McpProxy, load_config

ROOT = Path(__file__).resolve().parents[3]


async def main() -> None:
    config, path = load_config(ROOT / "mcp.config.json")
    print(f"config: {path}")
    async with McpProxy(config) as proxy:
        tools = await proxy.list_tools("demo")
        print("tools:", [t.name for t in tools.tools])
        result = await proxy.call_tool("demo", "add", {"a": 11, "b": 31})
        print(json.dumps(_to_jsonable(result), ensure_ascii=False, indent=2))


def _to_jsonable(value: object) -> object:
    if hasattr(value, "model_dump"):
        return value.model_dump(mode="json")  # type: ignore[no-any-return]
    if hasattr(value, "__dict__"):
        return dict(value.__dict__)  # type: ignore[arg-type]
    return value


if __name__ == "__main__":
    asyncio.run(main())
