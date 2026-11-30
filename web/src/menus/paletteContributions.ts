// Extensions' commands in the Command Palette (menus plan MN4, decision 9): every command a
// third party declares (and registered) gets a row (`Category: Title`, its icon, its key),
// unless the owner's
// `commandPalette` entries for it don't hold (`"when": "false"` hides it), the settings hide it
// (`workbench.menus.customizations` under `commandPalette`), or it declares
// `"omnigent.requiresArgs": true` (it needs a menu's args). A command whose `enablement`
// doesn't hold is listed but greyed. Built-in commands keep the palette's own rows.
import { isHiddenByCustomization } from "./menuCustomizations";
import { MenuIds } from "./menuItems";
import { type KeybindingSource, lookupPrimaryKeybinding } from "./keybindingLabels";
import type { MenuRegistry } from "./menuRegistry";

export interface ContributedPaletteCommand {
  readonly command: string;
  /** `Category: Title`, or the title. */
  readonly label: string;
  readonly title: string;
  readonly category: string | undefined;
  readonly icon: string | undefined;
  /** The key caps of its keybinding, or none. */
  readonly keys: readonly string[];
  /** False while its `enablement` doesn't hold. */
  readonly enabled: boolean;
  readonly extensionId: string;
}

/** Whether the owner's `commandPalette` entries let `command` show (none: always). */
function gateHolds(
  menus: MenuRegistry,
  command: string,
  extensionId: string,
  lookup: (key: string) => unknown,
): boolean {
  const gates = menus
    .entriesOf(MenuIds.commandPalette)
    .filter(
      (entry) =>
        entry.item.command === command &&
        entry.extensionId === extensionId &&
        menus.owns(extensionId, command),
    );
  return (
    gates.length === 0 ||
    gates.some((entry) => !entry.item.when || entry.item.when.evaluate(lookup))
  );
}

/** The palette's rows of extensions' commands now, in declaration order. */
export function contributedPaletteCommands(
  menus: MenuRegistry,
  lookup: (key: string) => unknown,
  keybindings?: KeybindingSource,
  /** Whether a handler is registered for a command: one without has no row. */
  isRegistered: (command: string) => boolean = () => true,
): ContributedPaletteCommand[] {
  const customization = menus.customizationOf(MenuIds.commandPalette);
  return menus
    .declaredCommands()
    .filter(
      (info) =>
        !info.builtIn &&
        info.requiresArgs !== true &&
        isRegistered(info.command) &&
        gateHolds(menus, info.command, info.extensionId, lookup) &&
        !isHiddenByCustomization(customization, info.command, info.extensionId),
    )
    .map((info) => ({
      command: info.command,
      label: info.category ? `${info.category}: ${info.title}` : info.title,
      title: info.title,
      category: info.category,
      icon: info.icon,
      keys: Object.freeze(lookupPrimaryKeybinding(info.command, lookup, keybindings)),
      enabled: !info.enablement || info.enablement.evaluate(lookup),
      extensionId: info.extensionId,
    }));
}

/** The row for `command` if the palette lists it now and it may run; none otherwise. */
export function runnablePaletteCommand(
  menus: MenuRegistry,
  lookup: (key: string) => unknown,
  command: string,
  isRegistered?: (command: string) => boolean,
): ContributedPaletteCommand | undefined {
  const row = contributedPaletteCommands(menus, lookup, undefined, isRegistered).find(
    (entry) => entry.command === command,
  );
  return row?.enabled ? row : undefined;
}
