// The user's menu hiding and order (menus plan MN3, decisions 7 and 20): the settings JSON key
// `workbench.menus.customizations`, `{ "<menu id>": { "hidden"?: [<id or * pattern>],
// "order"?: { "<id>": "group@order" } } }`, with no UI of its own. Layering per menu: the
// schema's default and every extension's `configurationDefaults` (a third party's naming only
// its own entries), the product's default (`product.settings`), then the user's value: a menu's
// `hidden` the user writes replaces the defaults' for that menu, its `order` overrides theirs
// id by id. Under a product lock of the key only the product's value applies.
import {
  type ConfigurationService,
  configurationService,
} from "@/configuration/configurationService";
import { matchesIdPattern } from "@/workbench/productLayout";

export const MENU_CUSTOMIZATIONS_SETTING = "workbench.menus.customizations";

/** Caps on what the setting holds, so a large value can't slow every menu. */
export const MAX_CUSTOMIZED_MENUS = 100;
export const MAX_CUSTOMIZED_IDS_PER_MENU = 200;

/** An id or `*` pattern, and the one extension whose entries it may name (any when unset). */
export interface MenuIdRule {
  readonly pattern: string;
  readonly owner?: string;
}

/** A new `group@order` for an entry, and the one extension whose entry it may move. */
export interface MenuOrderRule {
  readonly group: string;
  readonly owner?: string;
}

export interface MenuCustomization {
  readonly hidden: readonly MenuIdRule[];
  /** Per id: the trusted rule (no owner) and each extension's own rule for it, by owner. */
  readonly order: ReadonlyMap<string, readonly MenuOrderRule[]>;
  /** Entries hidden by a product's fail-closed rule that still draw: the host's recovery items. */
  readonly keep?: readonly string[];
}

/** The menus' customizations, by menu id; the entry under {@link ALL_MENUS} covers every menu. */
export type MenuCustomizations = ReadonlyMap<string, MenuCustomization>;

/** The key of the customization that applies to every menu (no menu id has it). */
export const ALL_MENUS = "*";

/**
 * The host's recovery items, which still draw when a product's value fails closed: the settings
 * stay openable to read why the menus are hidden.
 */
export const RECOVERY_ENTRIES: readonly string[] = ["omnigent.openSettings"];

export const NO_MENU_CUSTOMIZATIONS: MenuCustomizations = new Map();

/** A problem with the value, at its path under the key. */
export interface MenuCustomizationProblem {
  readonly path: readonly string[];
  readonly message: string;
  readonly severity: "error" | "warning";
}

