// A built-in extension's menu list (menus plan MN5): the registry's resolved entries for one menu
// id. The built-in items are drawn by the place's own markup (`renderBuiltIn`), grouped with a
// separator where the group changes; the third-party entries follow after a separator, through
// the shared renderer, and run with the menu's args through `menuRunner`.
import { Fragment, type ReactNode } from "react";

import { showToast } from "@/components/ui/toast";
import { configurationService } from "@/configuration/configurationService";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { currentExtensionHost } from "@/vscodeExtensions/extensionHost";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";

import {
  menuCustomizationsKey,
  MENU_CUSTOMIZATIONS_SETTING,
  readMenuCustomizations,
  RECOVERY_ENTRIES,
} from "./menuCustomizations";
import { MenuRegistry, type ResolvedMenuItem } from "./menuRegistry";
import { runMenuEntry } from "./menuRunner";
import { MENU_BUNDLES, MenuEntries, type MenuViewEntry, useAltKey } from "./MenuView";

/** A built-in extension's manifest `contributes` block, as its menus are read when no host runs. */
export interface BuiltInMenuSource {
  readonly extensionId: string;
  readonly contributes: unknown;
}

const builtInOnlyRegistries = new Map<string, MenuRegistry>();
/** The settings' customizations the built-in-only registries hold, by key, to skip a reset. */
const builtInOnlyKeys = new Map<string, string>();

/** The built-in items alone, for a surface drawn without the extension host (tests, early start). */
function builtInOnlyRegistry(source: BuiltInMenuSource): MenuRegistry {
  let registry = builtInOnlyRegistries.get(source.extensionId);
  if (registry === undefined) {
    const { contributions } = parseContributions(source.extensionId, source.contributes, {
      builtIn: true,
    });
    registry = new MenuRegistry();
    registry.addExtension(source.extensionId, contributions, { builtIn: true });
    builtInOnlyRegistries.set(source.extensionId, registry);
  }
  return registry;
}

/**
 * The entries of `menuId` for one surface, resolved under its context keys: built-in and
 * third-party. With no extension runtime (tests, early start) the built-in items draw with the
 * settings' hides and order applied. Under a product lock on `workbench.menus.customizations` the
 * product may hide anything, so only the recovery entries draw (never a fail-open).
 */
export function resolveBuiltInMenu(
  menuId: string,
  source: BuiltInMenuSource,
  keys: Readonly<Record<string, ContextKeyValue>>,
): readonly ResolvedMenuItem[] {
  const runtime = currentExtensionHost();
  if (runtime) {
    return runtime.menus.resolve(menuId, { lookup: runtime.contextKeys.lookup(keys) });
  }
  const registry = builtInOnlyRegistry(source);
  const customizations = readMenuCustomizations();
  const key = menuCustomizationsKey(customizations);
  if (builtInOnlyKeys.get(source.extensionId) !== key) {
    builtInOnlyKeys.set(source.extensionId, key);
    registry.setCustomizations(customizations);
  }
  const items = registry.resolve(menuId, { lookup: (name: string) => keys[name] });
  if (!configurationService.isLocked(MENU_CUSTOMIZATIONS_SETTING)) return items;
  return items.filter((item) => RECOVERY_ENTRIES.includes(item.command));
}

/** The third-party entries as the shared renderer draws them; each runs with `args`. */
function thirdPartyEntries(
  menuId: string,
  items: readonly ResolvedMenuItem[],
  args: object,
  overrides: Readonly<Record<string, ContextKeyValue>>,
): MenuViewEntry[] {
  const runtime = currentExtensionHost();
  return items.map((item) => ({
    id: item.id,
    title: item.title,
    icon: item.icon,
    toggled: item.toggled,
    enabled: item.enabled,
    group: item.groupName,
    provenance: item.extensionId,
    run: () => {
      if (!runtime) return;
      runMenuEntry(
        runtime.menus,
        { menuId, path: [item.id] },
        { lookup: runtime.contextKeys.lookup(overrides) },
        args,
        (command, commandArgs, caller) =>
          runtime.commands.execute(command, commandArgs, () => {}, caller),
      ).catch((error: unknown) => {
        showToast(error instanceof Error ? error.message : String(error));
      });
    },
    ...(item.items ? { items: thirdPartyEntries(menuId, item.items, args, overrides) } : {}),
  }));
}

/**
 * A menu's rows: the built-in items in their groups (a separator where the group changes,
 * `renderBuiltIn` drawing each one's markup), then the third-party entries after a separator.
 */
export function BuiltInMenuRows({
  menuId,
  items,
  args,
  overrides,
  family,
  renderBuiltIn,
}: {
  menuId: string;
  items: readonly ResolvedMenuItem[];
  /** The menu's args: a frozen copy goes to each third-party command. */
  args: object;
  overrides: Readonly<Record<string, ContextKeyValue>>;
  /** The Radix family the menu is drawn with. */
  family: "dropdown" | "context";
  /** The markup of a built-in item, by its id; the surface's own. */
  renderBuiltIn: (item: ResolvedMenuItem) => ReactNode;
}): ReactNode {
  const bundle = MENU_BUNDLES[family];
  const altHeld = useAltKey();
  const hostItems = items.filter((item) => item.builtIn);
  const contributed = items.filter((item) => !item.builtIn);
  const rows = hostItems.map((item, index) => (
    <Fragment key={item.id}>
      {index > 0 && hostItems[index - 1]!.groupName !== item.groupName && <bundle.Separator />}
      {renderBuiltIn(item)}
    </Fragment>
  ));
  if (contributed.length > 0) {
    rows.push(
      <Fragment key="contributed">
        <bundle.Separator />
        <MenuEntries
          entries={thirdPartyEntries(menuId, contributed, args, overrides)}
          bundle={bundle}
          altHeld={altHeld}
        />
      </Fragment>,
    );
  }
  return rows;
}
