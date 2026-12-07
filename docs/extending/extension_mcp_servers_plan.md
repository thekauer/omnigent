# Extension MCP servers plan: `contributes.mcpServers`, host only

Status: approved for build (user, 2026-12-07). Generic platform feature: any Omnigent
extension installed on a session's host can declare MCP servers in its manifest, and the
host adds each one to every session's MCP list, next to the `omnigent` relay. The first
consumer is the personal `dev` extension's agent tools (server name `omnigent-dev`).

## Status

| # | State | Notes |
|---|---|---|
| Plan | Done | Host-only model (user decision 2026-12-07: no server change) |
| M1 | Done (2026-12-07) | Host discovery, Claude, Codex, Cursor, Pi, host MCP inventory; branch `ext-mcp-servers` from `origin/main`, cherry-picked here. Local end to end passed: Claude `/mcp` lists `e2e-probe` next to `omnigent` under "Built-in MCPs (always available)" and a tool call returned the marker with the session id; Codex config and tool call; the host inventory lists the server for Claude, Codex, Cursor and Pi; with no extension the `--mcp-config` holds only `omnigent` |
| M2 | Not started | The other native harnesses (Antigravity, Kiro, Devin, Qwen, OpenCode, Hermes, Goose, Kimi) and the SDK harnesses |
| M3 | Not started | Upstream PR, release; the first consumer goes live with the release |

## Why host only (and the earlier confusion)

The first sketch (option (c) in the personal artifacts plan) routed definitions through
the server: the web client would register them per user, and the runner would merge them
into the relay. That came from where extensions run today: a dev-path extension's Node
entry runs as a child of the Vite dev server, on the machine that serves the web UI, not
on the hosts where sessions run. Nothing about an MCP server needs the server, though.
Harnesses already launch the user's own stdio servers (`~/.claude.json`,
`~/.codex/config.toml`, `~/.cursor/mcp.json`) on the host, outside the server's
multi-tenant guard. Installing the extension on the host makes its server host local in
the same way, so the server keeps no storage and gains no routes.

## Findings

| Area | Where | What it does today |
|---|---|---|
| Claude relay | `omnigent/harnesses/claude_native/bridge.py`: `build_mcp_config`, `augment_claude_args` (~3229) | Passes `{"mcpServers": {"omnigent": ...}}` as one inline `--mcp-config`. Skipped when an enterprise `managed-mcp.json` exists (Claude refuses `--mcp-config` then). `--mcp-config` servers win over user config of the same name |
| Codex relay | `codex_native/app_server.py`: `read_codex_mcp_servers` (`launch_args.py`) then `_inject_mcp_server_config` | Writes the user's servers plus `[mcp_servers.omnigent]` into the private per-session `CODEX_HOME/config.toml` (0600). Minimal config mode drops ambient servers |
| Cursor relay | `cursor_native/bridge.py`: `write_mcp_config` | Merges `omnigent` into the workspace `.cursor/mcp.json`, keeping user entries |
| Pi | `inner/pi_mcp.py`: `sync_managed_pi_mcp_config` | Merges the host MCP inventory's Claude, Codex and Cursor servers into the managed Pi config; first name wins |
| Host inventory | `host/mcp_inventory.py`: `configured_mcp_servers` | What the UI's per-harness MCP list shows (`host.mcp_servers` frame); summaries are names and transport only, never env or args. Also feeds the host tool probe (`host/mcp_tools.py`) |
| Toggle | `mcp_disabled_servers.py`, host `_handle_set_mcp_server_enabled` | Existing stock enable switch per `(harness, server)`, stored on the host in `~/.omnigent/mcp-disabled-servers.json`, applied at Claude (`deniedMcpServers`) and Codex launch |
| Frame decoder | `host/frames.py` `_decode_mcp_servers_result` | Keeps `name`, `harness`, `transport`, `scope` and allow-listed optional fields; a new source needs no server change |
| Session routes | `server/routes/session_mcp_servers.py` | Refuse stdio on a multi-tenant server. Not used by this design |
| Host config | `~/.omnigent/config.yaml` | a managed-config agent on some hosts rewrites its `harness.*` (and provider) keys about every 2 minutes, so this design reads nothing from that file |

