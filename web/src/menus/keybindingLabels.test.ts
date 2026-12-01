import { describe, expect, it, vi } from "vitest";
import { ContextKeyService } from "@/vscodeExtensions/contextKeys";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { KeybindingService } from "@/vscodeExtensions/keybindings";
import { ariaKeyShortcuts, chordLabelKeys, lookupPrimaryKeybinding } from "./keybindingLabels";

function keybindings(entries: unknown[]) {
  const service = new KeybindingService({
    contextKeys: new ContextKeyService(),
    executeCommand: vi.fn(() => Promise.resolve(undefined)),
    logError: vi.fn(),
    target: new EventTarget() as unknown as Window,
  });
  const { contributions, warnings } = parseContributions("acme.tools", { keybindings: entries });
  expect(warnings).toEqual([]);
  service.add("acme.tools", contributions.keybindings);
  return service;
}

const lookup =
  (keys: Record<string, unknown> = {}) =>
  (key: string) =>
    keys[key];

describe("keybinding labels", () => {
  it("draws a contributed chord with the app's modifier glyphs", () => {
    expect(chordLabelKeys("ctrl+alt+y", false)).toEqual(["Ctrl", "Alt", "Y"]);
    expect(chordLabelKeys("cmd+shift+y", true)).toEqual(["⌘", "⇧", "Y"]);
  });

  it("shows the first binding whose `when` holds, for this OS", () => {
    const service = keybindings([
      { command: "acme.tools.run", key: "ctrl+alt+y", when: "acme.tools.mode == a" },
      { command: "acme.tools.run", key: "ctrl+alt+j", mac: "cmd+alt+j" },
    ]);
    expect(lookupPrimaryKeybinding("acme.tools.run", lookup(), service, false)).toEqual([
      "Ctrl",
      "Alt",
      "J",
    ]);
    expect(lookupPrimaryKeybinding("acme.tools.run", lookup(), service, true)).toEqual([
      "⌘",
      "⌥",
      "J",
    ]);
    expect(
      lookupPrimaryKeybinding("acme.tools.run", lookup({ "acme.tools.mode": "a" }), service, false),
    ).toEqual(["Ctrl", "Alt", "Y"]);
    expect(lookupPrimaryKeybinding("acme.tools.other", lookup(), service, false)).toEqual([]);
  });

  it("never shows a chord a key press would run another command for", () => {
    const service = keybindings([
      { command: "acme.tools.first", key: "ctrl+alt+y" },
      { command: "acme.tools.second", key: "ctrl+alt+y" },
      { command: "acme.tools.second", key: "ctrl+alt+i", when: "acme.tools.never" },
    ]);
    expect(lookupPrimaryKeybinding("acme.tools.first", lookup(), service, false)).toEqual([
      "Ctrl",
      "Alt",
      "Y",
    ]);
    expect(lookupPrimaryKeybinding("acme.tools.second", lookup(), service, false)).toEqual([]);
  });

  it("names the keys as aria-keyshortcuts does", () => {
    expect(ariaKeyShortcuts(["Ctrl", "Alt", "Y"])).toBe("Control+Alt+Y");
    expect(ariaKeyShortcuts(["⌘", "⇧", "K"])).toBe("Meta+Shift+K");
    expect(ariaKeyShortcuts(["⌃", "⌥", "Y"])).toBe("Control+Alt+Y");
  });

  it("shows a built-in command's app shortcut", () => {
    expect(
      lookupPrimaryKeybinding(
        "workbench.action.showCommands",
        lookup(),
        undefined,
        true,
        () => true,
      ),
    ).toEqual(["⌘", "K"]);
  });
});

describe("validation fixes: chord labels follow dispatch", () => {
  it("labels cmd as Meta off macOS, as a key press dispatches it, and Ctrl as Ctrl", () => {
    expect(chordLabelKeys("cmd+alt+y", false)).toEqual(["Meta", "Alt", "Y"]);
    expect(chordLabelKeys("ctrl+cmd+y", false)).toEqual(["Meta", "Ctrl", "Y"]);
    expect(chordLabelKeys("ctrl+alt+y", false)).toEqual(["Ctrl", "Alt", "Y"]);
    expect(chordLabelKeys("cmd+alt+y", true)).toEqual(["⌘", "⌥", "Y"]);
  });

  it("shows the app's shortcut only for a command the host owns", () => {
    const hostOwned = (command: string) => command === "workbench.action.showCommands";
    expect(
      lookupPrimaryKeybinding(
        "workbench.action.showCommands",
        lookup(),
        undefined,
        false,
        hostOwned,
      ),
    ).toEqual(["Ctrl", "K"]);
    expect(
      lookupPrimaryKeybinding("workbench.action.showCommands", lookup(), undefined, false),
    ).toEqual([]);
  });
});
