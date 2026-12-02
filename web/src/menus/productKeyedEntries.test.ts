import { describe, expect, it, vi } from "vitest";
import { ProductKeyedEntries } from "./productKeyedEntries";

const HIDDEN = { hiddenCommands: ["acme.tools.run"] };
const NONE = {};

describe("ProductKeyedEntries", () => {
  it("resolves the entries under each policy, once per policy config", () => {
    const store = new ProductKeyedEntries<string>((entry) => entry);
    const resolver = vi.fn((product: { readonly hiddenCommands?: readonly string[] }) =>
      product.hiddenCommands ? [] : ["acme.tools.run"],
    );
    store.setResolver(resolver);
    const first = store.snapshotFor(NONE);
    expect(first).toEqual(["acme.tools.run"]);
    expect(store.snapshotFor(NONE)).toBe(first);
    expect(store.snapshotFor(HIDDEN)).toEqual([]);
  });

  it("tells its listeners only when a refresh changes a list that was read", () => {
    const store = new ProductKeyedEntries<string>((entry) => entry);
    let current = ["one"];
    store.setResolver(() => current);
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    const before = store.snapshotFor(NONE);
    store.refresh();
    expect(listener).not.toHaveBeenCalled();
    expect(store.snapshotFor(NONE)).toBe(before);
    current = ["one", "two"];
    store.refresh();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.snapshotFor(NONE)).toEqual(["one", "two"]);
    stop();
  });

  it("gives the same entries for every policy when set statically", () => {
    const store = new ProductKeyedEntries<string>((entry) => entry);
    store.setResolver(() => ["shared"]);
    expect(store.snapshotFor(NONE)).toEqual(["shared"]);
    expect(store.snapshotFor(HIDDEN)).toEqual(["shared"]);
  });
});

describe("ProductKeyedEntries cache", () => {
  it("drops the oldest policies past its bound, and resolves them again when asked", () => {
    const store = new ProductKeyedEntries<string>((entry) => entry);
    const resolver = vi.fn(() => ["acme.tools.run"]);
    store.setResolver(resolver);
    const first = { hiddenCommands: ["acme.first"] };
    const firstEntries = store.snapshotFor(first);
    for (let index = 0; index < 40; index += 1) {
      store.snapshotFor({ hiddenCommands: [`acme.p${index}`] });
    }
    resolver.mockClear();
    // The first policy was dropped: asking again resolves it, with the same entries.
    expect(store.snapshotFor(first)).toEqual(firstEntries);
    expect(resolver).toHaveBeenCalledTimes(1);
  });
});
