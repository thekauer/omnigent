// Built-in workspace tab commands (menus plan MN9): `omnigent.workspace.<action>` take `{ tabId }`
// and run the action a tab's right-click menu offers for that tab, in the active mount. They are
// surface-only, as the session commands' rename is: the menu's rows are offered while the tab's
// menu is open, so a command for a tab whose menu is closed is refused.
import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";
import { activeWorkbenchScope } from "@/workbench/workbenchScope";
import { MountedSurfaces } from "@/workbench/mountedSurfaces";

export const WORKSPACE_COMMAND_PREFIX = "omnigent.workspace.";

/**
 * The tab menu's rows the commands run: the command's name, the row's id in the menu, and the
 * context key the menu's `when` reads (set from whether the row is in the tab's menu now).
 */
export const WORKSPACE_TAB_COMMANDS: readonly {
  readonly name: string;
  readonly row: string;
  readonly key: string;
}[] = Object.freeze([
  { name: "close", row: "close", key: "omnigent.tab.canClose" },
  { name: "closeOthers", row: "close-others", key: "omnigent.tab.canCloseOthers" },
  { name: "switchApp", row: "switch-app", key: "omnigent.tab.canSwitchApp" },
  { name: "openAsPane", row: "open-as-pane", key: "omnigent.tab.canOpenAsPane" },
  { name: "togglePin", row: "toggle-pin", key: "omnigent.tab.canTogglePin" },
  { name: "moveLeft", row: "move-left", key: "omnigent.tab.canMoveLeft" },
  { name: "moveRight", row: "move-right", key: "omnigent.tab.canMoveRight" },
  { name: "reopen", row: "reopen", key: "omnigent.tab.canReopen" },
]);

/** A row of a tab's menu: what it runs and whether it can run. */
export interface WorkspaceTabMenuRow {
  readonly id: string;
  readonly disabled: boolean;
  readonly onSelect: () => void;
}

const MAX_TAB_ID = 500;

/** The `{ tabId }` a tab command gets: its id, or a refusal. */
export function workspaceTabIdArg(command: string, args: unknown): string {
  const record =
    typeof args === "object" && args !== null && !Array.isArray(args)
      ? (args as Record<string, unknown>)
      : {};
  const tabId = record.tabId;
  if (typeof tabId !== "string" || tabId === "" || tabId.length > MAX_TAB_ID) {
    throw new TypeError(`${command} needs { tabId }`);
  }
  return tabId;
}

const tabMenus = new MountedSurfaces<readonly WorkspaceTabMenuRow[]>();

/** Offers `current`'s rows for `tabId` while the tab's menu drawn in `mount` is open; returns its removal. */
export function setWorkspaceTabMenu(
  tabId: string,
  mount: object,
  current: () => readonly WorkspaceTabMenuRow[],
): () => void {
  return tabMenus.register(tabId, mount, current);
}

/** Runs `name` on the tab in `args` from the active mount's open menu; refuses where none offers it. */
export function runWorkspaceTabCommand(command: string, name: string, args: unknown): void {
  const tabId = workspaceTabIdArg(command, args);
  const entry = WORKSPACE_TAB_COMMANDS.find((item) => item.name === name);
  if (!entry) throw new Error(`${command}: no such tab command`);
  for (const current of tabMenus.offering(tabId, activeWorkbenchScope())) {
    const row = current().find((item) => item.id === entry.row);
    if (!row) continue;
    if (row.disabled) throw new Error(`${command}: the tab can't do this now`);
    row.onSelect();
    return;
  }
  throw new Error(`${command}: the tab is not open here`);
}

/** Registers every `omnigent.workspace.<name>` tab command as a built-in command. */
export function registerWorkspaceTabCommands(commands: CommandRegistry): Disposable {
  return Disposable.from(
    ...WORKSPACE_TAB_COMMANDS.map(({ name }) =>
      commands.register(
        BUILT_IN_COMMAND_OWNER,
        `${WORKSPACE_COMMAND_PREFIX}${name}`,
        async (args) => runWorkspaceTabCommand(`${WORKSPACE_COMMAND_PREFIX}${name}`, name, args),
        { builtIn: true },
      ),
    ),
  );
}
