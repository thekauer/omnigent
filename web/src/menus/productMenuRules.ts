// The product's menu rules (menus plan, "Product control") as the menus, palettes, keybindings and
// `executeCommand` read them. Plain functions over one mount's `ProductMenusConfig`, so each
// surface asks the policy of the mount it draws in. Fail closed: a closed menu hides everything but
// the recovery items; `hiddenCommands` refuse to run.
import { matchesIdPattern } from "@/workbench/productLayout";
import { RECOVERY_ENTRIES } from "./menuCustomizations";
import { PRODUCT_MENUS_ALL, type ProductMenusConfig } from "./productMenus";

/** Whether the product locks `menuId`: no user hiding or reordering there. */
export function productLocksMenu(product: ProductMenusConfig | undefined, menuId: string): boolean {
  const lock = product?.lock;
  if (lock === true) return true;
  return Array.isArray(lock) && matchesIdPattern(menuId, lock);
}

/**
 * Whether the product removes entry `id` (a command or submenu id, or a built-in item's key) of
 * `extensionId` from `menuId`: its `hidden` rules, or the menu being closed (the recovery items
 * stay in a closed menu).
 */
export function productHidesEntry(
  product: ProductMenusConfig | undefined,
  menuId: string,
  id: string,
): boolean {
  if (!product) return false;
  if (
    product.closed !== undefined &&
    matchesIdPattern(menuId, product.closed) &&
    !RECOVERY_ENTRIES.includes(id)
  ) {
    return true;
  }
  return (product.hidden ?? []).some((rule) => {
    const colon = rule.indexOf(":");
    return (
      colon >= 0 &&
      matchesIdPattern(menuId, [rule.slice(0, colon)]) &&
      matchesIdPattern(id, [rule.slice(colon + 1)])
    );
  });
}

/**
 * Whether `command` is gone everywhere: `hiddenCommands`, by id or pattern. Matched without case:
 * a product that writes `Omnigent.Session.Delete` hides `omnigent.session.delete` (the fail-closed
 * side: at worst a second id differing only by case is hidden too).
 */
export function productHidesCommand(
  product: ProductMenusConfig | undefined,
  command: string,
): boolean {
  if (command === "" || product?.hiddenCommands === undefined) return false;
  const name = command.toLowerCase();
  return product.hiddenCommands.some((pattern) => matchesIdPattern(name, [pattern.toLowerCase()]));
}

/** The product command that replaces built-in `command`, if any. */
export function productReplacementOf(
  product: ProductMenusConfig | undefined,
  command: string,
): string | undefined {
  const replace = product?.replace;
  return replace !== undefined && Object.hasOwn(replace, command) ? replace[command] : undefined;
}

/** Where a command runs: the command it runs instead, or why it doesn't run. */
export type ProductCommandRoute = { readonly command: string } | { readonly refused: string };

/**
 * Where `command` runs under the product's policy: refused when `hiddenCommands` removes it, the
 * replacement when `replace` names one (a replacement that `hiddenCommands` removes refuses too).
 */
export function routeProductCommand(
  product: ProductMenusConfig | undefined,
  command: string,
): ProductCommandRoute {
  if (productHidesCommand(product, command)) {
    return { refused: `'${command}' is hidden by the product` };
  }
  const target = productReplacementOf(product, command);
  if (target === undefined) return { command };
  // A chain (the target is hidden, or replaced again) refuses: one route, the final target runs.
  if (productHidesCommand(product, target) || productReplacementOf(product, target) !== undefined) {
    return {
      refused: `'${command}' is replaced by '${target}', which the product hides or replaces`,
    };
  }
  return { command: target };
}

/**
 * Whether `menuId` takes third-party extension `extensionId`'s entries: the menu's own
 * `contributions` filter and the `*` one, each deny first, then an allow list if it has one.
 */
export function productAllowsContribution(
  product: ProductMenusConfig | undefined,
  menuId: string,
  extensionId: string,
): boolean {
  for (const key of [menuId, PRODUCT_MENUS_ALL]) {
    const contributions = product?.contributions;
    if (contributions === undefined || !Object.hasOwn(contributions, key)) continue;
    const filter = contributions[key];
    if (matchesIdPattern(extensionId, filter.deny)) return false;
    if (filter.allow !== undefined && !matchesIdPattern(extensionId, filter.allow)) return false;
  }
  return true;
}
