"""mcp-proxy Python SDK — LLM 以外から MCP を呼び出す。"""

from mcp_proxy.config import load_config
from mcp_proxy.http_client import McpProxyHttpClient
from mcp_proxy.proxy import McpProxy
from mcp_proxy.types import HttpServerConfig, ProxyConfig, ServerConfig, StdioServerConfig

__all__ = [
    "HttpServerConfig",
    "McpProxy",
    "McpProxyHttpClient",
    "ProxyConfig",
    "ServerConfig",
    "StdioServerConfig",
    "load_config",
]

__version__ = "1.0.0"
