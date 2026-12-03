import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigurationRegistry } from "@/configuration/configurationRegistry";
import { ConfigurationService } from "@/configuration/configurationService";
import { SettingsStore } from "@/configuration/settingsStore";
import { FALLBACK_SERVER_INFO, type ServerInfo } from "@/lib/capabilities";
import { setOmnigentHostConfig } from "@/lib/host";
import { ProductMenusPolicy } from "@/menus/productMenus";
import { ProductLayoutPolicy } from "@/workbench/productLayout";
import {
  applyBootProductConfigs,
  applyServerProductConfig,
  createEmbedProductConfigSource,
  createServerProductConfigOwner,
  LAST_SERVER_PRODUCT_CONFIG_STORAGE_KEY,
  lastServerProductConfigKey,
  mergeProductConfigs,
  mergeProductMenus,
  parseProductLayout,
  parseProductSettings,
  parseServerProductConfig,
  PRODUCT_NUMBER_COST,
  PRODUCT_SETTINGS_MAX_CHARS,
  PRODUCT_VALUE_MAX_DEPTH,
  PRODUCT_VALUE_MAX_NODES,
  productValueCost,
  releaseServerProductConfig,
  resetProductConfigsForTests,
  setProductConfig,
  setProductConfigSinks,
} from "./productConfig";

function configuration() {
  const registry = new ConfigurationRegistry({ warn: () => {} });
  const service = new ConfigurationService(registry, new SettingsStore());
  service.addExtension(
    "acme.layout",
    {
      nodes: [
        {
          owner: "acme.layout",
          properties: {
            "acme.layout.location": { type: "string", enum: ["a", "b"], default: "a" },
            "acme.layout.visible": { type: "boolean", default: false },
          },
        },
      ],
      defaults: {},
    },
    { warn: () => {} },
    { builtIn: true },
  );
  return service;
}

let restore = () => {};
beforeEach(() => {
  localStorage.clear();
  resetProductConfigsForTests();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  restore();
  setOmnigentHostConfig({});
  vi.restoreAllMocks();
});

function serverInfoLocking(key: string, value: string): ServerInfo {
  return { product: { settings: { locked: { [key]: value } } } } as unknown as ServerInfo;
}

function serverInfoWithProduct(product: Record<string, unknown>): ServerInfo {
  return { product } as unknown as ServerInfo;
}

