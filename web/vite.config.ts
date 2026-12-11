import { readFileSync } from "node:fs";
import { Agent as HttpAgent, validateHeaderName, validateHeaderValue } from "node:http";
import { Agent as HttpsAgent } from "node:https";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin, ProxyOptions } from "vite";
import { defineConfig } from "vitest/config";
import { databricksProfileForWorkspace } from "./vite.databricksProfile";
import { checkStartupToken, DevProxyToken } from "./vite.devProxyToken";
import { omnigentExtensionsDev } from "./vite.omnigentExtensions";
import { omnigentProductFileDev } from "./vite.omnigentProductFile";
import { shikiManualChunk } from "./vite.shiki";
import { streamdownManualChunk } from "./vite.streamdown";
import { devServerWorkerExports, workerBuildOptions } from "./vite.workerExports";

// Databricks workspace-hosted omnigent is mounted behind the api-proxy at this
// path; a local / self-hosted server mounts at the root. Mirrors the Python
// WORKSPACE_API_PATH (omnigent/cli_auth.py) so both sides agree on the shape of
// a workspace URL.
const WORKSPACE_API_PATH = "/api/2.0/omnigent";
// The workspace web-UI URL the CLI displays; mirrors WORKSPACE_UI_PATH in omnigent/util/server_url.py.
const WORKSPACE_UI_PATH = "/omnigent";
// Routes a request to one workspace on a host that fronts many; mirrors
// DATABRICKS_ORG_ID_HEADER in omnigent/cli_auth.py.
const DATABRICKS_ORG_ID_HEADER = "X-Databricks-Org-Id";

function isWorkspaceHost(hostname: string): boolean {
  return hostname.endsWith(".databricks.com") || hostname.endsWith(".azuredatabricks.net");
}

// Resolve the proxy target. Point OMNIGENT_URL at a bare workspace origin
// (https://<ws>.databricks.com) and the api-proxy mount is filled in
// automatically, so the browser's relative /v1/... paths reach the
// workspace-hosted server without hand-typing the /api/2.0/omnigent prefix. An
// explicit non-root path is respected (a custom mount, or a local server).
function resolveTarget(raw: string): { target: string; orgId: string | null } {
  const url = new URL(raw);
  // A `?o=<org-id>` workspace selector moves into the org-id routing header.
  const orgId = url.searchParams.get("o");
  if (orgId !== null && !/^\d+$/.test(orgId)) {
    throw new Error("OMNIGENT_URL ?o= must be a numeric workspace org id");
  }
  url.search = "";
  url.hash = "";
  // A pasted web-UI URL (`<ws>/omnigent`) means the same server as the bare origin.
  const root = url.pathname.replace(/\/$/, "");
  if (isWorkspaceHost(url.hostname) && (root === "" || root === WORKSPACE_UI_PATH)) {
    url.pathname = WORKSPACE_API_PATH;
  }
  return { target: url.toString().replace(/\/$/, ""), orgId };
}

const { target: OMNIGENT_URL, orgId: ORG_ID } = resolveTarget(
  process.env.OMNIGENT_URL ?? "http://localhost:6767",
);
const devTlsCert = process.env.OMNIGENT_DEV_TLS_CERT;
const devTlsKey = process.env.OMNIGENT_DEV_TLS_KEY;

// The Databricks CLI profile to mint tokens with. Needed when several
// ~/.databrickscfg profiles match the same host, where `--host` alone is
// ambiguous and the CLI refuses to pick one.
const DATABRICKS_PROFILE = process.env.OMNIGENT_DATABRICKS_PROFILE || undefined;

let proxyToken: DevProxyToken | undefined;
// Set once this process served with a token; Vite re-evaluates this config on a restart.
const DEV_PROXY_STARTED = Symbol.for("omnigent.devProxy.started");

// The CLI profile tokens are minted from; undefined means the CLI matches by host.
function cliProfile(host: string): string | undefined {
  return DATABRICKS_PROFILE ?? (ORG_ID ? databricksProfileForWorkspace(host, ORG_ID) : undefined);
}

