import { afterEach, describe, expect, it, vi } from "vitest";
import { getExtensionApi } from "./apiRegistry";
import { ExtensionHost } from "./host";
import { ExtensionQuickPicks } from "./quickPick";
import { hostServices } from "./testServices";

const flush = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

/** A host whose extension `pub.ext` may open a pick only while `gesture.active`. */
async function startHost(gesture = { active: true }) {
  const quickPicks = new ExtensionQuickPicks();
  const error = vi.fn();
  const host = new ExtensionHost({
    services: {
      ...hostServices(),
      quickPicks,
      env: { hasUserGesture: () => gesture.active, warn: vi.fn() },
    },
    importModule: () => Promise.resolve({ activate: () => {} }),
    console: { error, warn: vi.fn(), info: vi.fn() },
  });
  await host.start([
    { id: "pub.ext", version: "1.0.0", activationEvents: ["*"], entryUrl: "/ext.js" },
  ]);
  return { host, quickPicks, error };
}

afterEach(() => vi.restoreAllMocks());

describe("window.showQuickPick", () => {
  it("opens a pick named after the extension after a user gesture, and resolves the picked item", async () => {
    const { host, quickPicks } = await startHost();
    const api = getExtensionApi("pub.ext");
    const items = [{ label: "Alpha" }, { label: "Beta", description: "second" }];
    const picked = api.window.showQuickPick(items, { placeHolder: "Choose" });
    await flush();
    const open = quickPicks.getSnapshot();
    expect(open).toMatchObject({
      extensionId: "pub.ext",
      extensionName: "pub.ext",
      placeHolder: "Choose",
      matchOnDescription: false,
    });
    const entries = await open!.entries;
    expect(entries.map((entry) => entry.label)).toEqual(["Alpha", "Beta"]);
    quickPicks.close(items[1]);
    await expect(picked).resolves.toBe(items[1]);
    await host.dispose();
  });

  it("resolves undefined, and opens nothing, outside a user gesture", async () => {
    const gesture = { active: false };
    const { host, quickPicks, error } = await startHost(gesture);
    const api = getExtensionApi("pub.ext");
    await expect(api.window.showQuickPick([{ label: "x" }])).resolves.toBeUndefined();
    expect(quickPicks.getSnapshot()).toBeNull();
    expect(quickPicks.isRequested()).toBe(false);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("outside a user gesture"),
      undefined,
    );
    await host.dispose();
  });

  it("rejects input that is neither a list nor a promise of one", async () => {
    const { host } = await startHost();
    const api = getExtensionApi("pub.ext");
    await expect(api.window.showQuickPick("nope" as never)).rejects.toThrow(TypeError);
    await host.dispose();
  });

  it("takes a promise of the items, and resolves undefined when they fail", async () => {
    const { host, quickPicks, error } = await startHost();
    const api = getExtensionApi("pub.ext");
    const failed = api.window.showQuickPick(Promise.reject(new Error("offline")));
    await expect(failed).resolves.toBeUndefined();
    expect(quickPicks.getSnapshot()).toBeNull();
    expect(error).toHaveBeenCalledWith(expect.stringContaining("the items failed"), undefined);
    await host.dispose();
  });

  it("resolves undefined after the extension is deactivated", async () => {
    const { host, quickPicks } = await startHost();
    const api = getExtensionApi("pub.ext");
    await host.deactivate("pub.ext");
    await expect(api.window.showQuickPick([{ label: "x" }])).resolves.toBeUndefined();
    expect(quickPicks.isRequested()).toBe(false);
    await host.dispose();
  });
});