describe("product settings", () => {
  it("keep the well-formed keys, a lock with an unreadable value still locking its key", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    const deep: unknown[] = [];
    let level: unknown[] = deep;
    for (let index = 0; index < PRODUCT_VALUE_MAX_DEPTH; index += 1) {
      const next: unknown[] = [];
      level.push(next);
      level = next;
    }
    expect(
      parseProductSettings(
        {
          defaults: { "acme.layout.location": "b", "bad key": 1, "acme.deep": deep },
          locked: { "acme.layout.visible": true, "acme.cycle": cycle, "acme.lone": "x\uD800" },
        },
        "test",
      ),
    ).toEqual({
      defaults: { "acme.layout.location": "b" },
      locked: { "acme.layout.visible": true },
      lockedInvalid: ["acme.cycle", "acme.lone"],
    });
  });

  it("warn about the server's snake_case spellings", () => {
    parseProductLayout({ hidden_parts: ["x"] }, "test");
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining("hidden_parts is not a key; did you mean hiddenParts?"),
    );
  });

  it("count values as the server does, and cap a source, locks first", () => {
    expect(productValueCost("ab")).toBe(4);
    expect(productValueCost("\u{1F600}")).toBe(4);
    expect(productValueCost(1.5)).toBe(PRODUCT_NUMBER_COST);
    expect(productValueCost([true, false, null])).toBe(2 + 2 + 4 + 5 + 4);
    expect(productValueCost({ a: 1 })).toBe(2 + 3 + 1 + PRODUCT_NUMBER_COST);
    expect(productValueCost(Number.POSITIVE_INFINITY)).toBeUndefined();
    expect(productValueCost(Array(PRODUCT_VALUE_MAX_NODES - 1).fill("x"))).toBeDefined();
    expect(productValueCost(Array(PRODUCT_VALUE_MAX_NODES).fill("x"))).toBeUndefined();
    const big = "x".repeat(60_000);
    expect(
      parseProductSettings(
        { defaults: { "acme.a": big }, locked: { "acme.b": big, "acme.c": big } },
        "test",
      ),
    ).toEqual({ locked: { "acme.b": big, "acme.c": big } });
    expect(PRODUCT_SETTINGS_MAX_CHARS).toBe(131_072);
  });

  it("keep an over-budget lock, and a getter's, locked to the default", () => {
    const big = "x".repeat(70_000);
    const getter = vi.fn(() => "b");
    const locked: Record<string, unknown> = { "acme.b": big, "acme.c": big };
    Object.defineProperty(locked, "acme.g", { get: getter, enumerable: true });
    expect(parseProductSettings({ locked }, "test")).toEqual({
      locked: { "acme.b": big },
      lockedInvalid: ["acme.g", "acme.c"].sort(
        (a, b) => Object.keys(locked).indexOf(a) - Object.keys(locked).indexOf(b),
      ),
    });
    expect(getter).not.toHaveBeenCalled();
    // A getter for lockViewLocations keeps views in place.
    const layout = Object.defineProperty({}, "lockViewLocations", {
      get: getter,
      enumerable: true,
    });
    expect(parseProductLayout(layout, "test")).toEqual({ lockViewLocations: true });
  });

  it("trim ids of ASCII whitespace only, as the server does", () => {
    expect(parseProductLayout({ hiddenViews: [" a ", "\u001cb"] }, "test")).toEqual({
      hiddenViews: ["a"],
    });
  });

  it("read accessors as nothing, without running them", () => {
    const getter = vi.fn(() => "b");
    const defaults = Object.defineProperty({}, "acme.layout.location", {
      get: getter,
      enumerable: true,
    });
    expect(parseProductSettings({ defaults }, "test")).toBeUndefined();
    expect(getter).not.toHaveBeenCalled();
  });
});

describe("product layout", () => {
  it("keeps the well-formed ids, and lockViewLocations as a boolean", () => {
    expect(
      parseProductLayout(
        {
          hiddenParts: ["workbench.parts.titlebar", 3, "bad id"],
          hiddenViews: "omnigent.newSession",
          containerOrder: ["omnigent.inbox", "omnigent.inbox", "acme.*"],
          hiddenContainers: [],
          lockViewLocations: "yes",
        },
        "test",
      ),
    ).toEqual({
      hiddenParts: ["workbench.parts.titlebar"],
      hiddenViews: ["omnigent.newSession"],
      containerOrder: ["omnigent.inbox", "acme.*"],
    });
  });

  it("maps the server's snake_case block", () => {
    expect(
      parseServerProductConfig({
        theme: null,
        settings: { defaults: { "acme.a": 1 }, locked: null, locked_invalid: ["acme.b"] },
        layout: { hidden_views: ["acme.view"], lock_view_locations: true, hidden_parts: null },
      }),
    ).toEqual({
      settings: { defaults: { "acme.a": 1 }, lockedInvalid: ["acme.b"] },
      layout: { hiddenViews: ["acme.view"], lockViewLocations: true },
    });
  });
});

