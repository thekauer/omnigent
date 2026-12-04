// Extensions' commands in the Command Palette (menus plan MN4): which commands get a row, how
// it reads, its key and enablement; a disabled command's keybinding and palette run.
import { describe, expect, it, vi } from "vitest";
import { ContextKeyService } from "@/vscodeExtensions/contextKeys";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { KeybindingService } from "@/vscodeExtensions/keybindings";
import { titleSkeleton } from "./plainText";
import { MenuRegistry } from "./menuRegistry";
import {
  builtInPaletteLabels,
  contributedPaletteCommands,
  runnablePaletteCommand,
} from "./paletteContributions";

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

describe("validation fixes: palette provenance and look-alike labels", () => {
  it("shows the extension's name as the row's detail, and refuses a label reading like a built-in row's", () => {
    const menus = new MenuRegistry();
    menus.addExtension(
      "acme.tools",
      parseContributions("acme.tools", {
        commands: [
          { command: "acme.tools.run", title: "Run", category: "Acme" },
          { command: "acme.tools.open", title: "Open Settings (JSON)", category: "Preferences" },
        ],
      }).contributions,
    );
    const rows = contributedPaletteCommands(
      menus,
      () => undefined,
      undefined,
      () => true,
      {
        displayName: () => "Acme Tools",
        builtInLabels: new Set([titleSkeleton("Preferences: Open Settings (JSON)")]),
      },
    );
    expect(rows.map((row) => row.command)).toEqual(["acme.tools.run"]);
    expect(rows[0]).toMatchObject({ label: "Acme: Run", description: "Acme Tools" });
    // Without a name, the row shows the id (the provenance of menus).
    const bare = contributedPaletteCommands(
      menus,
      () => undefined,
      undefined,
      () => true,
      {
        displayName: () => undefined,
      },
    );
    expect(bare[0].description).toBe("acme.tools");
  });
});

describe("validation fixes: built-in labels from the palette's own rows", () => {
  it("refuses only a label reading like a built-in row the palette lists, and logs each refusal once", () => {
    const menus = new MenuRegistry();
    menus.addExtension(
      "omnigent.usage",
      parseContributions("omnigent.usage", {
        commands: [{ command: "omnigent.usage.open", title: "Usage" }],
      }).contributions,
      { builtIn: true },
    );
    menus.addExtension(
      "acme.tools",
      parseContributions("acme.tools", {
        commands: [
          { command: "acme.tools.usage", title: "Usage" },
          { command: "acme.tools.size", title: "Size" },
          { command: "acme.tools.mix", title: "Δelete" },
        ],
      }).contributions,
    );
    const lookup = () => undefined;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // The built-in's handler isn't registered: no row of its, so "Usage" is the third party's.
    const unlisted = builtInPaletteLabels(menus, lookup, () => false);
    const kept = contributedPaletteCommands(menus, lookup, undefined, () => true, {
      builtInLabels: unlisted,
    });
    expect(kept.map((row) => row.command)).toEqual(["acme.tools.usage", "acme.tools.size"]);
    // Listed (registered): the same label is refused, once, however often the rows are built.
    const listed = builtInPaletteLabels(
      menus,
      lookup,
      (command) => command === "omnigent.usage.open",
    );
    expect(listed.has(titleSkeleton("Usage"))).toBe(true);
    for (let index = 0; index < 2; index += 1) {
      const rows = contributedPaletteCommands(menus, lookup, undefined, () => true, {
        builtInLabels: listed,
      });
      expect(rows.map((row) => row.command)).toEqual(["acme.tools.size"]);
    }
    expect(
      warn.mock.calls.filter(([text]) => String(text).includes("acme.tools.usage")),
    ).toHaveLength(1);
    expect(
      warn.mock.calls.filter(([text]) => String(text).includes("acme.tools.mix")),
    ).toHaveLength(1);
    warn.mockRestore();
  });
});

describe('"omnigent.continuesInPalette"', () => {
  it("marks a row that runs with the palette still open, and warns on a non-boolean", () => {
    const { contributions, warnings } = parseContributions("acme.tools", {
      commands: [
        { command: "acme.tools.pick", title: "Pick", "omnigent.continuesInPalette": true },
        { command: "acme.tools.run", title: "Run" },
        { command: "acme.tools.bad", title: "Bad", "omnigent.continuesInPalette": 1 },
      ],
    });
    expect(warnings).toEqual([
      'contributes.commands[2]: "omnigent.continuesInPalette" must be a boolean; ignoring it',
    ]);
    const menus = new MenuRegistry();
    menus.addExtension("acme.tools", contributions);
    const rows = contributedPaletteCommands(menus, () => undefined);
    expect(rows.map((row) => [row.command, row.continuesInPalette ?? false])).toEqual([
      ["acme.tools.pick", true],
      ["acme.tools.run", false],
      ["acme.tools.bad", false],
    ]);
  });
});
