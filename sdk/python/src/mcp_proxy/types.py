from __future__ import annotations

from typing import NotRequired, TypedDict, TypeGuard


class StdioServerConfig(TypedDict):
    command: str
    args: NotRequired[list[str]]
    env: NotRequired[dict[str, str]]
    cwd: NotRequired[str]
    transport: NotRequired[str]


class HttpServerConfig(TypedDict):
    url: str
    headers: NotRequired[dict[str, str]]
    transport: NotRequired[str]


ServerConfig = StdioServerConfig | HttpServerConfig


class ProxyConfig(TypedDict):
    servers: dict[str, ServerConfig]


def is_http_server_config(config: ServerConfig) -> TypeGuard[HttpServerConfig]:
    return "url" in config


def is_stdio_server_config(config: ServerConfig) -> TypeGuard[StdioServerConfig]:
    return "command" in config
