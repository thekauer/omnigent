// Runs a composer item's command, or one of its rows', for the extension that set it, in the
// mount that drew it. Only the extension's own commands and built-in ones run from an item.

import { productHidesCommand } from "@/menus/productMenuRules";
import type { ItemCommand } from "./itemCommand";
import { activateWorkbenchScope, type WorkbenchScope } from "@/workbench/workbenchScope";
import { currentExtensionHost } from "./extensionHost";

/**
 * Whether `extensionId`'s item may run `command`: one the extension registered itself (in the
 * page or its Node entry), or a built-in command.
 */
export function composerItemMayRun(extensionId: string, command: string): boolean {
  const runtime = currentExtensionHost();
  if (!runtime) return false;
  return runtime.commands.ownerOf(command) === extensionId || runtime.commands.isBuiltIn(command);
}

/** The display name an item shows as its provenance: the extension's name, else its id. */
export function composerItemProvenance(extensionId: string): string {
  return currentExtensionHost()?.displayNameOf(extensionId) ?? extensionId;
}

export function runComposerItemCommand(
  scope: WorkbenchScope,
  extensionId: string,
  command: ItemCommand,
): void {
  const runtime = currentExtensionHost();
  if (!runtime || !composerItemMayRun(extensionId, command.command)) {
    console.warn(
      `[omnigent-extensions] ${extensionId}: composer item command ${command.command} is not its own or built in; not run`,
    );
    return;
  }
  activateWorkbenchScope(scope);
  if (
    !runtime.isCommandEnabled(command.command) ||
    productHidesCommand(scope.productMenus.get(), command.command)
  ) {
    return;
  }
  void runtime.commands
    .execute(command.command, [...command.arguments], () => {}, { extensionId })
    .catch((error: unknown) => console.error(`[composer-items] ${command.command} failed`, error));
}