function databricksAuthArgs(host: string): string[] {
  const profile = cliProfile(host);
  return profile ? ["--host", host, "--profile", profile] : ["--host", host];
}

// A Databricks token never travels in cleartext, except to this machine.
function plainHttpRemote(host: string): boolean {
  const target = new URL(host);
  return target.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname);
}

function tokenFor(host: string): DevProxyToken {
  const profile = cliProfile(host);
  proxyToken ??= new DevProxyToken({
    authArgs: profile ? ["--profile", profile] : ["--host", host],
    onFailure: (message) => console.warn(`[dev-proxy] could not get a Databricks token: ${message}`),
  });
  return proxyToken;
}

/** The token to send now; never waits for the CLI (see `ensureToken`). */
function resolveToken(host: string): string | null {
  if (process.env.OMNIGENT_AUTH_TOKEN) return process.env.OMNIGENT_AUTH_TOKEN;
  if (plainHttpRemote(host)) return null;
  return tokenFor(host).current();
}

/** Waits for the CLI only when no usable token is cached. */
async function ensureToken(host: string): Promise<string | null> {
  if (process.env.OMNIGENT_AUTH_TOKEN) return process.env.OMNIGENT_AUTH_TOKEN;
  if (plainHttpRemote(host)) return null;
  return tokenFor(host).ensure();
}

// A 401 means the cached token was revoked or expired early: mint a fresh one
// for the next request. Rate-limited so a request the server rejects for other
// reasons doesn't force a CLI refresh per call.
function invalidateTokenAfter401(): void {
  if (process.env.OMNIGENT_AUTH_TOKEN) return;
  proxyToken?.invalidateAfter401();
}

function configureProxy(target: string, useAuth: boolean): NonNullable<ProxyOptions["configure"]> {
  const parsed = new URL(target);
  const host = parsed.origin;
  // The URL pathname becomes a prefix prepended to every proxied request.
  // e.g. OMNIGENT_URL=https://host.com/api/2.0/omnigent means the browser's
  // /v1/sessions is rewritten to /api/2.0/omnigent/v1/sessions before forwarding.
  const basePath = parsed.pathname.replace(/\/$/, "");

  return (proxy) => {
    // Start minting at server start too; `vite preview` skips the startup check.
    if (useAuth) resolveToken(host);

    proxy.on("proxyReq", (proxyReq) => {
      if (basePath) proxyReq.path = `${basePath}${proxyReq.path}`;
      if (useAuth) {
        const token = resolveToken(host);
        if (token) proxyReq.setHeader("Authorization", `Bearer ${token}`);
      }
    });

    proxy.on("proxyReqWs", (proxyReq) => {
      if (basePath) proxyReq.path = `${basePath}${proxyReq.path}`;
      if (useAuth) {
        const token = resolveToken(host);
        if (token) proxyReq.setHeader("Authorization", `Bearer ${token}`);
        // http-proxy emits no proxyRes for a rejected (non-101) upgrade, so watch
        // the upstream response directly to catch a 401 on the WebSocket path.
        proxyReq.on("response", (upstreamRes) => {
          if (upstreamRes.statusCode === 401) invalidateTokenAfter401();
        });
      }
    });

    proxy.on("proxyRes", (proxyRes, _req, res) => {
      if (useAuth && proxyRes.statusCode === 401) invalidateTokenAfter401();
      const contentType = proxyRes.headers["content-type"] ?? "";
      if (typeof contentType === "string" && contentType.includes("text/event-stream")) {
        // http-proxy applies upstream headers after its own proxyRes listener
        // runs. Defer flushing until after those headers have been copied.
        setImmediate(() => res.flushHeaders());
      }
    });
  };
}

