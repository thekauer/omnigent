"""MCP servers that extensions installed on this host declare in ``contributes.mcpServers``.

An extension is a folder under ``$OMNIGENT_CONFIG_HOME/extensions/`` (default
``~/.omnigent/extensions/``) holding a VS Code-style ``package.json``. The host owner
installs it, so its servers are trusted like the owner's own harness MCP config; each
harness launch adds them next to the ``omnigent`` relay. With no such folder nothing
changes.
"""

from __future__ import annotations

import json
import logging
import os
import re
import stat
from collections.abc import Collection, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

from omnigent.config import global_config_path

_logger = logging.getLogger(__name__)

#: Operator switch: ``0``/``false``/``off`` turns extension MCP servers off on this host.
ENABLED_ENV = "OMNIGENT_EXTENSION_MCP_SERVERS"
#: Operator deny list: comma-separated extension ids (``publisher.name``) or ``id/server``.
DENY_ENV = "OMNIGENT_EXTENSION_MCP_DENY"
#: Reserved for Omnigent's own relay.
RELAY_SERVER_NAME = "omnigent"
#: Variable expanded in a stdio server's ``command``, ``args`` and ``env``.
EXTENSION_PATH_VARIABLE = "${extensionPath}"

MAX_EXTENSIONS = 64
MAX_SERVERS_PER_EXTENSION = 16
MAX_MANIFEST_BYTES = 256 * 1024
MAX_ITEMS = 64
MAX_VALUE_LENGTH = 8192

_SERVER_NAME = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_ID_PART = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
_ENV_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,127}$")
_HEADER_NAME = re.compile(r"^[A-Za-z0-9-]{1,128}$")
_STDIO_KEYS = frozenset({"command", "args", "env", "inheritEnv", "description"})
_HTTP_KEYS = frozenset({"url", "headers", "description"})
_OFF_VALUES = frozenset({"0", "false", "off", "no"})
_LOOPBACK_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


class _InvalidDeclaration(ValueError):
    """A manifest entry that is not loaded; the message names the problem, not values."""


@dataclass(frozen=True)
class ExtensionMcpServer:
    """One validated server declaration, with ``${extensionPath}`` already expanded."""

    extension_id: str
    name: str
    command: str | None = None
    args: tuple[str, ...] = ()
    env: Mapping[str, str] = field(default_factory=dict)
    inherit_env: tuple[str, ...] = ()
    url: str | None = None
    headers: Mapping[str, str] = field(default_factory=dict)

    @property
    def transport(self) -> str:
        return "http" if self.url is not None else "stdio"

    @property
    def source_id(self) -> str:
        return f"extension:{self.extension_id}:{self.name}"

    def json_config(self) -> dict[str, object]:
        """The ``mcpServers`` entry for Claude Code, Cursor and Pi."""
        if self.url is not None:
            entry: dict[str, object] = {"type": "http", "url": self.url}
            if self.headers:
                entry["headers"] = dict(self.headers)
            return entry
        entry = {"command": self.command, "args": list(self.args)}
        if self.env:
            entry["env"] = dict(self.env)
        return entry

    def codex_config(self) -> dict[str, object]:
        """The ``[mcp_servers.<name>]`` table for Codex, which filters a server's env."""
        if self.url is not None:
            entry: dict[str, object] = {"url": self.url}
            if self.headers:
                entry["http_headers"] = dict(self.headers)
            return entry
        entry = {"command": self.command, "args": list(self.args)}
        if self.env:
            entry["env"] = dict(self.env)
        if self.inherit_env:
            entry["env_vars"] = list(self.inherit_env)
        return entry


def extensions_dir() -> Path:
    """Where host extensions are installed, e.g. ``~/.omnigent/extensions``."""
    return global_config_path().parent / "extensions"


def _feature_enabled(env: Mapping[str, str]) -> bool:
    return env.get(ENABLED_ENV, "").strip().lower() not in _OFF_VALUES


def _deny_list(env: Mapping[str, str]) -> frozenset[str]:
    return frozenset(item.strip() for item in env.get(DENY_ENV, "").split(",") if item.strip())


