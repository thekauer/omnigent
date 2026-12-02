// A built-in extension's menu list (menus plan MN5): the registry's resolved entries for one menu
// id. The built-in items are drawn by the place's own markup (`renderBuiltIn`), grouped with a
// separator where the group changes; the third-party entries follow after a separator, through
// the shared renderer, and run with the menu's args through `menuRunner`.
import { Fragment, type ReactNode, useSyncExternalStore } from "react";

import { showToast } from "@/components/ui/toast";
import { configurationService } from "@/configuration/configurationService";
import { useWorkbenchScope } from "@/workbench/workbenchScope";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { currentExtensionHost, onExtensionHostChange } from "@/vscodeExtensions/extensionHost";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";

import {
  customizationOfMenu,
  type MenuCustomization,
  menuCustomizationsKey,
  readMenuCustomizations,
} from "./menuCustomizations";
import { MenuRegistry, type ResolvedMenuItem } from "./menuRegistry";
import { productLocksMenu } from "./productMenuRules";
import { type ProductMenusConfig, useProductMenus } from "./productMenus";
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
 * settings' hides and order applied, the same as the runtime's: a product lock's value applies,
 * and a value the product can't read already fails closed to the recovery entries
 * (`readMenuCustomizations`).
 */
export function resolveBuiltInMenu(
  menuId: string,
  source: BuiltInMenuSource,
  keys: Readonly<Record<string, ContextKeyValue>>,
  product?: ProductMenusConfig,
): readonly ResolvedMenuItem[] {
  const runtime = currentExtensionHost();
  if (runtime) {
    return runtime.menus.resolve(menuId, {
      lookup: runtime.contextKeys.lookup(keys),
      product,
    });
  }
  const registry = builtInOnlyRegistry(source);
  const customizations = readMenuCustomizations(configurationService, {
    user: !productLocksMenu(product, menuId),
  });
  const key = menuCustomizationsKey(customizations);
  if (builtInOnlyKeys.get(source.extensionId) !== key) {
    builtInOnlyKeys.set(source.extensionId, key);
    registry.setCustomizations(customizations);
  }
  return registry.resolve(menuId, { lookup: (name: string) => keys[name], product });
}

/**
 * `menuId`'s settings hide and order under the product's policy: a menu the product locks reads
 * no user value, with or without an extension runtime (the registry's `customizationOf`).
 */
export function menuCustomizationUnder(
  menuId: string,
  product: ProductMenusConfig | undefined,
): MenuCustomization | undefined {
  const runtime = currentExtensionHost();
  if (runtime) return runtime.menus.customizationOf(menuId, product);
  const customizations = readMenuCustomizations(configurationService, {
    user: !productLocksMenu(product, menuId),
  });
  return customizationOfMenu(customizations, menuId);
}

/** The registry's version, followed across the runtime's start and disposal. */
function subscribeMenuRegistry(listener: () => void): () => void {
  let stopRegistry = () => {};
  const follow = () => {
    stopRegistry();
    const runtime = currentExtensionHost();
    stopRegistry = runtime ? runtime.menus.onDidChange(listener) : () => {};
    listener();
  };
  follow();
  const stopHost = onExtensionHostChange(follow);
  return () => {
    stopRegistry();
    stopHost();
  };
}

function menuRegistryVersion(): number {
  return currentExtensionHost()?.menus.getVersion() ?? 0;
}

/**
 * A surface that resolves its menu while it draws re-renders as the registry changes (a late
 * contribution, a settings change, the product's policy): call it in the component that resolves.
 */
export function useMenuRegistryVersion(): number {
  return useSyncExternalStore(subscribeMenuRegistry, menuRegistryVersion, menuRegistryVersion);
}

/**
 * The product menus policy of the mount being drawn (its entries resolve under it). The caller
 * re-renders as the registry changes, so a surface resolving under it follows late contributions.
 */
export function useMountProductMenus(): ProductMenusConfig {
  useMenuRegistryVersion();
  return useProductMenus(useWorkbenchScope().productMenus);
}

/**
 * The entries with their surface disabled (the composer while it is): each one disabled, and a
 * click on it runs nothing, as the host's own controls there are.
 */
export function disabledEntries(
  entries: readonly MenuViewEntry[],
  disabled: boolean,
): MenuViewEntry[] {
  if (!disabled) return [...entries];
  return entries.map((entry) => ({ ...entry, enabled: false, run: () => {} }));
}

/**
 * The third-party entries as the shared renderer draws them; each runs with `args`. `product` is
 * the policy of the mount that draws them: a click re-checks the entry under it (not the window's
 * active policy), so a mount's hides and replacements decide what runs there.
 */
export function thirdPartyEntries(
  menuId: string,
  items: readonly ResolvedMenuItem[],
  args: object,
  overrides: Readonly<Record<string, ContextKeyValue>>,
  product?: ProductMenusConfig,
): MenuViewEntry[] {
  const runtime = currentExtensionHost();
  return items.map((item) => ({
    id: item.id,
    title: item.title,
    icon: item.icon,
    toggled: item.toggled,
    enabled: item.enabled,
    // The `navigation` group is the built-ins': a third party's sits in its own group, as the
    // view title's overflow does (`~<extension>`), so it never shares a group with a built-in's.
    group: item.groupName === "navigation" ? `~${item.extensionId}` : item.groupName,
    provenance: item.extensionId,
    run: () => {
      if (!runtime) return;
      runMenuEntry(
        runtime.menus,
        { menuId, path: [item.id] },
        { lookup: runtime.contextKeys.lookup(overrides), product },
        args,
        (command, commandArgs, caller) =>
          runtime.commands.execute(command, commandArgs, () => {}, caller),
      ).catch((error: unknown) => {
        showToast(error instanceof Error ? error.message : String(error));
      });
    },
    ...(item.items
      ? { items: thirdPartyEntries(menuId, item.items, args, overrides, product) }
      : {}),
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
  // The mount's own policy: the entries' clicks re-check under the policy that drew them.
  const product = useMountProductMenus();
  // A built-in the product replaced draws in its place, as a third party's entry runs.
  const hostItems = items.filter((item) => item.builtIn || item.replacesBuiltIn === true);
  const contributed = items.filter((item) => !item.builtIn && item.replacesBuiltIn !== true);
  const rows = hostItems.map((item, index) => (
    <Fragment key={item.id}>
      {index > 0 && hostItems[index - 1]!.groupName !== item.groupName && <bundle.Separator />}
      {item.builtIn ? (
        renderBuiltIn(item)
      ) : (
        <MenuEntries
          entries={thirdPartyEntries(menuId, [item], args, overrides, product)}
          bundle={bundle}
          altHeld={altHeld}
        />
      )}
    </Fragment>
  ));
  if (contributed.length > 0) {
    rows.push(
      <Fragment key="contributed">
        <bundle.Separator />
        <MenuEntries
          entries={thirdPartyEntries(menuId, contributed, args, overrides, product)}
          bundle={bundle}
          altHeld={altHeld}
        />
      </Fragment>,
    );
  }
  return rows;
}
