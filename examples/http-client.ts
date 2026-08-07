import { McpProxyHttpClient } from '../src/index.js';

const client = new McpProxyHttpClient({
  baseUrl: process.env.MCP_PROXY_URL ?? 'http://127.0.0.1:8787',
});

const health = await client.health();
console.log('health', health);

const result = await client.callTool('demo', 'add', { a: 9, b: 10 });
console.log(JSON.stringify(result, null, 2));