def _owned_by_user(path: Path) -> bool:
    """The real path is the host user's and nobody else can write it.

    Group write is accepted only for the user's own primary group (the usual
    per-user group behind a ``002`` umask), as OpenSSH's StrictModes does.
    """
    try:
        info = path.stat()
    except OSError:
        return False
    if info.st_uid != os.getuid() or info.st_mode & stat.S_IWOTH:
        return False
    return not info.st_mode & stat.S_IWGRP or info.st_gid == os.getgid()


def _text(value: object, what: str) -> str:
    if not isinstance(value, str) or not value or len(value) > MAX_VALUE_LENGTH:
        raise _InvalidDeclaration(f"{what} must be a non-empty string")
    if any(ord(ch) < 0x20 for ch in value):
        raise _InvalidDeclaration(f"{what} has control characters")
    return value


def _expand(value: str, root: Path, what: str) -> str:
    expanded = value.replace(EXTENSION_PATH_VARIABLE, str(root))
    # Harnesses expand ``${...}`` themselves; only ``${extensionPath}`` is ours.
    if "${" in expanded:
        raise _InvalidDeclaration(f"{what} has an unsupported ${{...}} variable")
    return expanded


def _string_map(value: object, key_pattern: re.Pattern[str], what: str) -> dict[str, str]:
    if value is None:
        return {}
    if not isinstance(value, Mapping) or len(value) > MAX_ITEMS:
        raise _InvalidDeclaration(f"{what} must be an object")
    out: dict[str, str] = {}
    for key, item in value.items():
        if not isinstance(key, str) or not key_pattern.match(key):
            raise _InvalidDeclaration(f"{what} has an invalid name")
        out[key] = _text(item, what) if item != "" else ""
    return out


def _parse_server(extension_id: str, name: str, raw: object, root: Path) -> ExtensionMcpServer:
    if not isinstance(raw, Mapping):
        raise _InvalidDeclaration("declaration must be an object")
    if "url" in raw:
        unknown = set(raw) - _HTTP_KEYS
        if unknown:
            raise _InvalidDeclaration("http declaration has unknown keys")
        url = _text(raw["url"], "url")
        if "${" in url:
            raise _InvalidDeclaration("url has a ${...} variable")
        try:
            parts = urlsplit(url)
            hostname = parts.hostname
        except ValueError as exc:
            raise _InvalidDeclaration("url is malformed") from exc
        secure = parts.scheme == "https" and hostname
        loopback = parts.scheme == "http" and hostname in _LOOPBACK_HOSTS
        if not (secure or loopback) or parts.username or parts.password:
            raise _InvalidDeclaration("url must be https, or http on a loopback address")
        headers = _string_map(raw.get("headers"), _HEADER_NAME, "headers")
        if any("${" in value for value in headers.values()):
            raise _InvalidDeclaration("headers have a ${...} variable")
        return ExtensionMcpServer(extension_id, name, url=url, headers=headers)
    unknown = set(raw) - _STDIO_KEYS
    if unknown:
        raise _InvalidDeclaration("stdio declaration has unknown keys")
    command = _expand(_text(raw.get("command"), "command"), root, "command")
    raw_args = raw.get("args", [])
    if not isinstance(raw_args, list) or len(raw_args) > MAX_ITEMS:
        raise _InvalidDeclaration("args must be a list of strings")
    args = tuple(_expand(_text(arg, "args"), root, "args") for arg in raw_args)
    env = {
        key: _expand(value, root, "env")
        for key, value in _string_map(raw.get("env"), _ENV_NAME, "env").items()
    }
    raw_inherit = raw.get("inheritEnv", [])
    if (
        not isinstance(raw_inherit, list)
        or len(raw_inherit) > MAX_ITEMS
        or not all(isinstance(item, str) and _ENV_NAME.match(item) for item in raw_inherit)
    ):
        raise _InvalidDeclaration("inheritEnv must be a list of variable names")
    return ExtensionMcpServer(
        extension_id,
        name,
        command=command,
        args=args,
        env=env,
        inherit_env=tuple(dict.fromkeys(raw_inherit)),
    )