describe("the product's sources", () => {
  it("merge per key, highest first; the hidden lists add up, any source locks view locations", () => {
    expect(
      mergeProductConfigs([
        {
          settings: { locked: { "acme.a": 1 }, lockedInvalid: ["acme.b"] },
          layout: { hiddenViews: ["one"], containerOrder: ["x"], lockViewLocations: false },
        },
        {
          settings: {
            defaults: { "acme.c": 3 },
            locked: { "acme.a": 2, "acme.b": 2, "acme.d": 4 },
          },
          layout: { hiddenViews: ["two", "one"], containerOrder: ["y"], lockViewLocations: true },
        },
      ]),
    ).toEqual({
      settings: {
        defaults: { "acme.c": 3 },
        locked: { "acme.a": 1, "acme.d": 4 },
        lockedInvalid: ["acme.b"],
      },
      layout: { hiddenViews: ["one", "two"], containerOrder: ["x"], lockViewLocations: true },
    });
  });

  it("give the configuration service the product's defaults and locks, invalid ones locked too", () => {
    const service = configuration();
    const layout = new ProductLayoutPolicy();
    restore = setProductConfigSinks({ configuration: service, standaloneLayout: layout });
    setProductConfig("build", {
      settings: {
        defaults: { "acme.layout.location": "b" },
        lockedInvalid: ["acme.layout.visible"],
      },
      layout: { lockViewLocations: true },
    });
    expect(service.getValue("acme.layout.location")).toBe("b");
    // Locked to its default, and refused on write.
    expect(service.getValue("acme.layout.visible")).toBe(false);
    expect(service.isLocked("acme.layout.visible")).toBe(true);
    expect(() => service.update("acme.layout.visible", true)).toThrow();
    expect(layout.viewLocationsLocked()).toBe(true);
    // A mounted embed's fields win over the build's.
    const embed = createEmbedProductConfigSource(
      new ProductLayoutPolicy(),
      new ProductMenusPolicy(),
    );
    embed.set({ settings: { defaults: { "acme.layout.location": "a" } } });
    expect(service.getValue("acme.layout.location")).toBe("a");
    embed.set(undefined);
    expect(service.getValue("acme.layout.location")).toBe("b");
  });

  it("keep the server's last-known policy when the probe fails", () => {
    const service = configuration();
    restore = setProductConfigSinks({
      configuration: service,
      standaloneLayout: new ProductLayoutPolicy(),
    });
    applyServerProductConfig({
      product: { settings: { locked: { "acme.layout.location": "b" } } },
    } as unknown as ServerInfo);
    expect(localStorage.getItem(lastServerProductConfigKey()!)).toContain("acme.layout.location");
    resetProductConfigsForTests();
    applyServerProductConfig(FALLBACK_SERVER_INFO);
    expect(service.getValue("acme.layout.location")).toBe("b");
    expect(service.isLocked("acme.layout.location")).toBe(true);
  });
});

