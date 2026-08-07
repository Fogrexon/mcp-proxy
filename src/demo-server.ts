import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

/**
 * 動作確認用のデモ MCP サーバー。
 * echo / add / about リソース / greeting プロンプトを提供する。
 */
function createServer(): McpServer {
  const server = new McpServer({ name: 'demo', version: '1.0.0' });

  server.registerTool(
    'echo',
    {
      description: '入力テキストをそのまま返す',
      inputSchema: z.object({
        message: z.string().describe('エコーする文字列'),
      }),
    },
    async ({ message }) => ({
      content: [{ type: 'text', text: message }],
    }),
  );

  server.registerTool(
    'add',
    {
      description: '2 つの数値を足し算する',
      inputSchema: z.object({
        a: z.number().describe('第1オペランド'),
        b: z.number().describe('第2オペランド'),
      }),
    },
    async ({ a, b }) => ({
      content: [{ type: 'text', text: String(a + b) }],
      structuredContent: { sum: a + b },
    }),
  );

  server.registerTool(
    'get_time',
    {
      description: '現在の ISO 時刻を返す',
      inputSchema: z.object({}),
    },
    async () => ({
      content: [{ type: 'text', text: new Date().toISOString() }],
    }),
  );

  server.registerResource(
    'about',
    'demo://about',
    {
      title: 'About demo server',
      mimeType: 'text/plain',
      description: 'デモ MCP サーバーの説明',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/plain',
          text: 'mcp-proxy 同梱のデモ MCP サーバーです。echo / add / get_time ツールを提供します。',
        },
      ],
    }),
  );

  server.registerPrompt(
    'greeting',
    {
      description: '名前付きの挨拶プロンプトを返す',
      argsSchema: z.object({
        name: z.string().describe('挨拶する相手の名前'),
      }),
    },
    async ({ name }) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Hello, ${name}! Please introduce yourself briefly.`,
          },
        },
      ],
    }),
  );

  return server;
}

serveStdio(createServer);
console.error('demo MCP server running on stdio');
