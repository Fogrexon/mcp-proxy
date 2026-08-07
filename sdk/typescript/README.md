# TypeScript SDK (`mcp-proxy`)

このリポジトリのルート npm パッケージが TypeScript SDK です。

## インストール

```bash
npm install
# または他プロジェクトから path 参照:
# npm install ../mcp-proxy
```

## 2 つのクライアント

| クラス | 用途 |
|--------|------|
| `McpProxy` | MCP サーバーへ直接接続（stdio / Streamable HTTP） |
| `McpProxyHttpClient` | `mcp-proxy serve` の REST API 経由で呼び出し |

### 直接接続

```ts
import { loadConfig, McpProxy } from 'mcp-proxy';

const { config } = await loadConfig('./mcp.config.json');
const proxy = new McpProxy(config);

const tools = await proxy.listTools('demo');
const result = await proxy.callTool('demo', 'add', { a: 1, b: 2 });

await proxy.closeAll();
```

### HTTP プロキシ経由

先に `npx tsx src/cli.ts serve --port 8787` を起動してから:

```ts
import { McpProxyHttpClient } from 'mcp-proxy';

const client = new McpProxyHttpClient({ baseUrl: 'http://127.0.0.1:8787' });

await client.health();
const tools = await client.listTools('demo');
const result = await client.callTool('demo', 'echo', { message: 'hi' });
```

## API 一覧

共通:

- `listTools(serverId)`
- `callTool(serverId, name, args?)`
- `listResources(serverId)`
- `readResource(serverId, uri)`
- `listPrompts(serverId)`
- `getPrompt(serverId, name, args?)`

`McpProxy` のみ: `connect` / `disconnect` / `closeAll` / `once` / `listServerIds`