function createProxyConfig(target: string, useAuth: boolean): Record<string, ProxyOptions> {
  const origin = new URL(target).origin;
  const configure = configureProxy(target, useAuth);
  // Vite's proxy, given no agent, closes each upstream connection after one request, so every
  // request to a remote server would pay a new TCP and TLS handshake. Keep them open, as a
  // browser talking to the server does.
  const agent = new (origin.startsWith("https:") ? HttpsAgent : HttpAgent)({ keepAlive: true });
  // Vite awaits `bypass` before proxying, so a request with no cached token
  // waits for the CLI here instead of being sent unauthenticated; one with a
  // cached token goes straight through while a refresh runs in the background.
  const bypass: ProxyOptions["bypass"] = useAuth
    ? async () => {
        await ensureToken(origin);
        return undefined;
      }
    : undefined;
  const byOrigin = JSON.parse(process.env.OMNIGENT_PROXY_HEADERS || "{}");
  if (!byOrigin || typeof byOrigin !== "object" || Array.isArray(byOrigin)) {
    throw new Error("OMNIGENT_PROXY_HEADERS must be a JSON object keyed by server origin");
  }
  const configured = byOrigin[origin] === undefined ? {} : byOrigin[origin];
  if (!configured || typeof configured !== "object" || Array.isArray(configured)) {
    throw new Error("OMNIGENT_PROXY_HEADERS entries must be header objects");
  }
  const headers = { ...(ORG_ID ? { [DATABRICKS_ORG_ID_HEADER]: ORG_ID } : {}), ...configured };
  for (const [name, value] of Object.entries(headers)) {
    validateHeaderName(name);
    if (typeof value !== "string") {
      throw new Error("OMNIGENT_PROXY_HEADERS header values must be strings");
    }
    validateHeaderValue(name, value);
  }

  return {
    "/v1": {
      target: origin,
      headers,
      changeOrigin: true,
      ws: true,
      configure,
      bypass,
      agent,
    },
    "/api": {
      target: origin,
      headers,
      changeOrigin: true,
      configure,
      bypass,
      agent,
    },
    "/auth": {
      target: origin,
      headers,
      changeOrigin: true,
      configure,
      bypass,
      agent,
    },
    "/health": {
      target: origin,
      headers,
      changeOrigin: true,
      configure,
      bypass,
      agent,
    },
    // The server's version manifest (/.well-known/omnigent.json), which the
    // desktop shell reads to learn what it's talking to. Without this the dev
    // server answers with the SPA's index.html, and the shell — which rightly
    // refuses to parse HTML as a manifest — sees every dev server as
    // "pre-manifest", making the capability invisible in local development.
    "/.well-known": {
      target: origin,
      headers,
      changeOrigin: true,
      configure,
      bypass,
      agent,
    },
  };
}

const parsed = new URL(OMNIGENT_URL);
const useAuth =
  !!process.env.OMNIGENT_AUTH_TOKEN || !!DATABRICKS_PROFILE || isWorkspaceHost(parsed.hostname);

// A Databricks workspace-hosted server sits behind the multi-replica sharding
// layer, so the dev bundle must emit the host_id slice key on host-scoped
// traffic — same as the embedded (managed) UI — or requests scatter across
// replicas and a host's runner tunnel becomes unreachable ("host is offline").
// Surface it to the browser as a build-time flag (inlined into import.meta.env);
// the embed path keys off its host fetcher instead (see isDatabricksWorkspace in
// host.ts). Keyed off the resolved mount so pointing at a bare workspace origin
// turns it on.
const isDatabricksWorkspaceEnv = parsed.pathname.replace(/\/$/, "") === WORKSPACE_API_PATH;
if (isDatabricksWorkspaceEnv) process.env.VITE_DATABRICKS_WORKSPACE = "true";

