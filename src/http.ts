import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { McpProxy } from './proxy.js';

export type HttpServerOptions = {
  host?: string;
  port?: number;
};

type JsonBody = Record<string, unknown>;

async function readJson(req: IncomingMessage): Promise<JsonBody> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  if (chunks.length === 0) return {};
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  const parsed = JSON.parse(text) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('リクエストボディは JSON オブジェクトである必要があります');
  }
  return parsed as JsonBody;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(payload);
}

function matchPath(pathname: string, pattern: string): Record<string, string> | null {
  const pathParts = pathname.split('/').filter(Boolean);
  const patternParts = pattern.split('/').filter(Boolean);
  if (pathParts.length !== patternParts.length) return null;

  const params: Record<string, string> = {};
  for (let i = 0; i < patternParts.length; i++) {
    const pp = patternParts[i]!;
    const pv = pathParts[i]!;
    if (pp.startsWith(':')) {
      params[pp.slice(1)] = decodeURIComponent(pv);
    } else if (pp !== pv) {
      return null;
    }
  }
  return params;
}

/**
 * MCP を REST 経由で呼べる HTTP プロキシ。
 * 接続はプールされ、リクエスト間で再利用される。
 */
export function startHttpProxy(proxy: McpProxy, options: HttpServerOptions = {}) {
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 8787;

  const server = createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') {
        sendJson(res, 204, {});
        return;
      }

      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const { pathname } = url;
      const method = req.method ?? 'GET';

      if (method === 'GET' && pathname === '/health') {
        sendJson(res, 200, { ok: true });
        return;
      }

      if (method === 'GET' && pathname === '/servers') {
        sendJson(res, 200, {
          servers: proxy.listServerIds().map((id) => ({
            id,
            config: summarizeConfig(proxy.getServerConfig(id)),
          })),
        });
        return;
      }

      {
        const m = matchPath(pathname, '/servers/:id/tools');
        if (m && method === 'GET') {
          const result = await proxy.listTools(m.id!, true);
          sendJson(res, 200, result);
          return;
        }
      }

      {
        const m = matchPath(pathname, '/servers/:id/tools/:name');
        if (m && method === 'POST') {
          const body = await readJson(req);
          const args = (body.arguments ?? body.args ?? body) as Record<string, unknown>;
          // body 全体が arguments の場合、ネストキーを除外
          const cleanArgs =
            'arguments' in body || 'args' in body
              ? ((body.arguments ?? body.args) as Record<string, unknown>)
              : args;
          const result = await proxy.callTool(m.id!, m.name!, cleanArgs ?? {}, true);
          sendJson(res, 200, result);
          return;
        }
      }

      {
        const m = matchPath(pathname, '/servers/:id/resources');
        if (m && method === 'GET') {
          const result = await proxy.listResources(m.id!, true);
          sendJson(res, 200, result);
          return;
        }
      }

      {
        const m = matchPath(pathname, '/servers/:id/resources/read');
        if (m && method === 'POST') {
          const body = await readJson(req);
          const uri = String(body.uri ?? '');
          if (!uri) {
            sendJson(res, 400, { error: 'uri が必要です' });
            return;
          }
          const result = await proxy.readResource(m.id!, uri, true);
          sendJson(res, 200, result);
          return;
        }
      }

      {
        const m = matchPath(pathname, '/servers/:id/prompts');
        if (m && method === 'GET') {
          const result = await proxy.listPrompts(m.id!, true);
          sendJson(res, 200, result);
          return;
        }
      }

      {
        const m = matchPath(pathname, '/servers/:id/prompts/:name');
        if (m && method === 'POST') {
          const body = await readJson(req);
          const args = (body.arguments ?? body.args ?? {}) as Record<string, string>;
          const result = await proxy.getPrompt(m.id!, m.name!, args, true);
          sendJson(res, 200, result);
          return;
        }
      }

      if (method === 'GET' && pathname === '/') {
        sendJson(res, 200, {
          name: 'mcp-proxy',
          description: 'LLM 以外から MCP を呼び出す HTTP / CLI プロキシ',
          endpoints: [
            'GET  /health',
            'GET  /servers',
            'GET  /servers/:id/tools',
            'POST /servers/:id/tools/:name',
            'GET  /servers/:id/resources',
            'POST /servers/:id/resources/read',
            'GET  /servers/:id/prompts',
            'POST /servers/:id/prompts/:name',
          ],
        });
        return;
      }

      sendJson(res, 404, { error: `Not found: ${method} ${pathname}` });
    } catch (error) {
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });

  return new Promise<{ host: string; port: number; close: () => Promise<void> }>((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      resolvePromise({
        host,
        port,
        close: async () => {
          await proxy.closeAll();
          await new Promise<void>((res, rej) => {
            server.close((err) => (err ? rej(err) : res()));
          });
        },
      });
    });
  });
}

function summarizeConfig(config: ReturnType<McpProxy['getServerConfig']>) {
  if ('url' in config) {
    return { transport: 'http', url: config.url };
  }
  return {
    transport: 'stdio',
    command: config.command,
    args: config.args ?? [],
  };
}
