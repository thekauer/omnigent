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
  readonly order: ReadonlyMap<string, MenuOrderRule>;
}

export type MenuCustomizations = ReadonlyMap<string, MenuCustomization>;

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

/** Layers parsed values, later over earlier. */
function layer(values: readonly Layer[]): MenuCustomizations {
  const result = new Map<string, { hidden: MenuIdRule[]; order: Map<string, MenuOrderRule> }>();
  for (const { value, owner, replaces = false, product = false } of values) {
    const limit = owner === undefined ? {} : { owner };
    const parsed = parseMenuCustomizations(value, { capped: !product });
    // A product's hiding it got wrong never shows what it meant to hide: the menu hides all.
    const broken = new Set(
      product
        ? parsed.problems
            .filter((problem) => problem.severity === "error" && problem.path[1] !== "order")
            .map((problem) => problem.path[0] ?? "")
        : [],
    );
    if (broken.size > 0) {
      console.warn(
        `[omnigent-menus] the product's ${MENU_CUSTOMIZATIONS_SETTING} is malformed for ${[...broken].join(", ") || "every menu"}; hiding all of its entries`,
      );
    }
    for (const menuId of broken) {
      if (menuId !== "") parsed.menus.set(menuId, { ...parsed.menus.get(menuId), hidden: ["*"] });
    }
    for (const [menuId, menu] of parsed.menus) {
      const current = result.get(menuId) ?? { hidden: [], order: new Map() };
      if (menu.hidden) {
        const hidden = menu.hidden.map((pattern) => ({ pattern, ...limit }));
        current.hidden = replaces ? hidden : [...current.hidden, ...hidden];
      }
      for (const [id, group] of menu.order ?? []) current.order.set(id, { group, ...limit });
      result.set(menuId, current);
    }
  }
  return new Map(
    [...result].map(([menuId, menu]) => [
      menuId,
      Object.freeze({ hidden: Object.freeze(menu.hidden), order: menu.order }),
    ]),
  );
}

/** What applies now, from `service` (see the file's comment for the layering). */
export function readMenuCustomizations(
  service: ConfigurationService = configurationService,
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
  // Under a lock only the product's value applies; one it can't read keeps the user's and
  // the extensions' values out all the same (never fails open).
  if (service.isLocked(MENU_CUSTOMIZATIONS_SETTING)) {
    return inspection.lockedValue === undefined
      ? layer(product)
      : layer([{ value: inspection.lockedValue, product: true }]);
  }
  const user = inspection.memoryValue ?? inspection.userValue;
  return layer([
    ...defaults,
    ...product,
    ...(user === undefined ? [] : [{ value: user, replaces: true }]),
  ]);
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
  return (
    menu?.hidden.some(
      (rule) => applies(rule, extensionId) && matchesIdPattern(id, [rule.pattern]),
    ) ?? false
  );
}

/** The entry's `group@order` from the setting, if it moves the entry. */
export function customizedGroup(
  menu: MenuCustomization | undefined,
  id: string,
  extensionId: string,
): string | undefined {
  const rule = menu?.order.get(id);
  return rule && applies(rule, extensionId) ? rule.group : undefined;
}

/** A text that changes exactly when what the customizations apply changes. */
export function menuCustomizationsKey(customizations: MenuCustomizations): string {
  return JSON.stringify(
    [...customizations].map(([menuId, menu]) => [menuId, menu.hidden, [...menu.order]]),
  );
}
