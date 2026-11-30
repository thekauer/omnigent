// Extensions' commands in the Command Palette (menus plan MN4): which commands get a row, how
// it reads, its key and enablement; a disabled command's keybinding and palette run.
import { describe, expect, it, vi } from "vitest";
import { ContextKeyService } from "@/vscodeExtensions/contextKeys";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { KeybindingService } from "@/vscodeExtensions/keybindings";
import { MenuRegistry } from "./menuRegistry";
import { contributedPaletteCommands, runnablePaletteCommand } from "./paletteContributions";

function setup() {
  const menus = new MenuRegistry();
  const contextKeys = new ContextKeyService();
  const target = new EventTarget() as unknown as Window;
  const executeCommand = vi.fn(() => Promise.resolve(undefined));
  const keybindings = new KeybindingService({
    contextKeys,
    executeCommand,
    logError: vi.fn(),
    isMac: false,
    target,
    isEnabled: (command) => menus.isEnabled(command, contextKeys.lookup()),
  });
  const add = (id: string, contributes: unknown, builtIn = false) => {
    const { contributions, warnings } = parseContributions(id, contributes, { builtIn });
    menus.addExtension(id, contributions, { builtIn });
    keybindings.add(id, contributions.keybindings);
    return warnings;
  };
  const warnings = add("acme.tools", {
    commands: [
      { command: "acme.tools.run", title: "Run", category: "Acme", icon: "check" },
      { command: "acme.tools.hidden", title: "Hidden" },
      { command: "acme.tools.gated", title: "Gated", enablement: "acme.tools.ready" },
      { command: "acme.tools.rowOnly", title: "Row only", "omnigent.requiresArgs": true },
      { command: "acme.tools.sometimes", title: "Sometimes" },
      { command: "acme.tools.bad", title: "Bad", "omnigent.requiresArgs": "yes" },
    ],
    keybindings: [
      { command: "acme.tools.run", key: "ctrl+alt+y" },
      { command: "acme.tools.gated", key: "ctrl+alt+i" },
    ],
    menus: {
      commandPalette: [
        { command: "acme.tools.hidden", when: "false" },
        { command: "acme.tools.sometimes", when: "acme.tools.mode == on" },
      ],
    },
  });
  // Another extension can't hide or show acme's commands in the palette.
  add("other.ext", {
    commands: [{ command: "other.ext.go", title: "Go" }],
    menus: {
      commandPalette: [{ command: "acme.tools.run", when: "false" }, { command: "other.ext.go" }],
    },
  });
  add(
    "omnigent.files",
    { commands: [{ command: "omnigent.files.refresh", title: "Refresh" }] },
    true,
  );
  const press = (code: string) => {
    const event = new KeyboardEvent("keydown", {
      code,
      ctrlKey: true,
      altKey: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { menus, contextKeys, keybindings, executeCommand, press, warnings };
}

describe("extensions' commands in the Command Palette", () => {
  it("lists third parties' commands as Category: Title, with icon and key; not built-ins'", () => {
    const { menus, contextKeys, keybindings, warnings } = setup();
    expect(warnings).toEqual([
      'contributes.commands[5]: "omnigent.requiresArgs" must be a boolean; ignoring it',
    ]);
    const rows = contributedPaletteCommands(menus, contextKeys.lookup(), keybindings);
    expect(rows.map((row) => row.command)).toEqual([
      "acme.tools.run",
      "acme.tools.gated",
      "acme.tools.bad",
      "other.ext.go",
    ]);
    expect(rows[0]).toMatchObject({
      label: "Acme: Run",
      icon: "check",
      keys: ["Ctrl", "Alt", "Y"],
    });
    expect(rows[1]).toMatchObject({ label: "Gated", enabled: false });
  });

  it("follows the owner's commandPalette when and the settings' hiding", () => {
    const { menus, contextKeys } = setup();
    contextKeys.set("acme.tools.mode", "on");
    const listed = () =>
      contributedPaletteCommands(menus, contextKeys.lookup()).map((row) => row.command);
    expect(listed()).toContain("acme.tools.sometimes");
    menus.setCustomizations(
      new Map([["commandPalette", { hidden: [{ pattern: "other.*" }], order: new Map() }]]),
    );
    expect(listed()).not.toContain("other.ext.go");
  });

  it("runs from neither the palette nor a key while its enablement doesn't hold", () => {
    const { menus, contextKeys, executeCommand, press } = setup();
    expect(runnablePaletteCommand(menus, contextKeys.lookup(), "acme.tools.gated")).toBeUndefined();
    expect(press("KeyI")).toBe(false);
    expect(executeCommand).not.toHaveBeenCalled();
    contextKeys.set("acme.tools.ready", true);
    expect(runnablePaletteCommand(menus, contextKeys.lookup(), "acme.tools.gated")).toBeDefined();
    expect(press("KeyI")).toBe(true);
    expect(executeCommand).toHaveBeenCalledWith("acme.tools.gated");
    expect(
      runnablePaletteCommand(menus, contextKeys.lookup(), "acme.tools.hidden"),
    ).toBeUndefined();
  });
});
