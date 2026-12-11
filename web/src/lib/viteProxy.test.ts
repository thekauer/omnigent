// @vitest-environment node
import path from "node:path";
import { type ProxyOptions, loadConfigFromFile } from "vite";
import { expect, it, vi } from "vitest";

const origin = "http://localhost:6767";
const headers = { "X-Workspace-Id": "123" };

it.each([
  { name: "unset", setting: undefined, expected: {} },
  { name: "matching origin", setting: JSON.stringify({ [origin]: headers }), expected: headers },
  {
    name: "other origin",
    setting: JSON.stringify({ "https://example.com": headers }),
    expected: {},
  },
  ...[
    "{",
    "null",
    "[]",
    JSON.stringify({ [origin]: null }),
    JSON.stringify({ [origin]: { "X-Id": 123 } }),
    JSON.stringify({ [origin]: { "Bad Name": "123" } }),
    JSON.stringify({ [origin]: { "X-Id": "a\r\nb" } }),
  ].map((setting) => ({ name: "invalid setting", setting, expected: null })),
])("configures proxy headers: $name", async ({ setting, expected }) => {
  try {
    vi.stubEnv("OMNIGENT_URL", origin);
    vi.stubEnv("OMNIGENT_AUTH_TOKEN", "");
    vi.stubEnv("OMNIGENT_PROXY_HEADERS", setting);
    const result = loadConfigFromFile(
      { command: "serve", mode: "development" },
      path.resolve(__dirname, "../../vite.config.ts"),
    );
    if (expected === null) {
      await expect(result).rejects.toThrow();
      return;
    }
    const proxies = (await result)?.config.server?.proxy;
    expect(Object.keys(proxies ?? {})).toEqual(["/v1", "/api", "/auth", "/health", "/.well-known"]);
    for (const proxy of Object.values(proxies ?? {})) {
      expect(typeof proxy === "object" && proxy.headers).toEqual(expected);
    }
  } finally {
    vi.unstubAllEnvs();
  }
});

it.each([
  { name: "http", url: origin, kind: "HttpAgent" as const },
  { name: "https", url: "https://omnigent.example.com", kind: "HttpsAgent" as const },
])(
  "keeps its connections to a $name server open, as a browser does, rather than one per request",
  async ({ url, kind }) => {
    const { Agent: HttpAgent } = await import("node:http");
    const { Agent: HttpsAgent } = await import("node:https");
    try {
      vi.stubEnv("OMNIGENT_URL", url);
      vi.stubEnv("OMNIGENT_AUTH_TOKEN", "");
      vi.stubEnv("OMNIGENT_PROXY_HEADERS", undefined);
      const loaded = await loadConfigFromFile(
        { command: "serve", mode: "development" },
        path.resolve(__dirname, "../../vite.config.ts"),
      );
      const proxies = Object.values(loaded?.config.server?.proxy ?? {}) as ProxyOptions[];
      expect(proxies).toHaveLength(5);
      // Without an agent the proxy closes each upstream connection after one request.
      const agents = new Set(proxies.map((proxy) => proxy.agent));
      expect(agents.size).toBe(1);
      const [agent] = agents;
      expect(agent).toBeInstanceOf(kind === "HttpAgent" ? HttpAgent : HttpsAgent);
      // Node sets it on the agent but leaves it out of its types.
      expect((agent as { keepAlive?: boolean }).keepAlive).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  },
);
