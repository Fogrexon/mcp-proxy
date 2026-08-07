import { loadConfig, McpProxy } from '../src/index.js';

const { config } = await loadConfig();
const proxy = new McpProxy(config);

try {
  const result = await proxy.callTool('demo', 'add', { a: 100, b: 23 });
  console.log(JSON.stringify(result, null, 2));
} finally {
  await proxy.closeAll();
}
