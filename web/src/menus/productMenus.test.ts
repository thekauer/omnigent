import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import parityFixture from "./productMenusParity.json";
import {
  mergeProductMenuConfigs,
  parseProductMenus,
  PRODUCT_MENUS_MAX_CHARS,
  PRODUCT_MENUS_SETTLE_WAIT_MS,
  type ProductMenusConfig,
  ProductMenusPolicy,
  productMenusCost,
  standaloneProductMenus,
  PRODUCT_MENUS_EXTENSION_WAIT_MS,
  whenActiveProductMenusAllowRun,
  whenActiveProductMenusSettled,
} from "./productMenus";

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** The fixture's lone surrogate placeholder: JSON files can't carry one as an escape. */
function withLoneSurrogate(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value).replaceAll("<LONE_SURROGATE>", "\\ud800"));
}

describe("parseProductMenus (shared fixture with the server)", () => {
  for (const testCase of parityFixture.cases) {
    it(testCase.name, () => {
      const parsed = parseProductMenus(withLoneSurrogate(testCase.input), "test") ?? null;
      expect(parsed).toEqual(withLoneSurrogate(testCase.expected));
    });
  }

  it("counts strings as the server does", () => {
    for (const { text, cost } of parityFixture.costs) {
      expect(productMenusCost(text)).toBe(cost);
    }
  });
});

describe("parseProductMenus", () => {
  it("closes every menu for a snake_case hiddenCommands in a file, and names the camelCase key", () => {
    expect(parseProductMenus({ hidden_commands: ["omnigent.share"] }, "build")).toEqual({
      contributions: { "*": { deny: ["*"] } },
    });
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining("hidden_commands is not a key; did you mean hiddenCommands?"),
    );
  });

  it("closes every menu for an unknown key, a misspelling included", () => {
    expect(parseProductMenus({ hiddn: ["session/context:acme.one"] }, "build")).toEqual({
      contributions: { "*": { deny: ["*"] } },
    });
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("hiddn is not a key"));
  });

  it("locks every menu when lock is a getter (never run, so unreadable)", () => {
    const block = {};
    Object.defineProperty(block, "lock", { get: () => false, enumerable: true });
    expect(parseProductMenus(block, "embed")).toEqual({ lock: true });
  });

  it("leaves out what is over the budget, and closes the menus a fail-closed rule names", () => {
    // 200 entries of 200 characters each cost 203 apiece: 645 fit the budget.
    const long = (index: number) => `e${index}`.padEnd(200, "x");
    const patterns = Array.from({ length: 200 }, (_, index) => long(index));
    const menus: Record<string, { deny: string[] }> = {};
    for (let index = 0; index < 500; index += 1) menus[`menu/${index}`] = { deny: patterns };
    const parsed = parseProductMenus({ contributions: menus }, "build");
    expect(parsed?.contributions?.["menu/0"]).toEqual({ deny: patterns });
    expect(parsed?.contributions?.["menu/3"]).toEqual({ deny: ["*"] });
    expect(parsed?.contributions?.["menu/499"]).toEqual({ deny: ["*"] });
    const kept = Object.values(parsed?.contributions ?? {}).filter(
      (entry) => entry.deny?.length === 200,
    );
    expect(kept).toHaveLength(3);
    expect(PRODUCT_MENUS_MAX_CHARS).toBe(131_072);
  });

  it("closes every menu when hiddenCommands is over the budget", () => {
    // The locks are read first and aren't capped: 600 of 203 each spend most of the budget.
    const lock = Array.from({ length: 600 }, (_, index) => `menu/${index}`.padEnd(200, "x"));
    const hiddenCommands = Array.from({ length: 200 }, (_, index) =>
      `acme.${index}`.padEnd(200, "x"),
    );
    const parsed = parseProductMenus({ lock, hiddenCommands }, "build");
    expect(parsed?.lock).toEqual(lock);
    expect(parsed?.hiddenCommands?.length).toBeLessThan(200);
    expect(parsed?.contributions).toEqual({ "*": { deny: ["*"] } });
  });
});

