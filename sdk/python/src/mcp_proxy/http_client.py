from __future__ import annotations

from typing import Any

import httpx


class McpProxyHttpClient:
    """`mcp-proxy serve` の REST API 向けクライアント。"""

    def __init__(
        self,
        base_url: str,
        *,
        headers: dict[str, str] | None = None,
        timeout: float = 60.0,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._client = httpx.AsyncClient(
            base_url=self._base_url,
            headers={"Content-Type": "application/json", **(headers or {})},
            timeout=timeout,
        )

    async def aclose(self) -> None:
        await self._client.aclose()

    async def __aenter__(self) -> McpProxyHttpClient:
        return self

    async def __aexit__(self, *exc: object) -> None:
        await self.aclose()

    async def _request(self, method: str, path: str, json: Any | None = None) -> Any:
        res = await self._client.request(method, path, json=json)
        try:
            data = res.json()
        except Exception:  # noqa: BLE001
            data = {"raw": res.text}
        if res.is_error:
            err = data.get("error") if isinstance(data, dict) else res.text
            raise httpx.HTTPStatusError(
                f"HTTP {res.status_code}: {err}",
                request=res.request,
                response=res,
            )
        return data

    async def health(self) -> dict[str, Any]:
        return await self._request("GET", "/health")

    async def list_servers(self) -> dict[str, Any]:
        return await self._request("GET", "/servers")

    async def list_tools(self, server_id: str) -> dict[str, Any]:
        return await self._request("GET", f"/servers/{server_id}/tools")

    async def call_tool(
        self,
        server_id: str,
        name: str,
        arguments: dict[str, Any] | None = None,
    ) -> Any:
        return await self._request(
            "POST",
            f"/servers/{server_id}/tools/{name}",
            json=arguments or {},
        )

    async def list_resources(self, server_id: str) -> dict[str, Any]:
        return await self._request("GET", f"/servers/{server_id}/resources")

    async def read_resource(self, server_id: str, uri: str) -> Any:
        return await self._request(
            "POST",
            f"/servers/{server_id}/resources/read",
            json={"uri": uri},
        )

    async def list_prompts(self, server_id: str) -> dict[str, Any]:
        return await self._request("GET", f"/servers/{server_id}/prompts")

    async def get_prompt(
        self,
        server_id: str,
        name: str,
        arguments: dict[str, str] | None = None,
    ) -> Any:
        return await self._request(
            "POST",
            f"/servers/{server_id}/prompts/{name}",
            json={"arguments": arguments or {}},
        )