describe("the product config's settled signal", () => {
  it("is set by the server's answer or its failed probe, for each mount's policy", () => {
    const standalone = new ProductLayoutPolicy();
    const mount = new ProductLayoutPolicy();
    restore = setProductConfigSinks({
      configuration: configuration(),
      standaloneLayout: standalone,
    });
    const embed = createEmbedProductConfigSource(mount, new ProductMenusPolicy());
    embed.set({ layout: { lockViewLocations: false } });
    // Before the server answers, the mount's config is not settled.
    expect(mount.settled()).toBe(false);
    expect(standalone.settled()).toBe(false);
    applyServerProductConfig({ product: {} } as unknown as ServerInfo);
    expect(mount.settled()).toBe(true);
    expect(standalone.settled()).toBe(true);
    embed.release();
  });

  it("settles on a failed probe too, keeping the last-known policy", () => {
    const layout = new ProductLayoutPolicy();
    restore = setProductConfigSinks({ configuration: configuration(), standaloneLayout: layout });
    applyServerProductConfig(FALLBACK_SERVER_INFO);
    expect(layout.settled()).toBe(true);
  });

  it("settles the menus policy on a failed probe, where the last-known read returns early", () => {
    // No server identity: the last-known read returns before it applies anything. The build has
    // a menus block, so the policy has a source that waits for the answer.
    const menus = new ProductMenusPolicy();
    restore = setProductConfigSinks({ configuration: configuration(), standaloneMenus: menus });
    setProductConfig("build", { menus: { hiddenCommands: ["acme.session.delete"] } });
    applyBootProductConfigs();
    expect(menus.settled()).toBe(false);
    applyServerProductConfig(FALLBACK_SERVER_INFO);
    expect(menus.settled()).toBe(true);
  });

  it("holds third parties' runs until the server answers, even with no product menus yet", () => {
    // A product whose menus come only from the server: settled for host runs, not answered.
    const menus = new ProductMenusPolicy();
    restore = setProductConfigSinks({ configuration: configuration(), standaloneMenus: menus });
    applyBootProductConfigs();
    expect([menus.settled(), menus.answered()]).toEqual([true, false]);
    applyServerProductConfig(FALLBACK_SERVER_INFO);
    expect([menus.settled(), menus.answered()]).toEqual([true, true]);
  });

  it("never waits in a window with no product menus, before the server answers (stock)", async () => {
    // Stock: no product file, and the probe is still pending. Nothing is waiting on it.
    const menus = new ProductMenusPolicy();
    const layout = new ProductLayoutPolicy();
    restore = setProductConfigSinks({
      configuration: configuration(),
      standaloneLayout: layout,
      standaloneMenus: menus,
    });
    applyBootProductConfigs();
    expect(menus.settled()).toBe(true);
    await expect(menus.whenSettled()).resolves.toBeUndefined();
    // The layout still waits for the answer, as it always has.
    expect(layout.settled()).toBe(false);
    const mounted = new ProductMenusPolicy();
    const source = createEmbedProductConfigSource(new ProductLayoutPolicy(), mounted);
    source.set({ layout: { lockViewLocations: false } });
    expect(mounted.settled()).toBe(true);
    source.release();
    applyServerProductConfig({ product: {} } as unknown as ServerInfo);
    expect(menus.settled()).toBe(true);
  });

  it("waits in a mount whose own embed has a menus block until the server answers", () => {
    const standalone = new ProductMenusPolicy();
    const mounted = new ProductMenusPolicy();
    restore = setProductConfigSinks({
      configuration: configuration(),
      standaloneMenus: standalone,
    });
    const source = createEmbedProductConfigSource(new ProductLayoutPolicy(), mounted);
    source.set({ menus: { hidden: ["view/title:acme.refresh"] } });
    expect(standalone.settled()).toBe(true);
    expect(mounted.settled()).toBe(false);
    applyServerProductConfig(FALLBACK_SERVER_INFO);
    expect(mounted.settled()).toBe(true);
    source.release();
  });

  it("releases a run waiting for the menus policy when the probe fails", async () => {
    const menus = new ProductMenusPolicy();
    restore = setProductConfigSinks({ configuration: configuration(), standaloneMenus: menus });
    applyBootProductConfigs();
    const waiting = menus.whenSettled();
    applyServerProductConfig(FALLBACK_SERVER_INFO);
    await expect(waiting).resolves.toBeUndefined();
  });
});

describe("each mount's product layout", () => {
  it("is built from the mount's own product over the build's and the server's", () => {
    const service = configuration();
    const standalone = new ProductLayoutPolicy();
    restore = setProductConfigSinks({ configuration: service, standaloneLayout: standalone });
    setProductConfig("build", { layout: { hiddenViews: ["acme.build"] } });
    const first = new ProductLayoutPolicy();
    const second = new ProductLayoutPolicy();
    const firstSource = createEmbedProductConfigSource(first, new ProductMenusPolicy());
    const secondSource = createEmbedProductConfigSource(second, new ProductMenusPolicy());
    firstSource.set({ layout: { hiddenViews: ["acme.one"], containerOrder: ["omnigent.inbox"] } });
    secondSource.set({ layout: { lockViewLocations: true } });
    expect(first.get()).toEqual({
      hiddenViews: ["acme.one", "acme.build"],
      containerOrder: ["omnigent.inbox"],
    });
    expect(second.get()).toEqual({ hiddenViews: ["acme.build"], lockViewLocations: true });
    // The standalone app never sees a mount's product.
    expect(standalone.get()).toEqual({ hiddenViews: ["acme.build"] });
    expect([first.viewLocationsLocked(), second.viewLocationsLocked()]).toEqual([false, true]);
    // A build change reaches every mount.
    setProductConfig("build", { layout: { hiddenParts: ["workbench.parts.titlebar"] } });
    expect(first.get().hiddenParts).toEqual(["workbench.parts.titlebar"]);
    expect(second.get().hiddenParts).toEqual(["workbench.parts.titlebar"]);
    firstSource.release();
    secondSource.release();
  });

  it("keeps the settings one policy per window: the mounts' merge, the later mount winning a key", () => {
    const service = configuration();
    restore = setProductConfigSinks({
      configuration: service,
      standaloneLayout: new ProductLayoutPolicy(),
    });
    const first = createEmbedProductConfigSource(
      new ProductLayoutPolicy(),
      new ProductMenusPolicy(),
    );
    const second = createEmbedProductConfigSource(
      new ProductLayoutPolicy(),
      new ProductMenusPolicy(),
    );
    first.set({ settings: { defaults: { "acme.layout.location": "a" } } });
    expect(service.getValue("acme.layout.location")).toBe("a");
    second.set({ settings: { defaults: { "acme.layout.location": "b" } } });
    expect(service.getValue("acme.layout.location")).toBe("b");
    second.set(undefined);
    expect(service.getValue("acme.layout.location")).toBe("a");
  });

  it("drops a mount's layout once it has released (its settings too)", async () => {
    const service = configuration();
    const standalone = new ProductLayoutPolicy();
    restore = setProductConfigSinks({ configuration: service, standaloneLayout: standalone });
    const mount = new ProductLayoutPolicy();
    const source = createEmbedProductConfigSource(mount, new ProductMenusPolicy());
    source.set({
      settings: { defaults: { "acme.layout.location": "a" } },
      layout: { hiddenViews: ["acme.one"] },
    });
    expect(mount.get().hiddenViews).toEqual(["acme.one"]);
    source.release();
    await Promise.resolve();
    await Promise.resolve();
    expect(service.getValue("acme.layout.location")).toBe("a");
    expect(standalone.get()).toEqual({});
  });
});