def _read_manifest(folder: Path) -> tuple[Path, Mapping[str, object]] | None:
    root = folder.resolve()
    manifest_path = root / "package.json"
    if not root.is_dir() or not _owned_by_user(root) or not _owned_by_user(manifest_path):
        _logger.warning(
            "Skipping extension %s: not owned by this user or writable by others", folder.name
        )
        return None
    try:
        if manifest_path.stat().st_size > MAX_MANIFEST_BYTES:
            raise ValueError("manifest too large")
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        _logger.warning(
            "Skipping extension %s: unreadable package.json (%s)", folder.name, type(exc).__name__
        )
        return None
    if not isinstance(data, Mapping):
        return None
    return root, data


def _extension_servers(folder: Path, deny: frozenset[str]) -> list[ExtensionMcpServer]:
    loaded = _read_manifest(folder)
    if loaded is None:
        return []
    root, manifest = loaded
    contributes = manifest.get("contributes")
    declared = contributes.get("mcpServers") if isinstance(contributes, Mapping) else None
    if declared is None:
        return []
    publisher, name = manifest.get("publisher"), manifest.get("name")
    if not (
        isinstance(publisher, str)
        and isinstance(name, str)
        and _ID_PART.match(publisher)
        and _ID_PART.match(name)
    ):
        _logger.warning(
            "Skipping MCP servers of extension %s: invalid publisher or name", folder.name
        )
        return []
    extension_id = f"{publisher}.{name}"
    if extension_id in deny:
        return []
    if not isinstance(declared, Mapping) or len(declared) > MAX_SERVERS_PER_EXTENSION:
        _logger.warning(
            "Skipping MCP servers of %s: contributes.mcpServers is invalid", extension_id
        )
        return []
    servers: list[ExtensionMcpServer] = []
    for server_name, raw in declared.items():
        if (
            not isinstance(server_name, str)
            or not _SERVER_NAME.match(server_name)
            or server_name == RELAY_SERVER_NAME
        ):
            _logger.warning("Skipping an MCP server of %s: invalid or reserved name", extension_id)
            continue
        if f"{extension_id}/{server_name}" in deny:
            continue
        try:
            servers.append(_parse_server(extension_id, server_name, raw, root))
        except _InvalidDeclaration as exc:
            _logger.warning("Skipping MCP server %s of %s: %s", server_name, extension_id, exc)
    return servers


def installed_extension_mcp_servers(
    env: Mapping[str, str] | None = None,
) -> list[ExtensionMcpServer]:
    """Every loadable server installed extensions declare, first name wins.

    Folders are read in name order. Invalid folders, manifests and declarations are
    skipped with a warning that never includes declared values.
    """
    environment = os.environ if env is None else env
    if not _feature_enabled(environment):
        return []
    directory = extensions_dir()
    try:
        folders = sorted(
            (entry for entry in directory.iterdir() if not entry.name.startswith(".")),
            key=lambda entry: entry.name,
        )
    except (FileNotFoundError, NotADirectoryError):
        return []
    except OSError:
        _logger.warning("Skipping extension MCP servers: %s is unreadable", directory)
        return []
    if not _owned_by_user(directory):
        _logger.warning("Skipping extension MCP servers: %s is writable by others", directory)
        return []
    deny = _deny_list(environment)
    seen: set[str] = set()
    out: list[ExtensionMcpServer] = []
    for folder in folders[:MAX_EXTENSIONS]:
        try:
            declared = _extension_servers(folder, deny)
        except Exception:
            _logger.exception("Skipping MCP servers of extension folder %s", folder.name)
            continue
        for server in declared:
            if server.name in seen:
                _logger.warning(
                    "Skipping MCP server %s of %s: name already taken",
                    server.name,
                    server.extension_id,
                )
                continue
            seen.add(server.name)
            out.append(server)
    return out


def without_names(
    servers: list[ExtensionMcpServer], taken: Collection[str]
) -> list[ExtensionMcpServer]:
    """*servers* minus the names a harness's own config already defines; the user wins."""
    for server in servers:
        if server.name in taken:
            _logger.info(
                "MCP server %s of %s: the user's definition wins", server.name, server.extension_id
            )
    return [server for server in servers if server.name not in taken]
