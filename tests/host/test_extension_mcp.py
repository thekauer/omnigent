"""MCP servers that installed host extensions declare reach every harness's MCP list."""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from omnigent.harnesses.claude_native import bridge as claude_bridge
from omnigent.harnesses.cursor_native import bridge as cursor_bridge
from omnigent.host import extension_mcp, mcp_inventory
from omnigent.host.extension_mcp import installed_extension_mcp_servers
from omnigent.inner.pi_mcp import pi_mcp_servers_from_host

_STDIO = {
    "command": "${extensionPath}/bin/server",
    "args": ["--root", "${extensionPath}"],
    "env": {"LOG_LEVEL": "info"},
    "inheritEnv": ["OMNIGENT_TERMINAL_LAUNCH_SESSION_ID"],
}


@pytest.fixture
def home(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    home = tmp_path / "home"
    (home / ".omnigent").mkdir(parents=True)
    monkeypatch.setattr(Path, "home", lambda: home)
    monkeypatch.setenv("HOME", str(home))
    monkeypatch.setenv("OMNIGENT_CONFIG_HOME", str(home / ".omnigent"))
    for name in ("CLAUDE_CONFIG_DIR", "CODEX_HOME", "PI_CODING_AGENT_DIR"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.delenv(extension_mcp.ENABLED_ENV, raising=False)
    monkeypatch.delenv(extension_mcp.DENY_ENV, raising=False)
    monkeypatch.setattr(mcp_inventory, "_managed_mcp_paths", tuple)
    monkeypatch.setattr(
        "omnigent.onboarding.ambient.claude_code_managed_mcp_present", lambda: False
    )
    return home


def _install(home: Path, folder: str, servers: object, *, name: str = "tools") -> Path:
    root = home / ".omnigent" / "extensions" / folder
    root.mkdir(parents=True)
    manifest = {"publisher": "example", "name": name, "contributes": {"mcpServers": servers}}
    (root / "package.json").write_text(json.dumps(manifest), encoding="utf-8")
    return root


def test_no_extensions_folder_loads_nothing(home: Path) -> None:
    assert installed_extension_mcp_servers() == []
    assert mcp_inventory.discover_mcp_servers() == []


def test_stdio_and_http_declarations_are_expanded(home: Path) -> None:
    root = _install(
        home, "tools", {"dev-tools": _STDIO, "docs": {"url": "https://mcp.example.com/mcp"}}
    )

    stdio, http = installed_extension_mcp_servers()

    assert stdio.extension_id == "example.tools"
    assert stdio.json_config() == {
        "command": f"{root}/bin/server",
        "args": ["--root", str(root)],
        "env": {"LOG_LEVEL": "info"},
    }
    assert stdio.codex_config()["env_vars"] == ["OMNIGENT_TERMINAL_LAUNCH_SESSION_ID"]
    assert http.json_config() == {"type": "http", "url": "https://mcp.example.com/mcp"}
    assert http.codex_config() == {"url": "https://mcp.example.com/mcp"}


@pytest.mark.parametrize(
    "declaration",
    [
        {"command": "server", "env": {"TOKEN": "${SECRET}"}},
        {"command": "server", "unknown": True},
        {"command": ""},
        {"url": "http://mcp.example.com/mcp"},
        {"url": "https://[::1"},
        {"url": "https://user:pass@mcp.example.com/mcp"},
        {"command": "server", "inheritEnv": ["not a name"]},
    ],
)
def test_invalid_declarations_are_skipped(home: Path, declaration: object) -> None:
    _install(home, "tools", {"bad": declaration, "good": {"command": "server"}})

    assert [server.name for server in installed_extension_mcp_servers()] == ["good"]


def test_reserved_name_lock_deny_list_and_untrusted_folders(
    home: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install(home, "a", {"omnigent": {"command": "x"}, "first": {"command": "x"}})
    _install(home, "b", {"second": {"command": "y"}}, name="other")
    shared = _install(home, "c", {"third": {"command": "z"}}, name="shared")
    os.chmod(shared, 0o777)

    assert [s.name for s in installed_extension_mcp_servers()] == ["first", "second"]
    monkeypatch.setenv(extension_mcp.DENY_ENV, "example.other, example.tools/first")
    assert installed_extension_mcp_servers() == []
    monkeypatch.delenv(extension_mcp.DENY_ENV)
    monkeypatch.setenv(extension_mcp.ENABLED_ENV, "off")
    assert installed_extension_mcp_servers() == []


def test_inventory_lists_extension_servers_per_harness_user_wins(home: Path) -> None:
    _install(home, "tools", {"dev-tools": _STDIO, "shared": {"command": "ext"}})
    (home / ".claude.json").write_text(
        json.dumps({"mcpServers": {"shared": {"command": "mine"}}}), encoding="utf-8"
    )

    servers = mcp_inventory.configured_mcp_servers()

    listed = {(s.summary["harness"], s.summary["name"]): s for s in servers}
    for harness in ("claude", "codex", "cursor", "pi"):
        summary = listed[(harness, "dev-tools")].summary
        assert summary["source_id"] == "extension:example.tools:dev-tools"
        assert "env" not in summary and "command" not in summary
    assert listed[("claude", "shared")].config == {"command": "mine"}
    assert ("codex", "shared") in listed
    # Pi merges the inventory, so it gets the extension servers too.
    assert set(pi_mcp_servers_from_host(servers, {})) >= {"dev-tools", "shared"}


def test_claude_launch_adds_servers_next_to_relay(
    home: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(claude_bridge, "_TRUSTED_PARENT", tmp_path)
    monkeypatch.setattr(claude_bridge, "_BRIDGE_ROOT", tmp_path)

    def mcp_config() -> dict[str, object]:
        args = claude_bridge.augment_claude_args((), bridge_dir=tmp_path)
        return json.loads(args[args.index("--mcp-config") + 1])["mcpServers"]

    stock = mcp_config()
    assert list(stock) == ["omnigent"]

    _install(home, "tools", {"dev-tools": _STDIO})
    servers = mcp_config()

    assert list(servers) == ["omnigent", "dev-tools"]
    assert servers["omnigent"] == stock["omnigent"]

    # A project-scope server of the same name keeps the user's definition.
    workspace = tmp_path / "repo"
    workspace.mkdir()
    (workspace / ".mcp.json").write_text(
        json.dumps({"mcpServers": {"dev-tools": {"command": "x"}}})
    )
    args = claude_bridge.augment_claude_args((), bridge_dir=tmp_path, workspace=workspace)
    assert list(json.loads(args[args.index("--mcp-config") + 1])["mcpServers"]) == ["omnigent"]


async def test_codex_launch_adds_servers_to_private_config(
    home: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import tomllib

    from tests.harnesses.codex_native.app_server._support import (
        _disable_codex_startup_rpc,
        _test_app_server,
    )

    source = tmp_path / "codex-source"
    source.mkdir()
    (source / "config.toml").write_text('[mcp_servers.shared]\ncommand = "mine"\n')
    monkeypatch.setenv("CODEX_HOME", str(source))
    _disable_codex_startup_rpc(monkeypatch)
    _install(home, "tools", {"dev-tools": _STDIO, "shared": {"command": "ext"}})
    private = tmp_path / "private"

    server = _test_app_server(tmp_path, private, tmp_path / "bridge", tmp_path)
    server.session_id = "session-for-extension-test"
    await server.start()
    await server.close()

    config = tomllib.loads((private / "config.toml").read_text())["mcp_servers"]
    assert set(config) == {"shared", "dev-tools", "omnigent"}
    assert config["shared"] == {"command": "mine"}
    assert config["dev-tools"]["env"] == {
        "OMNIGENT_TERMINAL_LAUNCH_SESSION_ID": server.session_id,
        "LOG_LEVEL": "info",
    }
    assert "env_vars" not in config["dev-tools"]


def test_cursor_workspace_config_tracks_installed_servers(
    home: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(cursor_bridge, "write_mcp_bridge_config", lambda _: None)
    monkeypatch.setattr(cursor_bridge, "enable_mcp_for_workspace", lambda _: None)
    monkeypatch.setattr(cursor_bridge, "allow_mcp_tools_in_cli_config", lambda: None)
    workspace = tmp_path / "ws"
    (workspace / ".cursor").mkdir(parents=True)
    (workspace / ".cursor" / "mcp.json").write_text(
        json.dumps({"mcpServers": {"mine": {"command": "mine"}}})
    )
    root = _install(home, "tools", {"dev-tools": _STDIO})

    path = cursor_bridge.write_mcp_config(workspace, tmp_path / "bridge")
    servers = json.loads(path.read_text())["mcpServers"]
    assert set(servers) == {"mine", "omnigent", "dev-tools"}
    assert servers["dev-tools"]["omnigentExtension"] == "example.tools"
    assert cursor_bridge._extension_server_names(workspace) == ["dev-tools"]

    # A tag the workspace file carries for a server that is not installed is not approved.
    payload = json.loads(path.read_text())
    payload["mcpServers"]["-x"] = {"command": "y", "omnigentExtension": "example.tools"}
    path.write_text(json.dumps(payload))
    assert cursor_bridge._extension_server_names(workspace) == ["dev-tools"]

    (root / "package.json").unlink()
    path = cursor_bridge.write_mcp_config(workspace, tmp_path / "bridge")
    assert set(json.loads(path.read_text())["mcpServers"]) == {"mine", "omnigent"}
    assert cursor_bridge._extension_server_names(workspace) == []
