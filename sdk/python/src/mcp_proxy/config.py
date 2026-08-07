from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from mcp_proxy.types import ProxyConfig, ServerConfig

DEFAULT_CONFIG_CANDIDATES = (
    "mcp.config.json",
    "mcp-proxy.config.json",
    ".mcp-proxy.json",
)


def load_config(config_path: str | Path | None = None) -> tuple[ProxyConfig, Path]:
    """設定ファイルを読み込む。戻り値は (config, 実際に読んだパス)。"""
    if config_path is not None:
        path = Path(config_path).resolve()
        return _load_path(path), path

    last_error: Exception | None = None
    for name in DEFAULT_CONFIG_CANDIDATES:
        path = Path.cwd() / name
        try:
            return _load_path(path), path.resolve()
        except Exception as exc:  # noqa: BLE001 — 候補を順に試す
            last_error = exc

    raise FileNotFoundError(
        "設定ファイルが見つかりません。"
        f" 次のいずれかを作成してください: {', '.join(DEFAULT_CONFIG_CANDIDATES)}"
        + (f"\n最後のエラー: {last_error}" if last_error else "")
    )


def _load_path(path: Path) -> ProxyConfig:
    raw = json.loads(path.read_text(encoding="utf-8"))
    return normalize_config(raw)


def normalize_config(raw: Any) -> ProxyConfig:
    if not isinstance(raw, dict):
        raise ValueError("設定はオブジェクトである必要があります")

    servers_raw = raw.get("servers") or raw.get("mcpServers")
    if not isinstance(servers_raw, dict) or not servers_raw:
        raise ValueError("設定に servers（または mcpServers）が必要です")

    servers: dict[str, ServerConfig] = {}
    for name, value in servers_raw.items():
        servers[str(name)] = _normalize_server(str(name), value)
    return {"servers": servers}


def _normalize_server(name: str, value: Any) -> ServerConfig:
    if not isinstance(value, dict):
        raise ValueError(f'サーバー "{name}" の設定が不正です')

    if isinstance(value.get("url"), str):
        cfg: ServerConfig = {"url": value["url"], "transport": "http"}
        headers = value.get("headers")
        if isinstance(headers, dict):
            cfg["headers"] = {str(k): str(v) for k, v in headers.items()}
        return cfg

    if not isinstance(value.get("command"), str):
        raise ValueError(f'サーバー "{name}" には command または url が必要です')

    cfg = {
        "command": value["command"],
        "transport": "stdio",
    }
    if isinstance(value.get("args"), list):
        cfg["args"] = [str(a) for a in value["args"]]
    if isinstance(value.get("env"), dict):
        cfg["env"] = {str(k): str(v) for k, v in value["env"].items()}
    if isinstance(value.get("cwd"), str):
        cfg["cwd"] = value["cwd"]
    return cfg  # type: ignore[return-value]
