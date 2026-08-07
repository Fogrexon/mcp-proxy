import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import type { ProxyConfig, ServerConfig } from './types.js';
import { isHttpServerConfig } from './types.js';
import { InteractiveOAuthProvider } from './oauth.js';

export type ConnectedServer = {
  id: string;
  client: Client;
  config: ServerConfig;
};

/**
 * LLM ホストの代わりに MCP サーバーへ接続し、ツール / リソース / プロンプトを
 * プログラムや CLI / HTTP から呼べるようにするプロキシ。
 */
export class McpProxy {
  private readonly connections = new Map<string, ConnectedServer>();
  private readonly oauthProviders = new Map<string, InteractiveOAuthProvider>();

  constructor(private readonly config: ProxyConfig) {}

  listServerIds(): string[] {
    return Object.keys(this.config.servers);
  }

  getServerConfig(serverId: string): ServerConfig {
    const cfg = this.config.servers[serverId];
    if (!cfg) {
      throw new Error(
        `未知のサーバー: ${serverId}（利用可能: ${this.listServerIds().join(', ') || '(なし)'}）`,
      );
    }
    return cfg;
  }

  async connect(serverId: string): Promise<ConnectedServer> {
    const existing = this.connections.get(serverId);
    if (existing) return existing;

    const config = this.getServerConfig(serverId);
    const client = new Client({ name: 'mcp-proxy', version: '1.0.0' });

    if (isHttpServerConfig(config)) {
      // HTTP サーバー: OAuth が必要な場合はブラウザ認証を行う
      const oauthProvider = new InteractiveOAuthProvider({ serverName: serverId });
      this.oauthProviders.set(serverId, oauthProvider);

      // コールバック用サーバーを先に起動し、実ポートを確定してから connect
      await oauthProvider.start();

      const createTransport = () =>
        new StreamableHTTPClientTransport(new URL(config.url), {
          authProvider: oauthProvider as any,
          requestInit: config.headers ? { headers: config.headers } : undefined,
        });

      let transport = createTransport();
      let connectedClient = client;

      try {
        await connectedClient.connect(transport);
        oauthProvider.stop();
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        const needsAuth =
          errMsg.includes('401') ||
          errMsg.includes('Unauthorized') ||
          errMsg.includes('invalid_token') ||
          errMsg.includes('REDIRECT') ||
          /auth/i.test(errMsg);

        if (!needsAuth) {
          oauthProvider.stop();
          throw err;
        }

        console.error(`[${serverId}] OAuth 認証が必要です。ブラウザで認証してください...`);
        const params = await oauthProvider.waitForCallback();
        await transport.finishAuth(params);

        // finishAuth 後は transport / client を新規作成して再接続
        await connectedClient.close().catch(() => {});
        transport = createTransport();
        connectedClient = new Client({ name: 'mcp-proxy', version: '1.0.0' });
        await connectedClient.connect(transport);
      }

      const connected: ConnectedServer = { id: serverId, client: connectedClient, config };
      this.connections.set(serverId, connected);
      return connected;
    } else {
      const transport = new StdioClientTransport({
        command: config.command,
        args: config.args,
        env: config.env,
        cwd: config.cwd,
        stderr: 'pipe',
      });

      const stderr = transport.stderr;
      if (stderr && typeof (stderr as NodeJS.ReadableStream).on === 'function') {
        (stderr as NodeJS.ReadableStream).on('data', (chunk: Buffer | string) => {
          const text = chunk.toString().trim();
          if (text) process.stderr.write(`[mcp:${serverId}] ${text}\n`);
        });
      }

      await client.connect(transport);
    }

    const connected: ConnectedServer = { id: serverId, client, config };
    this.connections.set(serverId, connected);
    return connected;
  }

  async disconnect(serverId: string): Promise<void> {
    const connected = this.connections.get(serverId);
    this.oauthProviders.delete(serverId);
    if (!connected) return;
    this.connections.delete(serverId);
    await connected.client.close();
  }

  async closeAll(): Promise<void> {
    const ids = [...this.connections.keys()];
    await Promise.all(ids.map((id) => this.disconnect(id)));
  }

  /** ワンショット実行（未接続なら接続 → 処理 → 切断） */
  async once<T>(serverId: string, fn: (client: Client) => Promise<T>): Promise<T> {
    const wasConnected = this.connections.has(serverId);
    const connected = await this.connect(serverId);
    try {
      return await fn(connected.client);
    } finally {
      if (!wasConnected) {
        await this.disconnect(serverId);
      }
    }
  }

  async listTools(serverId: string, keepAlive = false) {
    if (keepAlive) {
      const { client } = await this.connect(serverId);
      return client.listTools();
    }
    return this.once(serverId, (c) => c.listTools());
  }

  async callTool(
    serverId: string,
    name: string,
    args: Record<string, unknown> = {},
    keepAlive = false,
  ) {
    const run = (c: Client) => c.callTool({ name, arguments: args });
    if (keepAlive) {
      const { client } = await this.connect(serverId);
      return run(client);
    }
    return this.once(serverId, run);
  }

  async listResources(serverId: string, keepAlive = false) {
    if (keepAlive) {
      const { client } = await this.connect(serverId);
      return client.listResources();
    }
    return this.once(serverId, (c) => c.listResources());
  }

  async readResource(serverId: string, uri: string, keepAlive = false) {
    const run = (c: Client) => c.readResource({ uri });
    if (keepAlive) {
      const { client } = await this.connect(serverId);
      return run(client);
    }
    return this.once(serverId, run);
  }

  async listPrompts(serverId: string, keepAlive = false) {
    if (keepAlive) {
      const { client } = await this.connect(serverId);
      return client.listPrompts();
    }
    return this.once(serverId, (c) => c.listPrompts());
  }

  async getPrompt(
    serverId: string,
    name: string,
    args: Record<string, string> = {},
    keepAlive = false,
  ) {
    const run = (c: Client) => c.getPrompt({ name, arguments: args });
    if (keepAlive) {
      const { client } = await this.connect(serverId);
      return run(client);
    }
    return this.once(serverId, run);
  }
}
