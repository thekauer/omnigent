import { describe, expect, it } from "vitest";

import workspaceManifest from "@/builtinExtensions/omnigent.workspace/package.json";
import { resolveBuiltInMenu } from "@/menus/builtInMenuList";
import type { ProductMenusConfig } from "@/menus/productMenus";
import { WORKSPACE_TAB_COMMANDS, WORKSPACE_COMMAND_PREFIX } from "@/workbench/workspaceTabCommands";

const SOURCE = { extensionId: "omnigent.workspace", contributes: workspaceManifest.contributes };

function keysFor(shown: readonly string[]): Record<string, boolean> {
  return Object.fromEntries(
    WORKSPACE_TAB_COMMANDS.map((command) => [command.key, shown.includes(command.row)]),
  );
}

describe("the workspace tab menu's built-in items", () => {
  it("list close, close others, pin, move left and right, and reopen, in order", () => {
    const all = WORKSPACE_TAB_COMMANDS.map((command) => command.row);
    const items = resolveBuiltInMenu("editor/title/context", SOURCE, keysFor(all));
    expect(items.map((item) => item.id)).toEqual(
      WORKSPACE_TAB_COMMANDS.map((command) => `${WORKSPACE_COMMAND_PREFIX}${command.name}`),
    );
  });

  it("follow the tab's rows: no pin for a split shell, no reopen with nothing closed", () => {
    const rows = ["close", "close-others", "move-left", "move-right"];
    const ids = resolveBuiltInMenu("editor/title/context", SOURCE, keysFor(rows)).map(
      (item) => item.id,
    );
    expect(ids).toEqual([
      `${WORKSPACE_COMMAND_PREFIX}close`,
      `${WORKSPACE_COMMAND_PREFIX}closeOthers`,
      `${WORKSPACE_COMMAND_PREFIX}moveLeft`,
      `${WORKSPACE_COMMAND_PREFIX}moveRight`,
    ]);
  });

  it("are hidden by a product's hidden entry", () => {
    const all = WORKSPACE_TAB_COMMANDS.map((command) => command.row);
    const ids = resolveBuiltInMenu("editor/title/context", SOURCE, keysFor(all), {
      hidden: ["editor/title/context:omnigent.workspace.reopen"],
    } as ProductMenusConfig).map((item) => item.id);
    expect(ids).not.toContain(`${WORKSPACE_COMMAND_PREFIX}reopen`);
    expect(ids).toContain(`${WORKSPACE_COMMAND_PREFIX}close`);
  });
});
