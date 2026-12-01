// The host commands a recovery menu item runs (menus plan, "User hiding and order"): with a
// product's menu value that fails closed, every menu hides its entries but the recovery items
// (`RECOVERY_ENTRIES`), so these must be real commands. Each acts in the mount that runs it.

import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";
import { activeWorkbenchScope } from "./workbenchScope";
import { requestMountAction } from "./mountRequests";

export const OPEN_SETTINGS_COMMAND = "omnigent.openSettings";
/** Opens ⌘K; on `>` (commands only) where `omnigent.quickOpen.commandMode` is on. */
export const SHOW_COMMANDS_COMMAND = "workbench.action.showCommands";
/** Set while a product's menu value fails closed, so the recovery items show. */
export const MENU_RECOVERY_CONTEXT_KEY = "omnigent.menus.recovery";

/** Registers the recovery commands as built-ins; returns the removal. */
export function registerRecoveryCommands(commands: CommandRegistry): Disposable {
  const register = (id: string, action: "openSettings" | "showCommandPalette") =>
    commands.register(
      BUILT_IN_COMMAND_OWNER,
      id,
      () => requestMountAction(activeWorkbenchScope().id, action),
      { builtIn: true },
    );
  return Disposable.from(
    register(OPEN_SETTINGS_COMMAND, "openSettings"),
    register(SHOW_COMMANDS_COMMAND, "showCommandPalette"),
  );
}
