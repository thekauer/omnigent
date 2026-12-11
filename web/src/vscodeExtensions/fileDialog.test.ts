import { describe, expect, it, vi } from "vitest";
import { ExtensionPromptRegistry, type PromptRequest } from "./extensionPrompts";
import { matchesExtensions, openDialogOptions } from "./fileDialog";

describe("openDialogOptions", () => {
  it("defaults the session to the one on screen and drops a leading dot and case", () => {
    const warn = vi.fn();
    const checked = openDialogOptions(
      { filters: { extensions: [".JSON", "jsonl"] }, title: "Pick" },
      "sess-1",
      warn,
    );
    expect(checked).toEqual({ sessionId: "sess-1", title: "Pick", extensions: ["json", "jsonl"] });
    expect(warn).not.toHaveBeenCalled();
  });

  it("refuses a missing or malformed session, with a warning", () => {
    const warn = vi.fn();
    expect(openDialogOptions({}, undefined, warn)).toBeUndefined();
    expect(openDialogOptions({ sessionId: "bad id!" }, "sess-1", warn)).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("drops filter entries that are not file endings; a filter with none left refuses the dialog", () => {
    const warn = vi.fn();
    expect(
      openDialogOptions(
        { sessionId: "s", filters: { extensions: ["../x", "md"] } },
        undefined,
        warn,
      )?.extensions,
    ).toEqual(["md"]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(
      openDialogOptions({ sessionId: "s", filters: { extensions: [] } }, undefined),
    ).toBeUndefined();
    expect(
      openDialogOptions({ sessionId: "s", filters: { extensions: ["../x"] } }, undefined),
    ).toBeUndefined();
  });
});

describe("matchesExtensions", () => {
  it("matches a file ending, and lists every file without a filter", () => {
    expect(matchesExtensions("factory.JSONL", ["jsonl"])).toBe(true);
    expect(matchesExtensions("notes.md", ["json", "jsonl"])).toBe(false);
    expect(matchesExtensions(".json", ["json"])).toBe(false);
    expect(matchesExtensions("notes.md", undefined)).toBe(true);
  });
});

describe("ExtensionPromptRegistry", () => {
  type Request = PromptRequest & { label: string };
  const newRegistry = (now: () => number) => new ExtensionPromptRegistry<Request, string>(now);

  it("resolves the value closed with, and refuses a second prompt while one is open", async () => {
    const registry = newRegistry(() => 0);
    const first = registry.open({ scopeId: "w", label: "a" });
    const warn = vi.fn();
    expect(await registry.open({ scopeId: "w", label: "b" }, warn)).toBeUndefined();
    expect(warn).toHaveBeenCalledWith("a prompt is already open; this one is not shown");
    registry.close("picked");
    expect(await first).toBe("picked");
  });

  it("refuses the next prompt for 3 s after a dismissal", async () => {
    let clock = 10_000;
    const registry = newRegistry(() => clock);
    const first = registry.open({ scopeId: "w", label: "a" });
    registry.close(undefined);
    await first;
    clock += 2_000;
    expect(await registry.open({ scopeId: "w", label: "b" })).toBeUndefined();
    clock += 2_000;
    const later = registry.open({ scopeId: "w", label: "c" });
    expect(registry.getSnapshot()?.label).toBe("c");
    registry.close(undefined);
    await later;
  });
});
