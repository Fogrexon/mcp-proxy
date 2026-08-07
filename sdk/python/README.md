# mcp-proxy Python SDK

LLM 以外から MCP を呼び出す Python クライアントです。TypeScript SDK と同じ API 思想です。

## インストール

リポジトリ内から:

```bash
cd sdk/python
uv pip install -e .
# または
pip install -e .
```

依存: 公式 [`mcp`](https://pypi.org/project/mcp/)（Python MCP SDK）と `httpx`。

## 2 つのクライアント

| クラス | 用途 |
|--------|------|
| `McpProxy` | MCP サーバーへ直接接続（stdio / Streamable HTTP） |
| `McpProxyHttpClient` | `mcp-proxy serve` の REST API 経由 |

### 直接接続

```python
import asyncio
from mcp_proxy import load_config, McpProxy

async def main() -> None:
    config, _path = load_config("../../../mcp.config.json")
    async with McpProxy(config) as proxy:
        tools = await proxy.list_tools("demo")
        print(tools)
        result = await proxy.call_tool("demo", "add", {"a": 1, "b": 2})
        print(result)

asyncio.run(main())
```

### HTTP プロキシ経由

```python
import asyncio
from mcp_proxy import McpProxyHttpClient

async def main() -> None:
    async with McpProxyHttpClient("http://127.0.0.1:8787") as client:
        print(await client.health())
        print(await client.call_tool("demo", "echo", {"message": "hi"}))

asyncio.run(main())
```

## API

- `list_tools(server_id, *, keep_alive=False)`
- `call_tool(server_id, name, arguments=None, *, keep_alive=False)`
- `list_resources` / `read_resource`
- `list_prompts` / `get_prompt`
- `connect` / `disconnect` / `close_all`（`McpProxy` のみ）
