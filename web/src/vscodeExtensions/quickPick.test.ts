import { describe, expect, it, vi } from "vitest";
import {
  checkQuickPickItems,
  ExtensionQuickPicks,
  MAX_QUICK_PICK_ITEMS,
  MAX_QUICK_PICK_LABEL_LENGTH,
  MAX_QUICK_PICK_TEXT_LENGTH,
  quickPickOptions,
} from "./quickPick";

describe("checkQuickPickItems", () => {
  it("keeps plain labels, descriptions, details and allowlisted icons", () => {
    const raw = {
      label: "  Open‮ file ",
      description: "src/app.ts",
      detail: "2 KB",
      iconPath: "file",
    };
    const [entry] = checkQuickPickItems([raw]);
    expect(entry).toMatchObject({
      value: raw,
      label: "Open file",
      description: "src/app.ts",
      detail: "2 KB",
      icon: "file",
      group: undefined,
    });
    expect(Object.isFrozen(entry)).toBe(true);
  });

  it("drops items without a usable label, and icons that are not allowed", () => {
    const warn = vi.fn();
    const entries = checkQuickPickItems(
      [{ label: "  " }, "text", null, { label: "Ok", iconPath: "javascript:alert(1)" }],
      warn,
    );
    expect(entries.map((entry) => [entry.label, entry.icon])).toEqual([["Ok", undefined]]);
    expect(warn).toHaveBeenCalledTimes(4);
  });

  it("caps labels at 200 and descriptions and details at 300 characters", () => {
    const [entry] = checkQuickPickItems([
      {
        label: "a".repeat(MAX_QUICK_PICK_LABEL_LENGTH + 10),
        description: "b".repeat(MAX_QUICK_PICK_TEXT_LENGTH + 10),
        detail: "c".repeat(MAX_QUICK_PICK_TEXT_LENGTH + 10),
      },
    ]);
    expect(Array.from(entry.label)).toHaveLength(MAX_QUICK_PICK_LABEL_LENGTH);
    expect(Array.from(entry.description ?? "")).toHaveLength(MAX_QUICK_PICK_TEXT_LENGTH);
    expect(Array.from(entry.detail ?? "")).toHaveLength(MAX_QUICK_PICK_TEXT_LENGTH);
  });

  it("caps the list at 1000 items, with a warning", () => {
    const warn = vi.fn();
    const items = Array.from({ length: MAX_QUICK_PICK_ITEMS + 5 }, (_, index) => ({
      label: `item ${index}`,
    }));
    expect(checkQuickPickItems(items, warn)).toHaveLength(MAX_QUICK_PICK_ITEMS);
    expect(warn).toHaveBeenCalledOnce();
  });

  it("heads the items after a separator with its label, and never keeps the separator", () => {
    const entries = checkQuickPickItems([
      { label: "first" },
      { kind: -1, label: "Recent" },
      { label: "second" },
      { kind: -1 },
      { label: "third" },
    ]);
    expect(entries.map((entry) => [entry.label, entry.group])).toEqual([
      ["first", undefined],
      ["second", "Recent"],
      ["third", undefined],
    ]);
  });

  it("refuses anything but an array", () => {
    expect(checkQuickPickItems("not a list")).toEqual([]);
  });
});

describe("quickPickOptions", () => {
  it("keeps plain titles and placeholders, and matching only when asked", () => {
    expect(
      quickPickOptions({ title: " Pick ", placeHolder: "Type…", matchOnDetail: true }),
    ).toEqual({
      title: "Pick",
      placeHolder: "Type…",
      matchOnDescription: false,
      matchOnDetail: true,
    });
    expect(quickPickOptions(undefined)).toMatchObject({
      title: undefined,
      matchOnDescription: false,
    });
  });
});

describe("ExtensionQuickPicks", () => {
  function request(entries = Promise.resolve(checkQuickPickItems([{ label: "a" }]))) {
    return {
      extensionId: "pub.ext",
      extensionName: "Pub",
      title: undefined,
      placeHolder: undefined,
      matchOnDescription: false,
      matchOnDetail: false,
      entries,
      scopeId: "window",
    };
  }

  it("resolves the picked value when closed with one, and undefined when closed without", async () => {
    const registry = new ExtensionQuickPicks();
    const picked = registry.open(request());
    expect(registry.getSnapshot()?.extensionName).toBe("Pub");
    registry.close({ label: "a" });
    await expect(picked).resolves.toEqual({ label: "a" });
    expect(registry.getSnapshot()).toBeNull();
    const cancelled = registry.open(request());
    registry.close(undefined);
    await expect(cancelled).resolves.toBeUndefined();
  });

  it("refuses a second pick while one is open, resolving it undefined", async () => {
    const registry = new ExtensionQuickPicks();
    const warn = vi.fn();
    const first = registry.open(request());
    const second = registry.open(request(), warn);
    await expect(second).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("another pick is open"));
    expect(registry.getSnapshot()?.id).toBe(1);
    registry.close("done");
    await expect(first).resolves.toBe("done");
  });

  it("closes with undefined when the items fail", async () => {
    const registry = new ExtensionQuickPicks();
    const warn = vi.fn();
    const failed = registry.open(request(Promise.reject(new Error("boom"))), warn);
    await expect(failed).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("the items failed"));
    expect(registry.getSnapshot()).toBeNull();
  });

  it("tells subscribers when a pick opens and closes, and that it was requested", () => {
    const registry = new ExtensionQuickPicks();
    const listener = vi.fn();
    registry.subscribe(listener);
    expect(registry.isRequested()).toBe(false);
    void registry.open(request());
    expect(registry.isRequested()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    registry.close(undefined);
    expect(listener).toHaveBeenCalledTimes(2);
    registry.close(undefined);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
