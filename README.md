# mcp-proxy

LLM ホスト向けに用意されている MCP（Model Context Protocol）を、**プログラム / CLI / HTTP** から同じように呼び出すためのプロキシです。

```
CLI / curl / 自前コード
        │
        ▼
    mcp-proxy   ← このリポジトリ
        │  (@modelcontextprotocol/client)
        ▼
   MCP Server(s)  (stdio / Streamable HTTP)
```

## できること

- 設定ファイルで複数の MCP サーバーを登録
- **CLI**: `tools` / `call` / `resources` / `read` / `prompts` / `prompt`
- **HTTP REST**: 同じ操作を JSON API で公開
- **ライブラリ**: TypeScript / Python SDK

## セットアップ

```bash
npm install
cp mcp.config.example.json mcp.config.json
```

## 設定

`mcp.config.json` は gitignore 対象です。テンプレートからコピーしてください。

Cursor / Claude Desktop と同じく `servers` または `mcpServers` 形式です。

探索順: `mcp.config.json` → `mcp-proxy.config.json` → `.mcp-proxy.json` → `.cursor/mcp.json` → `mcp.json`

```json
{
  "servers": {
    "demo": {
      "command": "npx",
      "args": ["tsx", "src/demo-server.ts"],
      "cwd": "."
    },
    "remote": {
      "url": "https://example.com/mcp"
    }
  }
}
```

HTTP の MCP で OAuth が必要な場合、初回接続時にブラウザが開き、トークンは `~/.mcp-proxy/oauth/<server>.json` に保存されます。

## CLI

```bash
npx tsx src/cli.ts servers
npx tsx src/cli.ts tools demo
npx tsx src/cli.ts call demo echo message=hello
npx tsx src/cli.ts call demo add a=3,b=5
npx tsx src/cli.ts resources demo
npx tsx src/cli.ts read demo demo://about
npx tsx src/cli.ts serve --port 8787
```

## HTTP API

`serve` 後:

| Method | Path | 説明 |
|--------|------|------|
| GET | `/health` | ヘルスチェック |
| GET | `/servers` | サーバー一覧 |
| GET | `/servers/:id/tools` | ツール一覧 |
| POST | `/servers/:id/tools/:name` | ツール呼び出し |
| GET | `/servers/:id/resources` | リソース一覧 |
| POST | `/servers/:id/resources/read` | `{ "uri": "..." }` |
| GET | `/servers/:id/prompts` | プロンプト一覧 |
| POST | `/servers/:id/prompts/:name` | `{ "arguments": { ... } }` |

## SDK

- TypeScript: [sdk/typescript/README.md](sdk/typescript/README.md)
- Python: [sdk/python/README.md](sdk/python/README.md)

## 構成

| パス | 役割 |
|------|------|
| `src/proxy.ts` | MCP Client 接続コア |
| `src/oauth.ts` | HTTP MCP 向け汎用 OAuth |
| `src/http.ts` | REST プロキシ |
| `src/http-client.ts` | REST クライアント |
| `src/cli.ts` | CLI |
| `src/demo-server.ts` | デモ MCP |
| `sdk/python/` | Python SDK |
| `mcp.config.example.json` | 設定テンプレート |