/** A well-formed `group@order` (`navigation`, `1_more@2`): a name, then an optional number. */
export function isMenuGroupText(text: string): boolean {
  return /^[^@\s][^@]{0,63}(?:@-?\d{1,6}(?:\.\d{1,6})?)?$|^@-?\d{1,6}(?:\.\d{1,6})?$/.test(text);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

interface ParsedMenu {
  hidden?: string[];
  /** Each `hidden` pattern's index in the value's array. */
  hiddenAt?: number[];
  order?: Map<string, string>;
}

/** The value's well-formed parts and its problems; malformed parts are left out. */
export function parseMenuCustomizations(
  value: unknown,
  { capped = true }: { capped?: boolean } = {},
): {
  menus: Map<string, ParsedMenu>;
  problems: MenuCustomizationProblem[];
} {
  const menus = new Map<string, ParsedMenu>();
  const problems: MenuCustomizationProblem[] = [];
  if (value === undefined) return { menus, problems };
  if (!isRecord(value)) {
    problems.push({ path: [], message: "Expected an object of menu ids.", severity: "error" });
    return { menus, problems };
  }
  const menuCap = capped ? MAX_CUSTOMIZED_MENUS : Infinity;
  const idCap = capped ? MAX_CUSTOMIZED_IDS_PER_MENU : Infinity;
  const entries = Object.entries(value);
  if (entries.length > menuCap) {
    problems.push({
      path: [],
      message: `More than ${menuCap} menus: the rest don't apply.`,
      severity: "warning",
    });
  }
  for (const [menuId, raw] of entries.slice(0, menuCap)) {
    if (!isRecord(raw)) {
      problems.push({
        path: [menuId],
        message: 'Expected an object with "hidden" and "order".',
        severity: "error",
      });
      continue;
    }
    const menu: ParsedMenu = {};
    for (const key of Object.keys(raw)) {
      if (key !== "hidden" && key !== "order") {
        problems.push({
          path: [menuId, key],
          message: `Unknown property ${JSON.stringify(key)}: a menu takes "hidden" and "order".`,
          severity: "warning",
        });
      }
    }
    if (raw.hidden !== undefined) {
      if (!Array.isArray(raw.hidden)) {
        problems.push({
          path: [menuId, "hidden"],
          message: "Expected an array of ids or * patterns.",
          severity: "error",
        });
      } else {
        menu.hidden = [];
        menu.hiddenAt = [];
        if (raw.hidden.length > idCap) {
          problems.push({
            path: [menuId, "hidden"],
            message: `More than ${idCap} ids: the rest don't apply.`,
            severity: "warning",
          });
        }
        raw.hidden.slice(0, idCap).forEach((item: unknown, index) => {
          if (typeof item !== "string" || item === "") {
            problems.push({
              path: [menuId, "hidden", String(index)],
              message: "Expected an id or a * pattern.",
              severity: "error",
            });
          } else {
            menu.hidden!.push(item);
            menu.hiddenAt!.push(index);
          }
        });
      }
    }
    if (raw.order !== undefined) {
      if (!isRecord(raw.order)) {
        problems.push({
          path: [menuId, "order"],
          message: 'Expected an object of ids and "group@order" values.',
          severity: "error",
        });
      } else {
        menu.order = new Map();
        const order = Object.entries(raw.order);
        if (order.length > idCap) {
          problems.push({
            path: [menuId, "order"],
            message: `More than ${idCap} ids: the rest don't apply.`,
            severity: "warning",
          });
        }
        for (const [id, group] of order.slice(0, idCap)) {
          if (typeof group !== "string" || !isMenuGroupText(group)) {
            problems.push({
              path: [menuId, "order", id],
              message: `Expected "group@order" (such as "navigation@1" or "1_more"), not ${JSON.stringify(group)}.`,
              severity: "error",
            });
            continue;
          }
          menu.order.set(id, group);
        }
      }
    }
    menus.set(menuId, menu);
  }
  return { menus, problems };
}

/** One source of the value: the extension it is limited to, and whether it replaces `hidden`. */
interface Layer {
  readonly value: unknown;
  readonly owner?: string;
  /** A menu's `hidden` here replaces the earlier layers' (the product's, the user's). */
  readonly replaces?: boolean;
  /** The product's: uncapped, and a menu it gets wrong hides all of that menu (closed). */
  readonly product?: boolean;
}

/**
 * Layers parsed values, later over earlier. A product value it can't read fails closed: the menus
 * it names (every menu, for a value that isn't an object) hide all their entries but the host's
 * recovery items.
 */
function layer(values: readonly Layer[]): MenuCustomizations {
  const result = new Map<
    string,
    {
      hidden: MenuIdRule[];
      order: Map<string, MenuOrderRule[]>;
      keep?: readonly string[];
    }
  >();
  for (const { value, owner, replaces = false, product = false } of values) {
    const limit = owner === undefined ? {} : { owner };
    const parsed = parseMenuCustomizations(value, { capped: !product });
    const errors = product
      ? parsed.problems.filter(
          (problem) => problem.severity === "error" && problem.path[1] !== "order",
        )
      : [];
    // A malformed order rule of the product's is left out (no menu fails closed for it): say so.
    const droppedOrder = product
      ? parsed.problems
          .filter((problem) => problem.severity === "error" && problem.path[1] === "order")
          .map((problem) => problem.path.join("/"))
      : [];
    if (droppedOrder.length > 0) {
      console.warn(
        `[omnigent-menus] the product's ${MENU_CUSTOMIZATIONS_SETTING} has malformed order rules, ignoring them: ${droppedOrder.join(", ")}`,
      );
    }
    const wholeValue = errors.some((problem) => problem.path.length === 0);
    const broken = new Set(
      errors.map((problem) => problem.path[0] ?? "").filter((id) => id !== ""),
    );
    if (wholeValue || broken.size > 0) {
      const named = wholeValue ? "every menu" : [...broken].join(", ");
      console.warn(
        `[omnigent-menus] the product's ${MENU_CUSTOMIZATIONS_SETTING} is malformed for ${named}; hiding its entries except ${RECOVERY_ENTRIES.join(", ")}`,
      );
    }
    for (const menuId of broken) {
      parsed.menus.set(menuId, { ...parsed.menus.get(menuId), hidden: ["*"] });
    }
    if (wholeValue) parsed.menus.set(ALL_MENUS, { hidden: ["*"] });
    for (const [menuId, menu] of parsed.menus) {
      const current: {
        hidden: MenuIdRule[];
        order: Map<string, MenuOrderRule[]>;
        keep?: readonly string[];
      } = result.get(menuId) ?? { hidden: [], order: new Map() };
      if (menu.hidden) {
        const hidden = menu.hidden.map((pattern) => ({ pattern, ...limit }));
        current.hidden = replaces ? hidden : [...current.hidden, ...hidden];
      }
      for (const [id, group] of menu.order ?? []) {
        // Rules are kept per owner (none for trusted): a layer replaces only its own rule for an id.
        const others = (current.order.get(id) ?? []).filter((rule) => rule.owner !== owner);
        current.order.set(id, [...others, { group, ...limit }]);
      }
      if (product && (menuId === ALL_MENUS || broken.has(menuId))) {
        current.keep = RECOVERY_ENTRIES;
      }
      result.set(menuId, current);
    }
  }
  return new Map(
    [...result].map(([menuId, menu]) => [
      menuId,
      Object.freeze({
        hidden: Object.freeze(menu.hidden),
        order: menu.order,
        ...(menu.keep === undefined ? {} : { keep: menu.keep }),
      }),
    ]),
  );
}

/**
 * What applies now, from `service` (see the file's comment for the layering). `user: false` leaves
 * the user's own value out (what the schema, the extensions and the product set alone).
 */
export function readMenuCustomizations(
  service: ConfigurationService = configurationService,
  { user: includeUser = true }: { user?: boolean } = {},
): MenuCustomizations {
  const inspection = service.inspect(MENU_CUSTOMIZATIONS_SETTING);
  const registry = service.registry;
  const defaults: Layer[] = [
    { value: registry.getProperty(MENU_CUSTOMIZATIONS_SETTING)?.schema.default },
    ...registry
      .defaultContributions(MENU_CUSTOMIZATIONS_SETTING)
      .map((contribution) =>
        contribution.trusted
          ? { value: contribution.value }
          : { value: contribution.value, owner: contribution.source },
      ),
  ];
  const product: Layer[] =
    inspection.policyDefaultValue === undefined
      ? []
      : [{ value: inspection.policyDefaultValue, replaces: true, product: true }];
  // Under a lock only the product's value applies; a lock it can't read fails closed, as a
  // malformed value does (never fails open).
  if (service.isLocked(MENU_CUSTOMIZATIONS_SETTING)) {
    return layer([{ value: inspection.lockedValue ?? null, product: true }]);
  }
  const user = inspection.memoryValue ?? inspection.userValue;
  return layer([
    ...defaults,
    ...product,
    ...(!includeUser || user === undefined ? [] : [{ value: user, replaces: true }]),
  ]);
}

/**
 * `menuId`'s customization with the all-menus entry's rules merged in (the registry's view of a
 * menu): its hidden patterns, order rules and recovery entries, as the menu draws them.
 */
export function customizationOfMenu(
  customizations: MenuCustomizations,
  menuId: string,
): MenuCustomization | undefined {
  const menu = customizations.get(menuId);
  const all = customizations.get(ALL_MENUS);
  if (menu === undefined || all === undefined || menuId === ALL_MENUS) return menu ?? all;
  // The all-menus entry applies to every menu, alongside the menu's own.
  const order = new Map(menu.order);
  for (const [id, rules] of all.order) order.set(id, [...(order.get(id) ?? []), ...rules]);
  return {
    hidden: [...menu.hidden, ...all.hidden],
    order,
    keep: [...(menu.keep ?? []), ...(all.keep ?? [])],
  };
}

/** Whether a rule may name an entry of `extensionId`. */
function applies(rule: { owner?: string }, extensionId: string): boolean {
  return rule.owner === undefined || rule.owner === extensionId;
}

/** Whether the entry `id` of `extensionId` is hidden in `menu`. */
export function isHiddenByCustomization(
  menu: MenuCustomization | undefined,
  id: string,
  extensionId: string,
): boolean {
  if (menu?.keep?.includes(id)) return false;
  return (
    menu?.hidden.some(
      (rule) => applies(rule, extensionId) && matchesIdPattern(id, [rule.pattern]),
    ) ?? false
  );
}

/**
 * The entry's `group@order` from the setting, if it moves the entry: the trusted layers' rule
 * over the entry's own extension's rule (another extension's rule for it never applies).
 */
export function customizedGroup(
  menu: MenuCustomization | undefined,
  id: string,
  extensionId: string,
): string | undefined {
  const rules = menu?.order.get(id) ?? [];
  const trusted = rules.find((rule) => rule.owner === undefined);
  if (trusted) return trusted.group;
  return rules.find((rule) => rule.owner === extensionId)?.group;
}

/**
 * Whether the entry `id` of `extensionId` is hidden in `menuId`, by its own rules or the all-menus
 * entry's (the registry's rule for every menu).
 */
export function isHiddenInMenu(
  customizations: MenuCustomizations,
  menuId: string,
  id: string,
  extensionId: string,
): boolean {
  return (
    isHiddenByCustomization(customizations.get(menuId), id, extensionId) ||
    isHiddenByCustomization(customizations.get(ALL_MENUS), id, extensionId)
  );
}

/** A text that changes exactly when what the customizations apply changes. */
export function menuCustomizationsKey(customizations: MenuCustomizations): string {
  return JSON.stringify(
    [...customizations].map(([menuId, menu]) => [
      menuId,
      menu.hidden,
      [...menu.order],
      menu.keep ?? null,
    ]),
  );
}