describe("mergeProductMenuConfigs", () => {
  it("unions hidden lists and denials, ORs locks, and takes replace and order per key by precedence", () => {
    const merged = mergeProductMenuConfigs([
      {
        hidden: ["session/context:acme.one"],
        replace: { "omnigent.fork": "acme.fork" },
        order: { "session/context": { "acme.one": "navigation@1" } },
        contributions: { "session/context": { deny: ["acme.*"] } },
        lock: ["session/context"],
      },
      {
        hidden: ["session/context:acme.one", "session/context:acme.two"],
        hiddenCommands: ["omnigent.share"],
        replace: { "omnigent.fork": "other.fork", "omnigent.edit": "acme.edit" },
        order: { "session/context": { "acme.one": "1_more@1", "acme.two": "2@1" } },
        contributions: { "session/context": { deny: ["other.*"] } },
        lock: true,
      },
    ]);
    expect(merged).toEqual({
      hidden: ["session/context:acme.one", "session/context:acme.two"],
      hiddenCommands: ["omnigent.share"],
      replace: { "omnigent.fork": "acme.fork", "omnigent.edit": "acme.edit" },
      order: { "session/context": { "acme.one": "navigation@1", "acme.two": "2@1" } },
      contributions: { "session/context": { deny: ["acme.*", "other.*"] } },
      lock: true,
    });
  });

  it("keeps an allow list both sources agree on, and closes a menu they don't", () => {
    expect(
      mergeProductMenuConfigs([
        { contributions: { "project/context": { allow: ["acme.one"] } } },
        { contributions: { "project/context": { allow: ["acme.one"] } } },
      ]),
    ).toEqual({ contributions: { "project/context": { allow: ["acme.one"] } } });
    expect(
      mergeProductMenuConfigs([
        { contributions: { "project/context": { allow: ["acme.one"] } } },
        { contributions: { "project/context": { allow: ["acme.two"] } } },
      ]),
    ).toEqual({ contributions: { "project/context": { deny: ["*"] } } });
  });

  it("is null with no sources", () => {
    expect(mergeProductMenuConfigs([undefined, {}])).toBeNull();
  });
});

describe("ProductMenusPolicy", () => {
  it("notifies its listeners of a change, but not of an equal policy", () => {
    const policy = new ProductMenusPolicy();
    const listener = vi.fn();
    const stop = policy.subscribe(listener);
    const first: ProductMenusConfig = { lock: true };
    policy.set(first);
    policy.set({ lock: true });
    expect(policy.get()).toEqual({ lock: true });
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    policy.set(null);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(policy.get()).toEqual({});
  });
});

describe("parseProductMenus closed", () => {
  it("keeps the closed menus the server's answer names, so they survive the cache round trip", () => {
    const served = parseProductMenus({ closed: ["session/context"] }, "server");
    expect(served).toEqual({ closed: ["session/context"] });
    expect(parseProductMenus(JSON.parse(JSON.stringify(served)), "server, last known")).toEqual(
      served,
    );
  });

  it("closes every menu when a closed entry is malformed", () => {
    expect(parseProductMenus({ closed: ["bad menu!"] }, "server")).toEqual({ closed: ["*"] });
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("closed has a malformed"));
  });
});

describe("prototype keys in the product maps", () => {
  it("keeps __proto__, constructor and toString keys as data, and keeps the other policies", () => {
    const raw = JSON.parse(
      '{"replace":{"__proto__":"acme.a","constructor":"acme.b"},"hidden":["toString:acme.x"],' +
        '"contributions":{"__proto__":{"deny":["acme.*"]},"constructor":{"allow":["acme.ok"]}},' +
        '"order":{"toString":{"acme.one":"navigation@1"}},"lock":["constructor"]}',
    );
    const parsed = parseProductMenus(raw, "build");
    expect(Object.hasOwn(parsed?.replace ?? {}, "__proto__")).toBe(true);
    expect(parsed?.replace?.["__proto__"]).toBe("acme.a");
    expect(parsed?.replace?.["constructor"]).toBe("acme.b");
    expect(parsed?.hidden).toEqual(["toString:acme.x"]);
    expect(parsed?.lock).toEqual(["constructor"]);
    expect(Object.hasOwn(parsed?.order ?? {}, "toString")).toBe(true);
    expect(parsed?.contributions?.["__proto__"]).toEqual({ deny: ["acme.*"] });
    expect(parsed?.contributions?.["constructor"]).toEqual({ allow: ["acme.ok"] });
  });

  it("merges prototype keys without touching the prototype or dropping other keys", () => {
    const merged = mergeProductMenuConfigs([
      { replace: JSON.parse('{"__proto__":"acme.a"}') },
      { replace: JSON.parse('{"__proto__":"other.b","constructor":"other.c"}') },
      { order: JSON.parse('{"constructor":{"acme.one":"navigation@1"}}') },
      { order: JSON.parse('{"constructor":{"acme.one":"1@1","acme.two":"2@1"}}') },
    ]);
    expect(Object.hasOwn(merged?.replace ?? {}, "__proto__")).toBe(true);
    expect(merged?.replace?.["__proto__"]).toBe("acme.a");
    expect(merged?.replace?.["constructor"]).toBe("other.c");
    expect(merged?.order?.["constructor"]).toEqual({
      "acme.one": "navigation@1",
      "acme.two": "2@1",
    });
    expect(({} as Record<string, unknown>)["acme.a"]).toBeUndefined();
    expect(Object.getPrototypeOf({})).toBe(Object.prototype);
  });
});

