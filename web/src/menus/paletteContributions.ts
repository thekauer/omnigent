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
import {
  productAllowsContribution,
  productHidesCommand,
  productHidesEntry,
} from "./productMenuRules";
import type { ProductMenusConfig } from "./productMenus";
import type { MenuRegistry } from "./menuRegistry";
import { mixesScripts, titleSkeleton } from "./plainText";

/** What a palette needs beyond the registry: names for provenance and the built-in rows' labels. */
export interface ContributedPaletteOptions {
  /** The extension's sanitized display name, shown as the row's detail (decision 5). */
  readonly displayName?: (extensionId: string) => string | undefined;
  /** The labels of the palette's built-in rows: a third party's label reading like one is refused. */
  readonly builtInLabels?: ReadonlySet<string>;
  /** The product's menus policy of the palette's mount (the window's active mount's when unset). */
  readonly product?: ProductMenusConfig;
}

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
  /** The extension's name, as its provenance (the row's detail), or none. */
  readonly description?: string;
  /** `"omnigent.continuesInPalette": true`: it runs with ⌘K still open. */
  readonly continuesInPalette?: boolean;
}

/** The label a palette row shows for `info`: `Category: Title`, or the title. */
export function paletteLabelOf(info: { category?: string; title: string }): string {
  return info.category ? `${info.category}: ${info.title}` : info.title;
}

/**
 * The skeletons of the labels of the built-in commands the palette lists now (their handler is
 * registered, their gates hold); a third party's label reading like one of them is refused.
 */
export function builtInPaletteLabels(
  menus: MenuRegistry,
  lookup: (key: string) => unknown,
  isRegistered: (command: string) => boolean,
): Set<string> {
  const customization = menus.customizationOf(MenuIds.commandPalette);
  const labels = new Set<string>();
  for (const info of menus.declaredCommands()) {
    if (!info.builtIn || info.requiresArgs === true || !isRegistered(info.command)) continue;
    if (!gateHolds(menus, info.command, info.extensionId, lookup)) continue;
    if (isHiddenByCustomization(customization, info.command, info.extensionId)) continue;
    labels.add(titleSkeleton(paletteLabelOf(info)));
  }
  labels.delete("");
  return labels;
}

/** Refused rows already reported (a refresh doesn't repeat the warning). */
const reportedRefusals = new Set<string>();

function refuseRow(extensionId: string, command: string, label: string, reason: string): void {
  const report = `${extensionId}\n${command}`;
  if (reportedRefusals.has(report)) return;
  reportedRefusals.add(report);
  console.warn(
    `[omnigent-extensions] ${extensionId}: palette row "${label}" for ${command} ${reason}; not listing it`,
  );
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
  options: ContributedPaletteOptions = {},
): ContributedPaletteCommand[] {
  const product = options.product;
  const customization = menus.customizationOf(MenuIds.commandPalette, product);
  const builtInLabels = options.builtInLabels ?? new Set<string>();
  return (
    menus
      .declaredCommands()
      .filter(
        (info) =>
          !info.builtIn &&
          info.requiresArgs !== true &&
          isRegistered(info.command) &&
          gateHolds(menus, info.command, info.extensionId, lookup) &&
          !isHiddenByCustomization(customization, info.command, info.extensionId) &&
          // The product's rules for the palette: `hiddenCommands`, its hidden rules, and contributions.
          !productHidesCommand(product, info.command) &&
          !productHidesEntry(product, MenuIds.commandPalette, info.command) &&
          productAllowsContribution(product, MenuIds.commandPalette, info.extensionId),
      )
      .map((info) => ({
        command: info.command,
        label: paletteLabelOf(info),
        title: info.title,
        category: info.category,
        icon: info.icon,
        keys: Object.freeze(lookupPrimaryKeybinding(info.command, lookup, keybindings)),
        enabled: !info.enablement || info.enablement.evaluate(lookup),
        extensionId: info.extensionId,
        ...provenance(options, info.extensionId),
        ...(info.continuesInPalette === true ? { continuesInPalette: true } : {}),
      }))
      // A label that reads like a built-in row's, or mixes scripts, is refused (security rule 5).
      .filter((row) => {
        if (builtInLabels.has(titleSkeleton(row.label))) {
          refuseRow(row.extensionId, row.command, row.label, "reads like a built-in row's");
          return false;
        }
        if (mixesScripts(row.label)) {
          refuseRow(row.extensionId, row.command, row.label, "mixes scripts");
          return false;
        }
        return true;
      })
  );
}

function provenance(
  options: ContributedPaletteOptions,
  extensionId: string,
): { description?: string } {
  const name = options.displayName?.(extensionId) ?? extensionId;
  return name === "" ? {} : { description: name };
}

/** The row for `command` if the palette lists it now and it may run; none otherwise. */
export function runnablePaletteCommand(
  menus: MenuRegistry,
  lookup: (key: string) => unknown,
  command: string,
  isRegistered?: (command: string) => boolean,
  options?: ContributedPaletteOptions,
): ContributedPaletteCommand | undefined {
  const row = contributedPaletteCommands(menus, lookup, undefined, isRegistered, options).find(
    (entry) => entry.command === command,
  );
  return row?.enabled ? row : undefined;
}
