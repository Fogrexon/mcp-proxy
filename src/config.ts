import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ProxyConfig, ServerConfig } from './types.js';
import { isHttpServerConfig, isStdioServerConfig } from './types.js';

const DEFAULT_CONFIG_CANDIDATES = [
  'mcp.config.json',
  'mcp-proxy.config.json',
  '.mcp-proxy.json',
  '.cursor/mcp.json',
  'mcp.json',
];

export async function loadConfig(configPath?: string): Promise<{ config: ProxyConfig; path: string }> {
  const candidates = configPath
    ? [resolve(configPath)]
    : DEFAULT_CONFIG_CANDIDATES.map((p) => resolve(process.cwd(), p));

  let lastError: unknown;
  for (const path of candidates) {
    try {
      const raw = await readFile(path, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      const config = normalizeConfig(parsed);
      return { config, path };
    } catch (error) {
      lastError = error;
      if (configPath) break;
    }
  }

  throw new Error(
    configPath
      ? `設定ファイルを読めませんでした: ${configPath}\n${String(lastError)}`
      : `設定ファイルが見つかりません。次のいずれかを作成してください: ${DEFAULT_CONFIG_CANDIDATES.join(', ')}`,
  );
}

function normalizeConfig(raw: unknown): ProxyConfig {
  if (!raw || typeof raw !== 'object') {
    throw new Error('設定はオブジェクトである必要があります');
  }

  const obj = raw as Record<string, unknown>;
  const serversRaw =
    (obj.servers as Record<string, unknown> | undefined) ??
    (obj.mcpServers as Record<string, unknown> | undefined);

  if (!serversRaw || typeof serversRaw !== 'object') {
    throw new Error('設定に servers（または mcpServers）が必要です');
  }

  const servers: Record<string, ServerConfig> = {};
  for (const [name, value] of Object.entries(serversRaw)) {
    servers[name] = normalizeServerConfig(name, value);
  }

  if (Object.keys(servers).length === 0) {
    throw new Error('少なくとも 1 つのサーバーを定義してください');
  }

  return { servers };
}

function normalizeServerConfig(name: string, value: unknown): ServerConfig {
  if (!value || typeof value !== 'object') {
    throw new Error(`サーバー "${name}" の設定が不正です`);
  }

  const cfg = value as Record<string, unknown>;

  if (typeof cfg.url === 'string') {
    const http: ServerConfig = {
      transport: 'http',
      url: cfg.url,
    };
    if (cfg.headers && typeof cfg.headers === 'object') {
      http.headers = cfg.headers as Record<string, string>;
    }
    if (!isHttpServerConfig(http)) {
      throw new Error(`サーバー "${name}" の HTTP 設定が不正です`);
    }
    return http;
  }

  if (typeof cfg.command !== 'string') {
    throw new Error(`サーバー "${name}" には command または url が必要です`);
  }

  const stdio: ServerConfig = {
    transport: 'stdio',
    command: cfg.command,
    args: Array.isArray(cfg.args) ? (cfg.args as string[]) : undefined,
    env:
      cfg.env && typeof cfg.env === 'object'
        ? (cfg.env as Record<string, string>)
        : undefined,
    cwd: typeof cfg.cwd === 'string' ? cfg.cwd : undefined,
  };

  if (!isStdioServerConfig(stdio)) {
    throw new Error(`サーバー "${name}" の stdio 設定が不正です`);
  }

  return stdio;
}