// Only serving uses the proxy, so a build never reads credentials or stops for a missing token.
function devProxyAuth(): Plugin {
  return {
    name: "dev-proxy-auth",
    apply: "serve",
    async config() {
      if (!useAuth) {
        console.log(`[dev-proxy] target=${OMNIGENT_URL}`);
        return;
      }
      if (plainHttpRemote(parsed.origin)) {
        const message = `refusing to send a Databricks token over plain http to ${parsed.origin}; use https`;
        console.warn(`[dev-proxy] ${message}`);
        throw new Error(message);
      }
      const started = globalThis as { [DEV_PROXY_STARTED]?: boolean };
      const outcome = await checkStartupToken({
        ensure: () =>
          process.env.OMNIGENT_AUTH_TOKEN
            ? Promise.resolve(process.env.OMNIGENT_AUTH_TOKEN)
            : tokenFor(parsed.origin).ensureSettled(),
        retry: async () => process.env.OMNIGENT_AUTH_TOKEN ?? tokenFor(parsed.origin).refresh(),
        restarted: started[DEV_PROXY_STARTED] === true,
      });
      if (outcome === "authenticated") {
        started[DEV_PROXY_STARTED] = true;
        console.log(
          `[dev-proxy] target=${OMNIGENT_URL} (authenticated${isDatabricksWorkspaceEnv ? ", databricks-workspace" : ""})`,
        );
        return;
      }
      const loginHint =
        `  Set OMNIGENT_AUTH_TOKEN or run:  databricks auth login ${databricksAuthArgs(parsed.origin).join(" ")}\n` +
        `  (select a CLI profile with OMNIGENT_DATABRICKS_PROFILE)\n`;
      if (outcome === "keep-running") {
        console.error(
          `\n[dev-proxy] WARNING: no auth token for ${parsed.origin} after a restart; ` +
            `keeping the server up, and proxied requests keep retrying.\n${loginHint}`,
        );
        return;
      }
      console.error(`\n[dev-proxy] ERROR: No auth token for ${parsed.origin}.\n${loginHint}`);
      process.exit(1);
    },
  };
}

// Safari < 16.4 cannot parse regex lookbehind; these dependency regexes would
// otherwise throw there, at module scope during boot or on the first rendered
// markdown message (#1978):
// - marked probes lookbehind support with `new RegExp("(?<=1)(?<!1)")` inside
//   try/catch, but rolldown constant-folds the probe to `true`; route the
//   constructor through `globalThis` so it stays a runtime check.
// - remend builds its single-tilde repair regex at module scope with no
//   guard; fall back to a never-matching regex so the repair no-ops.
// - mdast-util-gfm-autolink-literal's email regex is constructed when a GFM
//   message renders; fall back to a never-matching regex (plain-text emails
//   just don't autolink).
const LOOKBEHIND_REWRITES: [string, string][] = [
  ['new RegExp("(?<=1)(?<!1)")', 'new globalThis.RegExp("(?<=1)(?<!1)")'],
  [
    'new RegExp("(?<=[\\\\p{L}\\\\p{N}_])~(?!~)(?=[\\\\p{L}\\\\p{N}_])","gu")',
    '(() => { try { return new globalThis.RegExp("(?<=[\\\\p{L}\\\\p{N}_])~(?!~)(?=[\\\\p{L}\\\\p{N}_])", "gu"); } catch { return /(?!)/gu; } })()',
  ],
  [
    "/(?<=^|\\s|\\p{P}|\\p{S})([-.\\w+]+)@([-\\w]+(?:\\.[-\\w]+)+)/gu",
    '(() => { try { return new globalThis.RegExp("(?<=^|\\\\s|\\\\p{P}|\\\\p{S})([-.\\\\w+]+)@([-\\\\w]+(?:\\\\.[-\\\\w]+)+)", "gu"); } catch { return /(?!)/gu; } })()',
  ],
];
const LOOKBEHIND_REWRITE_MODULES = [
  "/node_modules/marked/",
  "/node_modules/remend/",
  "/node_modules/mdast-util-gfm-autolink-literal/",
];

function isLookbehindRewriteModule(id: string): boolean {
  const normalizedId = id.replaceAll("\\", "/");
  return LOOKBEHIND_REWRITE_MODULES.some((modulePath) => normalizedId.includes(modulePath));
}

