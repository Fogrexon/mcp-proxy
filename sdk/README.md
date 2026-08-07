# SDKs

| 言語 | 場所 | インストール |
|------|------|----------------|
| TypeScript | リポジトリルート (`mcp-proxy`) / [docs](typescript/README.md) | `npm install` |
| Python | [`python/`](python/) / [docs](python/README.md) | `cd sdk/python && uv pip install -e .` |

提供 API:

- **`McpProxy`** — MCP サーバーへ直接接続（stdio / HTTP + OAuth）
- **`McpProxyHttpClient`** — `mcp-proxy serve` の REST 経由
