import { afterEach, describe, expect, it, vi } from "vitest";

import {
  LAYOUT_SLOTS,
  LAYOUT_STATE_STORAGE_KEY,
  LEGACY_LAYOUT_STORAGE_KEYS,
  type LayoutStateChange,
  LayoutStateStore,
  embedLayoutScope,
  readLayoutStateText,
} from "./layoutState";

const stored = () =>
  JSON.parse(localStorage.getItem(LAYOUT_STATE_STORAGE_KEY) ?? "null") as unknown;

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("LayoutStateStore", () => {
  it("keeps an embed's state apart from the standalone app's, by its scope", () => {
    const store = new LayoutStateStore();
    store.set("slot", "standalone");
    const listener = vi.fn();
    store.subscribe(listener);
    store.setScope(embedLayoutScope("/ml/embed"));
    expect(listener).toHaveBeenCalledWith({});
    expect(store.get("slot")).toBeUndefined();
    store.set("slot", "embedded");
    expect(localStorage.getItem(`${LAYOUT_STATE_STORAGE_KEY}@embed:/ml/embed`)).toContain(
      "embedded",
    );
    // An embed doesn't take the standalone app's old keys.
    localStorage.setItem("omnigent:sidebar-view", JSON.stringify({ grouping: "status" }));
    expect(store.get(LAYOUT_SLOTS.conversationsView)).toBeUndefined();
    store.setScope("");
    expect(store.get("slot")).toBe("standalone");
    expect(embedLayoutScope(undefined)).toBe("embed:/");
  });

  it("prefers upstream's key over a copy an older build carried into the document", () => {
    localStorage.setItem(
      LAYOUT_STATE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        state: { [LAYOUT_SLOTS.conversationsView]: { grouping: "a" } },
      }),
    );
    localStorage.setItem("omnigent:sidebar-view", JSON.stringify({ grouping: "b" }));
    const store = new LayoutStateStore();
    expect(store.get(LAYOUT_SLOTS.conversationsView)).toEqual({ grouping: "b" });
    expect(localStorage.getItem("omnigent:sidebar-view")).not.toBeNull();
  });

  it("warns once when the state can't be stored and lasts for the window only", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    const store = new LayoutStateStore();
    store.set("a", 1);
    store.set("b", 2);
    expect(store.get("b")).toBe(2);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("can't be stored"));
  });

  it("treats a document of a non-integer or infinite version as corrupt, not newer", () => {
    for (const version of ["1e999", "1.5"]) {
      localStorage.setItem(LAYOUT_STATE_STORAGE_KEY, `{"version": ${version}, "state": {}}`);
      const store = new LayoutStateStore();
      store.set("slot", 1);
      expect(stored()).toEqual({ version: 1, state: { slot: 1 } });
    }
  });

  it("reads every upstream key as its slot, leaving the keys and writing no document", () => {
    const values: Record<string, unknown> = {
      "omnigent:panel-size-preferences": { sidebarWidthPx: 300 },
      "omnigent:sidebar-view": { grouping: "status" },
      "omnigent:collapsed-sidebar-sections": ["Shared"],
      "omnigent:expanded-project-sections": ["demo"],
      "omnigent:collapsed-session-families": ["conv_1"],
      "omnigent:default-workspace-panel": "open",
    };
    expect(Object.keys(values).sort()).toEqual(Object.keys(LEGACY_LAYOUT_STORAGE_KEYS).sort());
    for (const [key, value] of Object.entries(values)) {
      localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
    }
    const store = new LayoutStateStore();
    expect(store.get(LAYOUT_SLOTS.panelSizes)).toEqual({ sidebarWidthPx: 300 });
    expect(store.get(LAYOUT_SLOTS.conversationsView)).toEqual({ grouping: "status" });
    expect(store.get(LAYOUT_SLOTS.collapsedSections)).toEqual(["Shared"]);
    expect(store.get(LAYOUT_SLOTS.expandedProjects)).toEqual(["demo"]);
    expect(store.get(LAYOUT_SLOTS.collapsedFamilies)).toEqual(["conv_1"]);
    expect(store.get(LAYOUT_SLOTS.auxiliaryBarLastVisibility)).toBe("open");
    for (const key of Object.keys(values)) expect(localStorage.getItem(key)).not.toBeNull();
    expect(stored()).toBeNull();
  });

  it("keeps the window's values while storage refuses writes", () => {
    localStorage.setItem("omnigent:sidebar-view", JSON.stringify({ ordering: "created" }));
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    const store = new LayoutStateStore();
    expect(store.get(LAYOUT_SLOTS.conversationsView)).toEqual({ ordering: "created" });
    store.set(LAYOUT_SLOTS.sidebar, { visible: false });
    expect(store.get(LAYOUT_SLOTS.sidebar)).toEqual({ visible: false });
    setItem.mockRestore();
    store.set(LAYOUT_SLOTS.collapsedSections, []);
    expect(localStorage.getItem("omnigent:collapsed-sidebar-sections")).toBe("[]");
    expect(localStorage.getItem("omnigent:sidebar-view")).toBe('{"ordering":"created"}');
  });

  it("sets and removes a slot, and tells its listeners which", () => {
    const store = new LayoutStateStore();
    const changes: LayoutStateChange[] = [];
    store.subscribe((change) => changes.push(change));
    store.set(LAYOUT_SLOTS.sidebar, { visible: false });
    store.set(LAYOUT_SLOTS.sidebar, undefined);
    store.set(LAYOUT_SLOTS.sidebar, undefined);
    expect(store.get(LAYOUT_SLOTS.sidebar)).toBeUndefined();
    expect(changes).toEqual([
      { slots: ["workbench.parts.sidebar"] },
      { slots: ["workbench.parts.sidebar"] },
    ]);
    store.set(LAYOUT_SLOTS.panelSizes, { sidebarWidthPx: 1 });
    store.reset();
    expect(localStorage.getItem(LAYOUT_STATE_STORAGE_KEY)).toBeNull();
    expect(changes.at(-1)).toEqual({});
  });

  it("never overwrites a newer version's document", () => {
    const newer = JSON.stringify({ version: 2, state: { "a.b": 1 } });
    localStorage.setItem(LAYOUT_STATE_STORAGE_KEY, newer);
    const store = new LayoutStateStore();
    store.set(LAYOUT_SLOTS.sidebar, { visible: false });
    expect(store.get(LAYOUT_SLOTS.sidebar)).toEqual({ visible: false });
    expect(localStorage.getItem(LAYOUT_STATE_STORAGE_KEY)).toBe(newer);
  });

  it("reads an unreadable or other-version document as empty", () => {
    for (const raw of [null, "nope", "[]", '{"version":2,"state":{"a":1}}', '{"version":1}']) {
      expect(readLayoutStateText(raw)).toEqual({});
    }
    expect(readLayoutStateText('{"version":1,"state":{"a":1,"__proto__":2}}')).toEqual({ a: 1 });
  });
});

