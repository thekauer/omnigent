// @vitest-environment node
// `workbench.action.selectTheme`, VS Code's "Preferences: Color Theme": shows the host's theme
// list as a ⌘K page in the active mount, refuses under the product's `hidePicker`, ignores a
// call while a theme picker is open, and has no palette row of its own.

import { afterEach, describe, expect, it } from "vitest";

import { BUILT_IN_EXTENSIONS } from "@/builtinExtensions";
import { builtInPaletteLabels } from "@/menus/paletteContributions";
import { MenuRegistry } from "@/menus/menuRegistry";
import { palettePageOf, usePalettePagesStore } from "@/shell/palettePages";
import { WorkspaceBridge } from "@/shell/workspaceBridge";
import { useThemePickerStore } from "@/store/themePicker";
import type { ThemeProductPolicy } from "@/theme/themeService";

import {
  BUILT_IN_COMMAND_OWNER,
  registerBuiltInCommands,
  SELECT_THEME_PICKER_COMMAND,
} from "./builtinCommands";
import { CommandRegistry } from "./commands";
import { ContextKeyService } from "./contextKeys";
import { parseContributions } from "./contributions";

function setup(policy: ThemeProductPolicy | null = null) {
  const commands = new CommandRegistry();
  registerBuiltInCommands(commands, {
    contextKeys: new ContextKeyService(),
    workspace: new WorkspaceBridge(),
    themes: { select: () => {}, getActive: () => null as never, getProductPolicy: () => policy },
  });
  return commands;
}

afterEach(() => {
  useThemePickerStore.setState({ open: false, mountId: null, replaced: false, requested: false });
  usePalettePagesStore.setState({ pages: {} });
});

describe(SELECT_THEME_PICKER_COMMAND, () => {
  it("is VS Code's id", () => {
    expect(SELECT_THEME_PICKER_COMMAND).toBe("workbench.action.selectTheme");
  });

  it("shows the theme page in the active mount's palette, for any caller", async () => {
    const commands = setup();
    expect(palettePageOf("window")).toBeNull();
    await commands.execute(SELECT_THEME_PICKER_COMMAND, [], () => {}, {
      extensionId: "acme.tools",
    });
    expect(palettePageOf("window")).toMatchObject({ page: "colorTheme" });
    // Not the standalone dialog.
    expect(useThemePickerStore.getState()).toMatchObject({ open: false, requested: false });
  });

  it("ignores a call while the page shows", async () => {
    const commands = setup();
    await commands.execute(SELECT_THEME_PICKER_COMMAND, [], () => {});
    const first = palettePageOf("window");
    await commands.execute(SELECT_THEME_PICKER_COMMAND, [], () => {});
    expect(palettePageOf("window")).toBe(first);
  });

  it("ignores a call while the standalone picker is open", async () => {
    const commands = setup();
    useThemePickerStore.setState({ open: true, mountId: "workbench-9" });
    await commands.execute(SELECT_THEME_PICKER_COMMAND, [], () => {});
    expect(palettePageOf("window")).toBeNull();
    expect(useThemePickerStore.getState()).toMatchObject({ open: true, mountId: "workbench-9" });
  });

  it("refuses where the product hides the picker", async () => {
    const commands = setup({ hidePicker: true });
    await expect(commands.execute(SELECT_THEME_PICKER_COMMAND, [], () => {})).rejects.toThrow(
      /hides the theme picker/,
    );
    expect(palettePageOf("window")).toBeNull();
  });

  it("refuses without a theme service", async () => {
    const commands = new CommandRegistry();
    registerBuiltInCommands(commands, {
      contextKeys: new ContextKeyService(),
      workspace: new WorkspaceBridge(),
    });
    await expect(commands.execute(SELECT_THEME_PICKER_COMMAND, [], () => {})).rejects.toThrow(
      /no theme service/,
    );
  });

  it("is a built-in no manifest declares, so it adds no palette row or built-in label", () => {
    const commands = setup();
    expect(commands.has(SELECT_THEME_PICKER_COMMAND)).toBe(true);
    const menus = new MenuRegistry();
    for (const { manifest } of BUILT_IN_EXTENSIONS) {
      const { publisher, name, contributes } = manifest as {
        publisher: string;
        name: string;
        contributes?: Record<string, unknown>;
      };
      const id = `${publisher}.${name}`;
      const { contributions } = parseContributions(id, contributes ?? {}, { builtIn: true });
      menus.addExtension(id, contributions, { builtIn: true });
    }
    expect(menus.declaredCommands().map((info) => info.command)).not.toContain(
      SELECT_THEME_PICKER_COMMAND,
    );
    const labels = builtInPaletteLabels(
      menus,
      () => undefined,
      (id) => commands.has(id),
    );
    expect([...labels].some((label) => /theme/i.test(label))).toBe(false);
    expect(BUILT_IN_COMMAND_OWNER).toBe("omnigent");
  });
});