describe("parseProductMenus past the map limits", () => {
  it("hides the built-in commands past the replace limit, and keeps the rest replaced", () => {
    const replace = Object.fromEntries(
      Array.from({ length: 501 }, (_, index) => [`omnigent.cmd${index}`, `acme.cmd${index}`]),
    );
    const parsed = parseProductMenus({ replace }, "build");
    expect(Object.keys(parsed?.replace ?? {})).toHaveLength(500);
    expect(parsed?.replace?.["omnigent.cmd499"]).toBe("acme.cmd499");
    expect(parsed?.hiddenCommands).toEqual(["omnigent.cmd500"]);
  });

  it("hides the order items past the map limit, and keeps the rest ordered", () => {
    const items = Object.fromEntries(
      Array.from({ length: 501 }, (_, index) => [`acme.i${index}`, "navigation@1"]),
    );
    const parsed = parseProductMenus({ order: { "session/context": items } }, "build");
    expect(Object.keys(parsed?.order?.["session/context"] ?? {})).toHaveLength(500);
    expect(parsed?.hidden).toEqual(["session/context:acme.i500"]);
  });
});

describe("whenActiveProductMenusSettled", () => {
  afterEach(() => {
    standaloneProductMenus.setSettled(true);
    vi.useRealTimers();
  });

  it("never waits while the window's policy is settled (a window with no product menus)", () => {
    expect(whenActiveProductMenusSettled()).toBeUndefined();
  });

  it("releases at once when the answer settles the policy first", async () => {
    standaloneProductMenus.setSettled(false);
    const waiting = whenActiveProductMenusSettled();
    expect(waiting).toBeDefined();
    standaloneProductMenus.setSettled(true);
    await expect(waiting).resolves.toBeUndefined();
  });

  it("gives up after its wait when the answer never comes, so no run waits forever", async () => {
    vi.useFakeTimers();
    standaloneProductMenus.setSettled(false);
    const waiting = whenActiveProductMenusSettled(PRODUCT_MENUS_SETTLE_WAIT_MS);
    let released = false;
    void waiting?.then(() => {
      released = true;
    });
    vi.advanceTimersByTime(PRODUCT_MENUS_SETTLE_WAIT_MS - 1);
    await Promise.resolve();
    expect(released).toBe(false);
    vi.advanceTimersByTime(1);
    await expect(waiting).resolves.toBeUndefined();
    expect(standaloneProductMenus.settled()).toBe(false);
  });
});

describe("whenActiveProductMenusAllowRun", () => {
  afterEach(() => {
    standaloneProductMenus.setSettled(true);
    standaloneProductMenus.setAnswered(true);
    vi.useRealTimers();
  });

  it("never waits once the server has answered", () => {
    expect(whenActiveProductMenusAllowRun(true)).toBeUndefined();
    expect(whenActiveProductMenusAllowRun(false)).toBeUndefined();
  });

  it("holds a third party's run until the server answers, even with no menus source yet", async () => {
    // Settled (no source holds menus) but not answered: a host run goes, a third party's waits.
    standaloneProductMenus.setAnswered(false);
    expect(whenActiveProductMenusAllowRun(false)).toBeUndefined();
    const waiting = whenActiveProductMenusAllowRun(true);
    expect(waiting).toBeDefined();
    standaloneProductMenus.setAnswered(true);
    await expect(waiting).resolves.toBeUndefined();
  });

  it("refuses a third party's run when the answer doesn't come in time", async () => {
    vi.useFakeTimers();
    standaloneProductMenus.setAnswered(false);
    const waiting = whenActiveProductMenusAllowRun(true);
    const outcome = waiting?.then(
      () => "ran",
      (error: unknown) => (error instanceof Error ? error.message : "refused"),
    );
    vi.advanceTimersByTime(PRODUCT_MENUS_EXTENSION_WAIT_MS);
    await expect(outcome).resolves.toMatch(/has not arrived yet/);
  });
});