describe("the server's last-known policy, per server", () => {
  it("is kept under the server it came from, and another server never reads it", () => {
    const service = configuration();
    restore = setProductConfigSinks({
      configuration: service,
      standaloneLayout: new ProductLayoutPolicy(),
    });
    setOmnigentHostConfig({ serverIdentity: "server-one" });
    const firstKey = lastServerProductConfigKey();
    applyServerProductConfig(serverInfoLocking("acme.layout.location", "b"));
    expect(localStorage.getItem(firstKey!)).toContain("acme.layout.location");

    setOmnigentHostConfig({ serverIdentity: "server-two" });
    expect(lastServerProductConfigKey()).not.toBe(firstKey);
    resetProductConfigsForTests();
    applyBootProductConfigs();
    expect(service.isLocked("acme.layout.location")).toBe(false);

    setOmnigentHostConfig({ serverIdentity: "server-one" });
    resetProductConfigsForTests();
    applyBootProductConfigs();
    expect(service.isLocked("acme.layout.location")).toBe(true);
  });

  it("reads the unkeyed entry of earlier builds for the same-origin server only, until it answers", () => {
    const service = configuration();
    restore = setProductConfigSinks({
      configuration: service,
      standaloneLayout: new ProductLayoutPolicy(),
    });
    localStorage.setItem(
      LAST_SERVER_PRODUCT_CONFIG_STORAGE_KEY,
      JSON.stringify({ settings: { locked: { "acme.layout.location": "b" } } }),
    );
    // Another server (an embed's) never reads it.
    setOmnigentHostConfig({ serverIdentity: "server-one" });
    applyBootProductConfigs();
    expect(service.isLocked("acme.layout.location")).toBe(false);
    // The standalone app's own server keeps its locks across the upgrade.
    setOmnigentHostConfig({});
    resetProductConfigsForTests();
    applyBootProductConfigs();
    expect(service.isLocked("acme.layout.location")).toBe(true);
    applyServerProductConfig(FALLBACK_SERVER_INFO);
    expect(service.isLocked("acme.layout.location")).toBe(true);
    applyServerProductConfig(serverInfoLocking("acme.layout.visible", "x"));
    expect(localStorage.getItem(LAST_SERVER_PRODUCT_CONFIG_STORAGE_KEY)).toBeNull();
    expect(service.isLocked("acme.layout.location")).toBe(false);
  });

  it("removes the unkeyed entry only when the same-origin server answers", () => {
    const service = configuration();
    restore = setProductConfigSinks({
      configuration: service,
      standaloneLayout: new ProductLayoutPolicy(),
    });
    localStorage.setItem(
      LAST_SERVER_PRODUCT_CONFIG_STORAGE_KEY,
      JSON.stringify({ settings: { locked: { "acme.layout.location": "b" } } }),
    );
    // Another server's answer leaves the unkeyed entry (its owner is unknown) alone.
    setOmnigentHostConfig({ serverIdentity: "server-one" });
    applyServerProductConfig(serverInfoLocking("acme.layout.visible", "x"));
    expect(localStorage.getItem(LAST_SERVER_PRODUCT_CONFIG_STORAGE_KEY)).not.toBeNull();
    // The same-origin server's answer replaces it.
    setOmnigentHostConfig({});
    applyServerProductConfig(serverInfoLocking("acme.layout.visible", "x"));
    expect(localStorage.getItem(LAST_SERVER_PRODUCT_CONFIG_STORAGE_KEY)).toBeNull();
  });
  // The host config keeps a fetcher once set (its guard), so this runs last in the file.
  it("keeps an unidentified server's policy per app: another app's answer never lifts it", () => {
    const service = configuration();
    restore = setProductConfigSinks({
      configuration: service,
      standaloneLayout: new ProductLayoutPolicy(),
    });
    // An embedder's fetcher alone: no identity, so nothing is stored under a shared key.
    setOmnigentHostConfig({ fetcher: vi.fn() } as unknown as Parameters<
      typeof setOmnigentHostConfig
    >[0]);
    const firstApp = createServerProductConfigOwner();
    const secondApp = createServerProductConfigOwner();
    applyServerProductConfig(serverInfoLocking("acme.layout.location", "b"), firstApp);
    expect(service.isLocked("acme.layout.location")).toBe(true);
    // The second app's probe succeeds without a product block: the first app's lock holds.
    applyServerProductConfig({} as unknown as ServerInfo, secondApp);
    expect(service.isLocked("acme.layout.location")).toBe(true);
    // The first app's probe fails: its last answer holds.
    applyServerProductConfig(FALLBACK_SERVER_INFO, firstApp);
    expect(service.isLocked("acme.layout.location")).toBe(true);
    // Unmounting the first app drops its policy.
    releaseServerProductConfig(firstApp);
    expect(service.isLocked("acme.layout.location")).toBe(false);
  });

  it("neither stores nor clears the shared persisted entry for an unidentified server", () => {
    const service = configuration();
    restore = setProductConfigSinks({
      configuration: service,
      standaloneLayout: new ProductLayoutPolicy(),
    });
    setOmnigentHostConfig({ fetcher: vi.fn() } as unknown as Parameters<
      typeof setOmnigentHostConfig
    >[0]);
    const sharedKey = `${LAST_SERVER_PRODUCT_CONFIG_STORAGE_KEY}@unidentified:${window.location.origin}`;
    localStorage.setItem(
      sharedKey,
      JSON.stringify({ settings: { locked: { "acme.layout.location": "b" } } }),
    );
    applyServerProductConfig(serverInfoLocking("acme.layout.visible", "x"));
    applyServerProductConfig({} as unknown as ServerInfo);
    expect(localStorage.getItem(sharedKey)).not.toBeNull();
    // Nothing is read back from it either, on a reload.
    resetProductConfigsForTests();
    applyBootProductConfigs();
    expect(service.isLocked("acme.layout.location")).toBe(false);
  });
});

