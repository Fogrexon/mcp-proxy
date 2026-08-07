/**
 * `mcp-proxy serve` が公開する REST API 向けのクライアント SDK。
 * リモートのプロキシに対してツール / リソース / プロンプトを呼び出す。
 */
export type McpProxyHttpClientOptions = {
  /** 例: http://127.0.0.1:8787 */
  baseUrl: string;
  /** 追加 HTTP ヘッダ */
  headers?: Record<string, string>;
  /** fetch 実装（テスト用） */
  fetch?: typeof fetch;
};

export class McpProxyHttpClient {
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;
  private readonly fetchImpl: typeof fetch;

  constructor(options: McpProxyHttpClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.headers = { 'Content-Type': 'application/json', ...(options.headers ?? {}) };
    this.fetchImpl = options.fetch ?? fetch;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: this.headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const data = text ? (JSON.parse(text) as unknown) : null;
    if (!res.ok) {
      const err =
        data && typeof data === 'object' && data !== null && 'error' in data
          ? String((data as { error: unknown }).error)
          : text || res.statusText;
      throw new Error(`HTTP ${res.status}: ${err}`);
    }
    return data as T;
  }

  health(): Promise<{ ok: boolean }> {
    return this.request('GET', '/health');
  }

  listServers(): Promise<{ servers: Array<{ id: string; config: unknown }> }> {
    return this.request('GET', '/servers');
  }

  listTools(serverId: string): Promise<{ tools: unknown[] }> {
    return this.request('GET', `/servers/${encodeURIComponent(serverId)}/tools`);
  }

  callTool(
    serverId: string,
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<unknown> {
    return this.request(
      'POST',
      `/servers/${encodeURIComponent(serverId)}/tools/${encodeURIComponent(name)}`,
      args,
    );
  }

  listResources(serverId: string): Promise<{ resources: unknown[] }> {
    return this.request('GET', `/servers/${encodeURIComponent(serverId)}/resources`);
  }

  readResource(serverId: string, uri: string): Promise<unknown> {
    return this.request('POST', `/servers/${encodeURIComponent(serverId)}/resources/read`, {
      uri,
    });
  }

  listPrompts(serverId: string): Promise<{ prompts: unknown[] }> {
    return this.request('GET', `/servers/${encodeURIComponent(serverId)}/prompts`);
  }

  getPrompt(
    serverId: string,
    name: string,
    args: Record<string, string> = {},
  ): Promise<unknown> {
    return this.request(
      'POST',
      `/servers/${encodeURIComponent(serverId)}/prompts/${encodeURIComponent(name)}`,
      { arguments: args },
    );
  }
}
