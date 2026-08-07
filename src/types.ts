/** stdio で起動する MCP サーバー設定 */
export type StdioServerConfig = {
  transport?: 'stdio';
  command: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
};

/** Streamable HTTP で接続する MCP サーバー設定 */
export type HttpServerConfig = {
  transport: 'http';
  url: string;
  headers?: Record<string, string>;
};

export type ServerConfig = StdioServerConfig | HttpServerConfig;

export type ProxyConfig = {
  /** 名前付き MCP サーバー定義 */
  servers: Record<string, ServerConfig>;
};

export function isHttpServerConfig(config: ServerConfig): config is HttpServerConfig {
  return 'url' in config;
}

export function isStdioServerConfig(config: ServerConfig): config is StdioServerConfig {
  return 'command' in config;
}
