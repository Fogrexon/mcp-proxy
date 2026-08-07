import { createServer, type Server } from 'node:http';
import { exec } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import type { AddressInfo } from 'node:net';

export type InteractiveOAuthProviderOptions = {
  serverName?: string;
  /** 固定ポート（省略時は空きポートを自動割り当て） */
  redirectPort?: number;
  /** トークン保存先（省略時: ~/.mcp-proxy/oauth/<serverName>.json） */
  persistPath?: string;
};

type PersistedOAuthState = {
  clientInfo?: Record<string, unknown>;
  tokens?: Record<string, unknown>;
  discoveryState?: Record<string, unknown>;
};

/**
 * ブラウザを開いて OAuth 認証を行うインタラクティブな OAuthClientProvider。
 *
 * 使い方:
 * 1. await provider.start()  — コールバック用 HTTP サーバーを起動し、実ポートを確定
 * 2. transport に authProvider として渡して connect
 * 3. Unauthorized / REDIRECT 後に await provider.waitForCallback()
 * 4. transport.finishAuth(params)
 * 5. 再 connect（新しい transport）
 */
export class InteractiveOAuthProvider {
  private _clientInfo: Record<string, unknown> | undefined;
  private _tokens: Record<string, unknown> | undefined;
  private _discoveryState: Record<string, unknown> | undefined;
  private _codeVerifier?: string;
  private _redirectPort = 0;
  private _serverName: string;
  private _persistPath: string;
  private _server?: Server;
  private _callbackPromise?: Promise<URLSearchParams>;
  private _callbackResolve?: (params: URLSearchParams) => void;
  private _callbackReject?: (err: Error) => void;

  constructor(private readonly options: InteractiveOAuthProviderOptions = {}) {
    this._serverName = options.serverName ?? 'MCP';
    if (options.redirectPort) this._redirectPort = options.redirectPort;
    this._persistPath =
      options.persistPath ??
      join(homedir(), '.mcp-proxy', 'oauth', `${this._serverName}.json`);
    this._load();
  }

  get redirectUrl(): string {
    if (!this._redirectPort) {
      throw new Error(
        `[${this._serverName}] redirectUrl が未確定です。先に provider.start() を呼んでください`,
      );
    }
    return `http://127.0.0.1:${this._redirectPort}/callback`;
  }

  get clientMetadata(): Record<string, unknown> {
    return {
      redirect_uris: [this.redirectUrl],
      client_name: `mcp-proxy (${this._serverName})`,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  }

  clientInformation(): Record<string, unknown> | undefined {
    return this._clientInfo;
  }

  saveClientInformation(info: Record<string, unknown>): void {
    this._clientInfo = info;
    this._save();
  }

  tokens(): Record<string, unknown> | undefined {
    return this._tokens;
  }

  saveTokens(tokens: Record<string, unknown>): void {
    this._tokens = tokens;
    this._save();
    const accessToken = String(tokens.access_token ?? '');
    console.error(
      `[${this._serverName}] OAuth トークンを保存しました（access_token: ${accessToken.slice(0, 12)}...）`,
    );
  }

  discoveryState(): Record<string, unknown> | undefined {
    return this._discoveryState;
  }

  saveDiscoveryState(state: Record<string, unknown>): void {
    this._discoveryState = state;
    this._save();
  }

  redirectToAuthorization(authorizationUrl: URL): void {
    const urlStr = authorizationUrl.toString();
    console.error(`[${this._serverName}] OAuth 認証のためブラウザを開きます...`);
    console.error(`[${this._serverName}] ${urlStr}`);
    const cmd =
      process.platform === 'win32'
        ? `cmd /c start "" "${urlStr}"`
        : process.platform === 'darwin'
          ? `open "${urlStr}"`
          : `xdg-open "${urlStr}"`;
    exec(cmd, (err) => {
      if (err) {
        console.error(`[${this._serverName}] ブラウザ起動失敗。URL を手動で開いてください`);
      }
    });
  }

  saveCodeVerifier(codeVerifier: string): void {
    this._codeVerifier = codeVerifier;
  }

  codeVerifier(): string {
    return this._codeVerifier ?? '';
  }

  /** コールバック受信用 HTTP サーバーを起動し、実ポートを確定する。 */
  async start(): Promise<string> {
    if (this._server && this._redirectPort) {
      return this.redirectUrl;
    }

    this._callbackPromise = new Promise<URLSearchParams>((resolve, reject) => {
      this._callbackResolve = resolve;
      this._callbackReject = reject;
    });

    await new Promise<void>((resolve, reject) => {
      const server = createServer((req, res) => {
        try {
          const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
          const params = url.searchParams;

          if (params.has('code') || params.has('error')) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            if (params.has('error')) {
              const desc = params.get('error_description');
              res.end(
                `<html><body><h1>OAuth エラー</h1><p>${params.get('error')}${desc ? `: ${desc}` : ''}</p><p>このウィンドウは閉じてください。</p></body></html>`,
              );
              this._callbackReject?.(
                new Error(`OAuth error: ${params.get('error')}${desc ? ` - ${desc}` : ''}`),
              );
            } else {
              res.end(
                '<html><body><h1>認証成功</h1><p>このウィンドウは閉じてください。</p></body></html>',
              );
              this._callbackResolve?.(params);
            }
            setTimeout(() => this.stop(), 200);
          } else {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end('<html><body><p>認証待機中...</p></body></html>');
          }
        } catch (err) {
          res.writeHead(500).end('error');
          this._callbackReject?.(err instanceof Error ? err : new Error(String(err)));
        }
      });

      server.once('error', reject);
      server.listen(this._redirectPort || 0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        this._redirectPort = addr.port;
        this._server = server;
        console.error(
          `[${this._serverName}] コールバック待機: http://127.0.0.1:${addr.port}/callback`,
        );
        resolve();
      });
    });

    return this.redirectUrl;
  }

  async waitForCallback(timeoutMs = 300_000): Promise<URLSearchParams> {
    if (!this._callbackPromise) {
      throw new Error(`[${this._serverName}] start() を先に呼んでください`);
    }
    const timeout = new Promise<never>((_, reject) => {
      setTimeout(
        () => reject(new Error(`[${this._serverName}] OAuth コールバック待機タイムアウト`)),
        timeoutMs,
      );
    });
    return Promise.race([this._callbackPromise, timeout]);
  }

  stop(): void {
    if (this._server) {
      this._server.close();
      this._server = undefined;
    }
  }

  private _load(): void {
    try {
      if (!existsSync(this._persistPath)) return;
      const raw = JSON.parse(readFileSync(this._persistPath, 'utf8')) as PersistedOAuthState;
      this._clientInfo = raw.clientInfo;
      this._tokens = raw.tokens;
      this._discoveryState = raw.discoveryState;
      if (this._tokens?.access_token) {
        console.error(`[${this._serverName}] 保存済み OAuth トークンを読み込みました`);
      }
    } catch {
      // 破損ファイルは無視
    }
  }

  private _save(): void {
    try {
      mkdirSync(dirname(this._persistPath), { recursive: true });
      const state: PersistedOAuthState = {
        clientInfo: this._clientInfo,
        tokens: this._tokens,
        discoveryState: this._discoveryState,
      };
      writeFileSync(this._persistPath, JSON.stringify(state, null, 2), 'utf8');
    } catch (err) {
      console.error(
        `[${this._serverName}] トークン保存失敗: ${err instanceof Error ? err.message : err}`,
      );
    }
  }
}
