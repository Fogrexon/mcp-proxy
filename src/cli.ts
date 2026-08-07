#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from './config.js';
import { startHttpProxy } from './http.js';
import { McpProxy } from './proxy.js';

function printHelp(): void {
  console.log(`mcp-proxy — LLM 以外から MCP を呼び出すプロキシ

使い方:
  mcp-proxy servers
  mcp-proxy tools <server>
  mcp-proxy call <server> <tool> [json-args|@file|key=value]
  mcp-proxy resources <server>
  mcp-proxy read <server> <uri>
  mcp-proxy prompts <server>
  mcp-proxy prompt <server> <name> [json-args|@file|key=value]
  mcp-proxy serve [--port 8787] [--host 127.0.0.1]

オプション:
  -c, --config <path>   設定ファイル (default: mcp.config.json)
  -h, --help            ヘルプ
  -v, --version         バージョン

例:
  mcp-proxy tools demo
  mcp-proxy call demo echo message=hello
  mcp-proxy call demo add a=3,b=5
  mcp-proxy serve --port 8787
`);
}

function parseArgs(argv: string[]) {
  const args = [...argv];
  let configPath: string | undefined;
  let host = '127.0.0.1';
  let port = 8787;

  const positional: string[] = [];
  while (args.length > 0) {
    const a = args.shift()!;
    if (a === '-h' || a === '--help') return { command: 'help' as const };
    if (a === '-v' || a === '--version') return { command: 'version' as const };
    if (a === '-c' || a === '--config') {
      configPath = args.shift();
      if (!configPath) throw new Error('--config にはパスが必要です');
      continue;
    }
    if (a === '--host') {
      host = args.shift() ?? host;
      continue;
    }
    if (a === '--port') {
      const raw = args.shift();
      if (!raw) throw new Error('--port には数値が必要です');
      port = Number(raw);
      if (!Number.isFinite(port)) throw new Error(`不正なポート: ${raw}`);
      continue;
    }
    if (a.startsWith('-')) {
      throw new Error(`未知のオプション: ${a}`);
    }
    positional.push(a);
  }

  const [command = 'help', ...rest] = positional;
  return { command, rest, configPath, host, port };
}

function parseJsonArgs(raw?: string): Record<string, unknown> {
  if (!raw) return {};
  if (raw.startsWith('@')) {
    const text = readFileSync(raw.slice(1), 'utf8');
    return parseJsonArgs(text.trim());
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('引数は JSON オブジェクトである必要があります');
    }
    return parsed as Record<string, unknown>;
  } catch (jsonError) {
    if (raw.includes('=')) {
      const obj: Record<string, unknown> = {};
      for (const part of raw.split(',')) {
        const idx = part.indexOf('=');
        if (idx <= 0) continue;
        const key = part.slice(0, idx).trim();
        const value = part.slice(idx + 1).trim();
        if (/^-?\d+(\.\d+)?$/.test(value)) {
          obj[key] = Number(value);
        } else if (value === 'true' || value === 'false') {
          obj[key] = value === 'true';
        } else {
          obj[key] = value;
        }
      }
      if (Object.keys(obj).length > 0) return obj;
    }
    throw jsonError;
  }
}

function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2));

  if (parsed.command === 'help') {
    printHelp();
    return;
  }
  if (parsed.command === 'version') {
    console.log('1.0.0');
    return;
  }

  const { config, path } = await loadConfig(parsed.configPath);
  const proxy = new McpProxy(config);

  const shutdown = async () => {
    await proxy.closeAll();
  };
  process.on('SIGINT', () => {
    void shutdown().finally(() => process.exit(0));
  });
  process.on('SIGTERM', () => {
    void shutdown().finally(() => process.exit(0));
  });

  try {
    switch (parsed.command) {
      case 'servers': {
        printJson({
          config: path,
          servers: proxy.listServerIds().map((id) => ({
            id,
            ...('url' in proxy.getServerConfig(id)
              ? { transport: 'http', url: (proxy.getServerConfig(id) as { url: string }).url }
              : {
                  transport: 'stdio',
                  command: (proxy.getServerConfig(id) as { command: string }).command,
                  args: (proxy.getServerConfig(id) as { args?: string[] }).args ?? [],
                }),
          })),
        });
        break;
      }
      case 'tools': {
        const [serverId] = parsed.rest;
        if (!serverId) throw new Error('使い方: mcp-proxy tools <server>');
        printJson(await proxy.listTools(serverId));
        break;
      }
      case 'call': {
        const [serverId, toolName, jsonArgs] = parsed.rest;
        if (!serverId || !toolName) {
          throw new Error('使い方: mcp-proxy call <server> <tool> [json-args]');
        }
        printJson(await proxy.callTool(serverId, toolName, parseJsonArgs(jsonArgs)));
        break;
      }
      case 'resources': {
        const [serverId] = parsed.rest;
        if (!serverId) throw new Error('使い方: mcp-proxy resources <server>');
        printJson(await proxy.listResources(serverId));
        break;
      }
      case 'read': {
        const [serverId, uri] = parsed.rest;
        if (!serverId || !uri) throw new Error('使い方: mcp-proxy read <server> <uri>');
        printJson(await proxy.readResource(serverId, uri));
        break;
      }
      case 'prompts': {
        const [serverId] = parsed.rest;
        if (!serverId) throw new Error('使い方: mcp-proxy prompts <server>');
        printJson(await proxy.listPrompts(serverId));
        break;
      }
      case 'prompt': {
        const [serverId, name, jsonArgs] = parsed.rest;
        if (!serverId || !name) {
          throw new Error('使い方: mcp-proxy prompt <server> <name> [json-args]');
        }
        const args = parseJsonArgs(jsonArgs) as Record<string, string>;
        printJson(await proxy.getPrompt(serverId, name, args));
        break;
      }
      case 'serve': {
        const handle = await startHttpProxy(proxy, {
          host: parsed.host,
          port: parsed.port,
        });
        console.error(`mcp-proxy HTTP listening on http://${handle.host}:${handle.port}`);
        console.error(`config: ${resolve(path)}`);
        await new Promise(() => {});
        break;
      }
      default:
        throw new Error(`未知のコマンド: ${parsed.command}\n--help を参照してください`);
    }
  } finally {
    if (parsed.command !== 'serve') {
      await proxy.closeAll();
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