describe("an embed's workbench id", () => {
  it("keys its scope by the basename and the id, and the id alone keeps the old key", () => {
    expect(embedLayoutScope("/ml/embed", "first")).toBe("embed:/ml/embed#first");
    expect(embedLayoutScope("/ml/embed")).toBe("embed:/ml/embed");
    expect(embedLayoutScope(undefined, "solo")).toBe("embed:/#solo");
    expect(embedLayoutScope(undefined)).toBe("embed:/");
  });
});

describe("LayoutStateStore in memory", () => {
  it("keeps its values for the window and never reads or writes the key another holds", () => {
    const shared = new LayoutStateStore();
    shared.setScope("embed:/shared");
    shared.set("slot", "held by the first mount");
    const store = new LayoutStateStore();
    store.keepInMemory("memory:embed:/shared");
    expect(store.isMemoryOnly()).toBe(true);
    // Its reads don't see the other mount's document.
    expect(store.get("slot")).toBeUndefined();
    store.set("slot", "second");
    expect(store.get("slot")).toBe("second");
    store.set("other", 1);
    store.resetSlots(["other"]);
    expect(store.get("other")).toBeUndefined();
    expect(
      JSON.parse(localStorage.getItem(`${LAYOUT_STATE_STORAGE_KEY}@embed:/shared`) ?? "null"),
    ).toEqual({ version: 1, state: { slot: "held by the first mount" } });
    // Nothing was written under the memory scope's name either.
    expect(localStorage.getItem(`${LAYOUT_STATE_STORAGE_KEY}@memory:embed:/shared`)).toBeNull();
  });

  it("doesn't warn that storage refused it: the window keeps the values by design", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const store = new LayoutStateStore();
    store.keepInMemory("memory:embed:/x");
    store.set("slot", 1);
    expect(warn).not.toHaveBeenCalled();
  });

  it("returns to storage on setScope, and reset clears the memory only", () => {
    const store = new LayoutStateStore();
    store.setScope("embed:/held");
    store.set("slot", "stored");
    store.keepInMemory("memory:embed:/held");
    store.reset();
    // The held key's document is left alone.
    expect(localStorage.getItem(`${LAYOUT_STATE_STORAGE_KEY}@embed:/held`)).not.toBeNull();
    store.setScope("embed:/held");
    expect(store.isMemoryOnly()).toBe(false);
    expect(store.get("slot")).toBe("stored");
  });
});

describe("upstream's keys", () => {
  it("keep their slots, as upstream stored them, with no document for them", () => {
    const store = new LayoutStateStore();
    store.set(LAYOUT_SLOTS.collapsedSections, ["Archived"]);
    expect(localStorage.getItem("omnigent:collapsed-sidebar-sections")).toBe('["Archived"]');
    expect(localStorage.getItem(LAYOUT_STATE_STORAGE_KEY)).toBeNull();
    // A slot of the fork's own goes to the document.
    store.set(LAYOUT_SLOTS.activeViewContainer, "omnigent.inbox");
    expect(stored()).toEqual({
      version: 1,
      state: { [LAYOUT_SLOTS.activeViewContainer]: "omnigent.inbox" },
    });
  });

  it("move a slot an older build carried into the document back to its key on a write", () => {
    localStorage.setItem(
      LAYOUT_STATE_STORAGE_KEY,
      JSON.stringify({ version: 1, state: { [LAYOUT_SLOTS.expandedProjects]: ["web"] } }),
    );
    const store = new LayoutStateStore();
    expect(store.get(LAYOUT_SLOTS.expandedProjects)).toEqual(["web"]);
    store.set(LAYOUT_SLOTS.expandedProjects, ["web", "api"]);
    expect(localStorage.getItem("omnigent:expanded-project-sections")).toBe('["web","api"]');
    expect(stored()).toEqual({ version: 1, state: {} });
  });

  it("are shared with an embed that has no id of its own, as upstream shared them", () => {
    localStorage.setItem("omnigent:collapsed-sidebar-sections", JSON.stringify(["Archived"]));
    const embed = new LayoutStateStore();
    embed.setScope("embed:/ml/omnigent");
    embed.useSharedKeys();
    expect(embed.get(LAYOUT_SLOTS.collapsedSections)).toEqual(["Archived"]);
    embed.set(LAYOUT_SLOTS.collapsedSections, []);
    expect(localStorage.getItem("omnigent:collapsed-sidebar-sections")).toBe("[]");
    expect(localStorage.getItem(`${LAYOUT_STATE_STORAGE_KEY}@embed:/ml/omnigent`)).toBeNull();
  });
});
