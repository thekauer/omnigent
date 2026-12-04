// The host commands that open Settings and the Command Palette: built-in commands an extension or
// a menu entry may name (the account menu's Settings item, the palette shortcut). Each acts in the
// mount that runs it.

import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";
import { activeWorkbenchScope } from "./workbenchScope";
import { requestMountAction } from "./mountRequests";

export const OPEN_SETTINGS_COMMAND = "omnigent.openSettings";
/** Opens ⌘K; on `>` (commands only) where `omnigent.quickOpen.commandMode` is on. */
export const SHOW_COMMANDS_COMMAND = "workbench.action.showCommands";

/** Registers the shell commands as built-ins; returns the removal. */
export function registerShellCommands(commands: CommandRegistry): Disposable {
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