VS Code: `contributes.mcpServerDefinitionProviders` declares a provider id, and
`vscode.lm.registerMcpServerDefinitionProvider` supplies stdio or HTTP definitions at
runtime; VS Code reviews the definitions with the user, and `chat.mcp.autostart` and
discovery settings control starting
([code.visualstudio.com/api/extension-guides/ai/mcp](https://code.visualstudio.com/api/extension-guides/ai/mcp),
[code.visualstudio.com/docs/agents/reference/mcp-configuration](https://code.visualstudio.com/docs/agents/reference/mcp-configuration)).
Zed (`[context_servers]` in `extension.toml`) and Claude Code plugins (`mcpServers` in
`plugin.json`) use a static declaration, which is what a host without an extension
runtime can read.

## The model

```
 host machine (user-connected or the user's own sandbox)
 ------------------------------------------------------------------------
 ~/.omnigent/extensions/<dir>/package.json      installed by the host owner
     contributes.mcpServers.omnigent-dev = {command, args, env, inheritEnv}
                 |
                 v
 omnigent.host.extension_mcp   (read at each launch; trust and deny checks)
       |              |               |                 |
       v              v               v                 v
 Claude launch   Codex launch    Cursor launch     host MCP inventory
 --mcp-config    CODEX_HOME/     .cursor/mcp.json  (UI MCP list, tool probe)
 {omnigent,      config.toml     {omnigent,              |
  omnigent-dev}  [mcp_servers.*]  omnigent-dev}          v
                                                   Pi managed config merge
       \______________ each harness spawns the server per session ____/
                                  |
                      stdio child of the harness, on this host
```

- **Install.** An extension is a folder (or a symlink to one) under
  `$OMNIGENT_CONFIG_HOME/extensions/` (default `~/.omnigent/extensions/`). The same
  package can carry a `browser` entry for the web UI; the host reads only
  `contributes.mcpServers`.
- **Manifest.**
  ```json
  "contributes": {
    "mcpServers": {
      "omnigent-dev": {
        "command": "sh",
        "args": ["${extensionPath}/agent/launch.sh"],
        "env": {"LOG_LEVEL": "info"},
        "inheritEnv": ["OMNIGENT_TERMINAL_LAUNCH_SESSION_ID"]
      },
      "docs": {"url": "https://mcp.example.com/mcp"}
    }
  }
  ```
  Stdio: `command`, `args`, `env` (literal, non-secret strings), `inheritEnv` (names of
  environment variables the server needs from the harness environment). HTTP: `url`
  (`https` or loopback `http`) and literal `headers`. `${extensionPath}` expands in
  `command`, `args` and `env`. Server names match `[A-Za-z0-9_-]{1,64}`; `omnigent` is
  reserved. Claude, Cursor and Pi servers inherit the harness environment anyway; Codex
  filters it, so `inheritEnv` becomes `env_vars`, and the terminal session id, which the
  Codex app-server does not carry, is written into the server's `env`.
- **Launch.** Claude: the entries join the relay in the same inline `--mcp-config`.
  Codex: they join the private `config.toml`, with `inheritEnv` as `env_vars` (Codex
  filters a server's environment). Cursor: they join the workspace `.cursor/mcp.json`,
  tagged so a later launch removes the ones no longer installed. Pi: they come through
  the inventory merge. A server the user already defines for that harness keeps the
  user's definition.
- **What the user sees.** In Claude's `/mcp`: `omnigent` and `omnigent-dev` side by side
  among the built-in MCPs, tools as `mcp__omnigent-dev__<tool>`. In Codex: an
  `omnigent-dev` server in `/mcp`. In the web UI: `omnigent-dev` in each harness's MCP
  list on that host, with the existing enable switch.

## Security

- **Trust.** Installed by the host owner means trusted, like the owner's own
  `~/.claude.json` servers: a folder and manifest are used only if they are owned by the
  host user and not group or world writable (checked on the real path). Nothing comes
  from the server or the web page, so a browser extension can't make a host run code.
- **Where stdio runs.** Only as a child of a harness on the host. No server-side runner
  reads the folder, and the server's multi-tenant stdio guard is unchanged.
- **Product lock and deny list.** `OMNIGENT_EXTENSION_MCP_SERVERS=0` turns the feature
  off for a host (a managed sandbox profile sets it); `OMNIGENT_EXTENSION_MCP_DENY` lists
  extension ids or `id/server` pairs to skip. Both fail closed: a malformed manifest or
  folder loads nothing.
- **Enable and disable.** The existing per-harness switch in the MCP list (host file
  `mcp-disabled-servers.json`) and Claude's own per-session `/mcp` toggle. No new UI.
- **Secrets and least privilege.** Manifests hold no secrets; `env` is literal and is
  passed in argv for Claude, so it must stay non-secret. A server reads secrets from the
  host itself (its own files or a CLI login) or receives named variables through
  `inheritEnv`. Inventory summaries never carry `env`, `args` or URLs.
- **Per session.** Each session's harness starts its own server process with that
  session's environment (session id, harness); nothing is shared across sessions.

## Milestones

| # | What | Verification |
|---|---|---|
| M1 | `omnigent/host/extension_mcp.py` (discovery, validation, per-harness shapes) and wiring into Claude, Codex, Cursor, the inventory (and so Pi) | Unit tests for the module and each launch path; stock parity tests (no folder: identical args and configs); local end to end: a local fork server and host, a fixture extension, Claude and Codex sessions show the server next to `omnigent` and a tool call works |
| M2 | The other native harnesses and the SDK harnesses | Per-harness unit tests; the repo e2e skills for each harness |
| M3 | Upstream PR from `ext-mcp-servers`, docs in `vscode_style_extensions.md` | Upstream CI; after the release, the user's real sessions list `omnigent-dev` |

Delivery: the user's hosts run the released Omnigent package, and the user's dev server proxies
to the production server, so nothing here reaches the user's sessions until upstream
merges and a release ships. Locally it is verified with a fork server and a fork host.
No change to the managed-config agent is needed, because the design avoids `config.yaml`.

## Risks

| Risk | Mitigation |
|---|---|
| Enterprise `managed-mcp.json` present: Claude refuses `--mcp-config` | Claude sessions skip extension servers there, with a log line; the inventory shows the managed set only, as today |
| Cursor ignores or rejects the tag key in `mcp.json` | Checked with `cursor-agent mcp list` in M1; fallback is a sidecar list in the bridge folder |
| Codex filters the environment, so a server misses its session id | `inheritEnv` becomes `env_vars` |
| A harness not yet wired (M2) silently lacks the tools | Listed in the Status table; the server's own CLI is a fallback |
| Name clash with a user server | The user's definition wins (Claude user, project and local scope; Codex user and profile config), logged once |
| The session live MCP status route does not cover native Claude | Pre-existing; `/mcp` and the host inventory show the server |

## Decisions

1. **Path from extension to session.** Options: (a) web client registers definitions on
   the server per user, runner merges; (b) the host discovers installed extensions
   itself. **Recommendation: (b)**, no server storage or routes, same trust as the
   user's own harness configs, works for sessions started from any client.
2. **Install location.** Options: (a) a list in `~/.omnigent/config.yaml`; (b) a folder
   `~/.omnigent/extensions/<dir>/` with `package.json`. **Recommendation: (b)**, a managed-config agent
   rewrites `config.yaml`, and a folder matches VS Code's `~/.vscode/extensions`.
3. **How servers appear.** Options: (a) proxied inside the relay as `mcp__omnigent__*`;
   (b) their own entries next to `omnigent` in each harness's config. **Recommendation:
   (b)**, the user sees `omnigent-dev` in `/mcp`, harnesses manage lifecycle and auth,
   and the relay stays unchanged.
4. **Secrets and environment.** Options: (a) `${env:NAME}` templates resolved at launch;
   (b) literal non-secret `env` plus `inheritEnv` names. **Recommendation: (b)**, no
   secret is ever written into a config file or argv, and it maps to every harness.
5. **Trust and lock.** Options: (a) any installed extension; (b) only allow-listed ids;
   (c) installed by the owner plus an operator deny list and off switch.
   **Recommendation: (c)**, installation already is the owner's consent, and managed
   hosts keep a lock.