describe("an embedder without a serverIdentity", () => {
  it("warns once per origin that its server policy is kept for that app only", () => {
    const warn = vi.mocked(console.warn);
    setOmnigentHostConfig({ fetcher: vi.fn() } as unknown as Parameters<
      typeof setOmnigentHostConfig
    >[0]);
    applyServerProductConfig({} as unknown as ServerInfo);
    applyServerProductConfig({} as unknown as ServerInfo);
    const embedWarnings = warn.mock.calls.filter(([message]) =>
      String(message).includes("serverIdentity"),
    );
    expect(embedWarnings).toHaveLength(1);
    expect(String(embedWarnings[0]![0])).toContain(window.location.origin);
  });
});

describe("each mount's product menus", () => {
  it("is built from the mount's own product over the build's and the server's", () => {
    const service = configuration();
    const standaloneMenus = new ProductMenusPolicy();
    restore = setProductConfigSinks({
      configuration: service,
      standaloneLayout: new ProductLayoutPolicy(),
      standaloneMenus,
    });
    setProductConfig("build", { menus: { hidden: ["session/context:acme.build"] } });
    const firstMenus = new ProductMenusPolicy();
    const secondMenus = new ProductMenusPolicy();
    const first = createEmbedProductConfigSource(new ProductLayoutPolicy(), firstMenus);
    const second = createEmbedProductConfigSource(new ProductLayoutPolicy(), secondMenus);
    first.set({ menus: { hidden: ["session/context:acme.one"], lock: ["session/context"] } });
    second.set({ menus: { lock: true, contributions: { "*": { deny: ["acme.*"] } } } });
    expect(firstMenus.get()).toEqual({
      hidden: ["session/context:acme.one", "session/context:acme.build"],
      lock: ["session/context"],
    });
    expect(secondMenus.get()).toEqual({
      hidden: ["session/context:acme.build"],
      lock: true,
      contributions: { "*": { deny: ["acme.*"] } },
    });
    // The standalone app never sees a mount's product.
    expect(standaloneMenus.get()).toEqual({ hidden: ["session/context:acme.build"] });
    first.release();
    second.release();
  });

  it("reads the server's snake_case block, renaming hidden_commands", () => {
    expect(
      parseServerProductConfig({
        menus: {
          hidden: ["session/context:omnigent.share"],
          hidden_commands: ["omnigent.fork"],
          lock: null,
          contributions: { "*": { allow: null, deny: ["*"] } },
        },
      }),
    ).toEqual({
      menus: {
        hidden: ["session/context:omnigent.share"],
        hiddenCommands: ["omnigent.fork"],
        contributions: { "*": { deny: ["*"] } },
      },
    });
  });

  it("merges the sources per field: the server's menus are the lowest", () => {
    expect(
      mergeProductMenus([
        { menus: { hidden: ["a:one"] } },
        undefined,
        { menus: { hidden: ["a:one", "a:two"], lock: true } },
      ]),
    ).toEqual({ hidden: ["a:one", "a:two"], lock: true });
  });

  it("keeps the last-known menus when the server's probe fails", () => {
    const service = configuration();
    const standaloneMenus = new ProductMenusPolicy();
    restore = setProductConfigSinks({
      configuration: service,
      standaloneLayout: new ProductLayoutPolicy(),
      standaloneMenus,
    });
    // A full config: an identity-only one is ignored while an earlier test's fetcher is installed.
    setOmnigentHostConfig({ serverIdentity: "server-menus", fetcher: vi.fn() });
    applyServerProductConfig(
      serverInfoWithProduct({ menus: { lock: true, hidden_commands: ["omnigent.fork"] } }),
    );
    expect(standaloneMenus.get()).toEqual({ lock: true, hiddenCommands: ["omnigent.fork"] });
    resetProductConfigsForTests();
    applyServerProductConfig(FALLBACK_SERVER_INFO);
    expect(standaloneMenus.get()).toEqual({ lock: true, hiddenCommands: ["omnigent.fork"] });
  });

  it("takes the server's menus from the real /v1/info probe into the standalone policy", async () => {
    // The probe's parse keeps only the fields it names: `menus` must be one of them.
    vi.resetModules();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => ({
        product: {
          menus: {
            hiddenCommands: ["omnigent.session.share"],
            replace: { "omnigent.session.fork": "acme.fixture.run" },
            lock: ["session/context"],
          },
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const { resolveServerInfo } = await import("@/lib/capabilities");
      const fresh = await import("./productConfig");
      const standaloneMenus = new ProductMenusPolicy();
      const service = configuration();
      const restoreSinks = fresh.setProductConfigSinks({
        configuration: service,
        standaloneLayout: new ProductLayoutPolicy(),
        standaloneMenus,
      });
      try {
        fresh.applyServerProductConfig(await resolveServerInfo());
        expect(standaloneMenus.get()).toEqual({
          hiddenCommands: ["omnigent.session.share"],
          replace: { "omnigent.session.fork": "acme.fixture.run" },
          lock: ["session/context"],
        });
      } finally {
        restoreSinks();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
