from __future__ import annotations

from contextlib import AsyncExitStack
from collections.abc import Awaitable, Callable
from typing import Any, TypeVar

import httpx
from mcp import Client, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.client.streamable_http import streamable_http_client

from mcp_proxy.types import ProxyConfig, ServerConfig, is_http_server_config

T = TypeVar("T")


class McpProxy:
    """LLM ホストの代わりに MCP サーバーへ接続する Python SDK。"""

    def __init__(self, config: ProxyConfig) -> None:
        self._config = config
        self._clients: dict[str, Client] = {}
        self._stacks: dict[str, AsyncExitStack] = {}

    def list_server_ids(self) -> list[str]:
        return list(self._config["servers"].keys())

    def get_server_config(self, server_id: str) -> ServerConfig:
        try:
            return self._config["servers"][server_id]
        except KeyError as exc:
            available = ", ".join(self.list_server_ids()) or "(なし)"
            raise KeyError(f"未知のサーバー: {server_id}（利用可能: {available}）") from exc

    async def connect(self, server_id: str) -> Client:
        existing = self._clients.get(server_id)
        if existing is not None:
            return existing

        config = self.get_server_config(server_id)
        stack = AsyncExitStack()
        await stack.__aenter__()
        try:
            client = await self._enter_client(stack, config)
        except Exception:
            await stack.aclose()
            raise

        self._stacks[server_id] = stack
        self._clients[server_id] = client
        return client

    async def _enter_client(self, stack: AsyncExitStack, config: ServerConfig) -> Client:
        if is_http_server_config(config):
            headers = config.get("headers")
            if headers:
                http = await stack.enter_async_context(
                    httpx.AsyncClient(headers=headers, follow_redirects=True)
                )
                transport = streamable_http_client(config["url"], http_client=http)
                return await stack.enter_async_context(Client(transport))
            return await stack.enter_async_context(Client(config["url"]))

        params = StdioServerParameters(
            command=config["command"],
            args=list(config.get("args") or []),
            env=config.get("env"),
            cwd=config.get("cwd"),
        )
        return await stack.enter_async_context(Client(stdio_client(params)))

    async def disconnect(self, server_id: str) -> None:
        stack = self._stacks.pop(server_id, None)
        self._clients.pop(server_id, None)
        if stack is not None:
            await stack.aclose()

    async def close_all(self) -> None:
        for server_id in list(self._clients):
            await self.disconnect(server_id)

    async def once(self, server_id: str, fn: Callable[[Client], Awaitable[T]]) -> T:
        was_connected = server_id in self._clients
        client = await self.connect(server_id)
        try:
            return await fn(client)
        finally:
            if not was_connected:
                await self.disconnect(server_id)

    async def list_tools(self, server_id: str, *, keep_alive: bool = False) -> Any:
        if keep_alive:
            client = await self.connect(server_id)
            return await client.list_tools()
        return await self.once(server_id, lambda c: c.list_tools())

    async def call_tool(
        self,
        server_id: str,
        name: str,
        arguments: dict[str, Any] | None = None,
        *,
        keep_alive: bool = False,
    ) -> Any:
        args = arguments or {}

        async def run(c: Client) -> Any:
            return await c.call_tool(name, args)

        if keep_alive:
            client = await self.connect(server_id)
            return await run(client)
        return await self.once(server_id, run)

    async def list_resources(self, server_id: str, *, keep_alive: bool = False) -> Any:
        if keep_alive:
            client = await self.connect(server_id)
            return await client.list_resources()
        return await self.once(server_id, lambda c: c.list_resources())

    async def read_resource(
        self, server_id: str, uri: str, *, keep_alive: bool = False
    ) -> Any:
        async def run(c: Client) -> Any:
            return await c.read_resource(uri)

        if keep_alive:
            client = await self.connect(server_id)
            return await run(client)
        return await self.once(server_id, run)

    async def list_prompts(self, server_id: str, *, keep_alive: bool = False) -> Any:
        if keep_alive:
            client = await self.connect(server_id)
            return await client.list_prompts()
        return await self.once(server_id, lambda c: c.list_prompts())

    async def get_prompt(
        self,
        server_id: str,
        name: str,
        arguments: dict[str, str] | None = None,
        *,
        keep_alive: bool = False,
    ) -> Any:
        args = arguments or {}

        async def run(c: Client) -> Any:
            return await c.get_prompt(name, args)

        if keep_alive:
            client = await self.connect(server_id)
            return await run(client)
        return await self.once(server_id, run)

    async def __aenter__(self) -> McpProxy:
        return self

    async def __aexit__(self, *exc: object) -> None:
        await self.close_all()