function safariLookbehindWorkarounds(): Plugin {
  return {
    name: "safari-lookbehind-workarounds",
    transform(code, id) {
      if (!isLookbehindRewriteModule(id)) return;

      let out = code;
      for (const [from, to] of LOOKBEHIND_REWRITES) {
        out = out.replaceAll(from, to);
      }
      if (out === code) return;
      return { code: out, map: null };
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  // Relative asset base for production builds so the SPA can be served under
  // any path prefix (e.g. code-server's `/proxy/6767/`), decided purely at
  // server runtime via OMNIGENT_WEB_BASE_PATH — no separate build needed per
  // deployment. Dynamic code-split chunks and the Monaco worker then resolve
  // relative to `import.meta.url` instead of a hardcoded `/assets/...`. The
  // server rewrites the entry/asset refs in `index.html` to absolute
  // `{base}/assets/...` at serve time (see `_rewrite_web_ui_index` in
  // omnigent/server/app.py). Dev (`vite serve`) stays at root.
  base: command === "build" ? "./" : "/",
  plugins: [
    devProxyAuth(),
    // VS Code-style extensions from OMNIGENT_WEB_EXTENSION_DEV_PATHS (dev only).
    omnigentExtensionsDev(),
    // The product file from OMNIGENT_PRODUCT_JSON in place of web/product.json (dev only).
    omnigentProductFileDev(),
    safariLookbehindWorkarounds(),
    react(),
    tailwindcss(),
    ...devServerWorkerExports(command, mode).plugins,
  ],
  // Workers have no DOM, so they take a package's worker entry over its browser one.
  worker: workerBuildOptions,
  optimizeDeps: devServerWorkerExports(command, mode).optimizeDeps,
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    // Scope discovery to src/ — the web suite lives there. Without this,
    // vitest's default glob descends into the nested electron package and
    // tries to run its node:test files (which aren't vitest suites).
    include: ["src/**/*.{test,spec}.?(c|m)[jt]s?(x)"],
    coverage: {
      provider: "v8",
      // With `include` set, vitest counts every matching source file (untested
      // ones as 0%), so the total reflects the whole frontend — parity with the
      // backend's --cov=omnigent, not just files a test happened to import.
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/**/*.d.ts",
        "src/test-setup.ts",
        // Storybook-only modules are covered by the pinned visual snapshot suite.
        "src/**/*.stories.{ts,tsx}",
        "src/storybook/**",
        "src/**/*storyFixtures.{ts,tsx}",
        "src/**/*StoryFixtures.{ts,tsx}",
        // Vendored UI kit, not product code (see tests/e2e_ui/COVERAGE_GAPS.md).
        "src/components/ai-elements/**",
        // Onboarding wizard pieces with no jsdom-testable logic: the WebGL2
        // shader + its canvas wrapper (no GL context in jsdom) and the Electron
        // entry (createRoot against the preload bridge). The flow's real logic
        // (steps, URL normalization) stays counted and is unit-tested.
        "src/components/onboarding/PixelBlast.tsx",
        "src/components/onboarding/AnimatedOmnigentPanel.tsx",
        "src/server-selector-v2.tsx",
      ],
      reportsDirectory: "./coverage",
      // text-summary: human-readable console line; json-summary: machine-
      // readable coverage/coverage-summary.json that CI distills to total.txt.
      reporter: ["text-summary", "json-summary"],
    },
  },
  server: {
    // Set by `omnidev ui --https`. Vite 8 serves HTTP/2 whenever https is set, proxy included
    // (resolveHttpServer ignores the proxy; the "downgrades to TLS" note in its d.ts is stale).
    https:
      command === "serve" && devTlsCert && devTlsKey
        ? { cert: readFileSync(devTlsCert), key: readFileSync(devTlsKey) }
        : undefined,
    proxy: createProxyConfig(OMNIGENT_URL, useAuth),
  },
  build: {
    // default baseline is Safari 16.4+; iPadOS 15 can't parse dep regex lookbehinds (#1978)
    target: ["chrome111", "edge111", "firefox114", "safari15", "ios15"],
    outDir: path.resolve(__dirname, "../omnigent/server/static/web-ui"),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks: (id: string) => streamdownManualChunk(id) ?? shikiManualChunk(id),
      },
    },
  },
}));
