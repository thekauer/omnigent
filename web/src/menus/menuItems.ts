// The menus' plain data (VS Code's `MenuRegistry` data side, menus plan MN1): the menu ids the
// host registers, and the generic parse of `contributes.menus` and `contributes.submenus` into
// checked entries. Only the host registers menu ids; an extension adds entries to them.
import { isRailViewIconName } from "@/shell/railViewIcons";
import { parseWhen, type WhenClause } from "@/vscodeExtensions/when";
import { plainText, plainTitle } from "./plainText";

/** How a menu draws: a toolbar (inline `navigation`, the rest in "..."), or a list. */
export type MenuKind = "toolbar" | "list";

export interface MenuDescriptor {
  readonly id: string;
  readonly kind: MenuKind;
  /** The context keys the surface sets for its entries' `when` (documented per menu). */
  readonly contextKeys: readonly string[];
  /** Whether entries may open a `contributes.submenus` submenu. */
  readonly submenus: boolean;
  /** Built-in extensions may put host-drawn items (`builtInItem`) here. */
  readonly builtInItems?: boolean;
  /** What the menu is, for the settings JSON's hover (markdown). */
  readonly description?: string;
}

/** The title bar's menus, one per region (layout plan L7). */
export const TITLE_BAR_MENUS = Object.freeze({
  "titleBar/left": "left",
  "titleBar/center": "center",
  "titleBar/right": "right",
} as const);

export type TitleBarRegion = (typeof TITLE_BAR_MENUS)[keyof typeof TITLE_BAR_MENUS];

/** The title bar items the host draws for built-in extensions' `builtInItem` entries. */
export const TITLE_BAR_ITEM_KINDS = Object.freeze([
  /** The theme's brand logo and the app's name. */
  "brand",
  /** VS Code's command center: opens the command palette. */
  "commandCenter",
  /** VS Code's layout controls: toggle the side bars. */
  "layoutControls",
  /** The profile (Accounts) and Settings (Manage). */
  "account",
] as const);

export type TitleBarItemKind = (typeof TITLE_BAR_ITEM_KINDS)[number];

export const MenuIds = Object.freeze({
  commandPalette: "commandPalette",
  viewTitle: "view/title",
  viewContainerTitle: "viewContainer/title",
  sidebarNavigation: "sidebar/navigation",
  titleBarLeft: "titleBar/left",
  titleBarCenter: "titleBar/center",
  titleBarRight: "titleBar/right",
});

const descriptors = new Map<string, MenuDescriptor>();

/** Registers a menu id (host only); returns its removal. */
export function registerMenu(descriptor: MenuDescriptor): () => void {
  if (descriptors.has(descriptor.id)) throw new Error(`menu '${descriptor.id}' already exists`);
  const frozen = Object.freeze({
    ...descriptor,
    contextKeys: Object.freeze([...descriptor.contextKeys]),
  });
  descriptors.set(descriptor.id, frozen);
  return () => {
    if (descriptors.get(descriptor.id) === frozen) descriptors.delete(descriptor.id);
  };
}

/** Every registered menu, in registration order. */
export function registeredMenus(): readonly MenuDescriptor[] {
  return [...descriptors.values()];
}

/** The descriptor of a registered menu id, if the host registered it. */
export function menuDescriptor(id: string): MenuDescriptor | undefined {
  return descriptors.get(id);
}

registerMenu({
  id: MenuIds.viewTitle,
  kind: "toolbar",
  contextKeys: ["view"],
  submenus: true,
  description:
    'The title bars of views (Files, Changes, Agents, extension views): `navigation` buttons, the rest in the "..." menu. Context key `view`.',
});
registerMenu({
  id: MenuIds.viewContainerTitle,
  kind: "toolbar",
  contextKeys: ["viewContainer"],
  submenus: false,
  description:
    "The title bars of view containers (the side bar's header, the right panel's controls). Context key `viewContainer`.",
});
registerMenu({
  id: MenuIds.commandPalette,
  kind: "list",
  contextKeys: [],
  submenus: false,
  description:
    "The Command Palette's rows of extensions' commands: an entry's `when` gates its command there (`\"false\"` hides it).",
});
registerMenu({
  id: MenuIds.sidebarNavigation,
  kind: "list",
  contextKeys: [],
  submenus: false,
  description: "The side bar's navigation rows.",
});
for (const [id, region] of Object.entries(TITLE_BAR_MENUS)) {
  registerMenu({
    id,
    kind: "toolbar",
    contextKeys: [],
    submenus: false,
    builtInItems: true,
    description: `The title bar's ${region} region (\`window.titleBar.visible\`).`,
  });
}

/** Menu entries the host draws itself: the filter's fields toggle and the Open In menu. */
export const TOGGLE_FILTER_FIELDS_COMMAND = "omnigent.toggleFilterFields";
export const OPEN_IN_SUBMENU = "omnigent.openIn";

export type MenuItemTone = "warning" | "destructive";

export interface MenuItemContribution {
  /** The command the entry runs; empty for a submenu entry or a built-in item. */
  readonly command: string;
  /** Set for an entry that opens a submenu (`contributes.submenus`). */
  readonly submenu?: string;
  /** VS Code's `alt`: the command shown, and run, while Alt is held. */
  readonly alt?: string;
  readonly when: WhenClause | undefined;
  /** VS Code's `group`, with an optional `@order`. */
  readonly group: string | undefined;
  /** Omnigent: the button's tooltip instead of the command title. */
  readonly tooltip?: string;
  /** Omnigent: the warning color; `destructive` is for built-in extensions. */
  readonly tone?: MenuItemTone;
  /** A built-in extension's title bar item the host draws itself (`TITLE_BAR_ITEM_KINDS`). */
  readonly builtInItem?: TitleBarItemKind;
}

export interface SubmenuContribution {
  readonly id: string;
  readonly label: string;
  readonly icon: string | undefined;
  readonly tooltip: string | undefined;
  readonly items: readonly MenuItemContribution[];
}

/** Security rule 7's caps. */
export const MAX_ENTRIES_PER_EXTENSION_MENU = 20;
export const MAX_ENTRIES_PER_MENU = 200;
export const MAX_SUBMENUS_PER_EXTENSION = 10;
/** A menu, its submenu, and theirs. */
export const MAX_SUBMENU_DEPTH = 3;
export const MAX_MENU_TITLE_LENGTH = 80;
export const MAX_MENU_TOOLTIP_LENGTH = 200;

/** `group@order` split: VS Code's group name and its order (0 when absent). */
export function parseMenuGroup(group: string | undefined): { name: string; order: number } {
  const text = group ?? "";
  const at = text.lastIndexOf("@");
  if (at === -1) return { name: text, order: 0 };
  const order = Number(text.slice(at + 1));
  return { name: text.slice(0, at), order: Number.isFinite(order) ? order : 0 };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function whenOf(value: unknown, where: string, warnings: string[]): WhenClause | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    warnings.push(`${where}: "when" must be a string`);
    return parseWhen("false");
  }
  try {
    return parseWhen(value);
  } catch (error) {
    warnings.push(`${where}: invalid when clause ${JSON.stringify(value)} (${String(error)})`);
    // An invalid clause never holds, as in VS Code.
    return parseWhen("false");
  }
}

function iconOf(value: unknown, where: string, warnings: string[]): string | undefined {
  if (value === undefined) return undefined;
  if (isRailViewIconName(value)) return value;
  warnings.push(`${where}: unknown icon ${JSON.stringify(value)}; using the default`);
  return undefined;
}

export interface ParseMenusOptions {
  readonly builtIn: boolean;
}

function menuItemOf(
  entry: unknown,
  where: string,
  warnings: string[],
  builtInItems: boolean,
  builtIn: boolean,
): MenuItemContribution | undefined {
  if (!isRecord(entry)) {
    warnings.push(`${where} must be an object`);
    return undefined;
  }
  let builtInItem: TitleBarItemKind | undefined;
  if (entry.builtInItem !== undefined) {
    if (!builtInItems) {
      warnings.push(
        `${where}: "builtInItem" is for built-in extensions' title bar items; ignoring it`,
      );
    } else if (TITLE_BAR_ITEM_KINDS.includes(entry.builtInItem as TitleBarItemKind)) {
      builtInItem = entry.builtInItem as TitleBarItemKind;
    } else {
      warnings.push(`${where}: unknown "builtInItem" ${JSON.stringify(entry.builtInItem)}`);
      return undefined;
    }
  }
  const command = typeof entry.command === "string" ? entry.command : "";
  const submenu = typeof entry.submenu === "string" && entry.submenu !== "" ? entry.submenu : "";
  if (command === "" && submenu === "" && builtInItem === undefined) {
    warnings.push(`${where}: "command" must be a non-empty string`);
    return undefined;
  }
  if (entry.group !== undefined && typeof entry.group !== "string") {
    warnings.push(`${where}: "group" must be a string`);
    return undefined;
  }
  let tone: MenuItemTone | undefined;
  if (entry.tone === "warning") tone = "warning";
  else if (entry.tone === "destructive" && builtIn) tone = "destructive";
  else if (entry.tone !== undefined)
    warnings.push(`${where}: "tone" must be "warning"; ignoring it`);
  let alt: string | undefined;
  if (entry.alt !== undefined) {
    if (typeof entry.alt !== "string" || entry.alt === "" || submenu !== "") {
      warnings.push(`${where}: "alt" must be a command id beside "command"; ignoring it`);
    } else {
      alt = entry.alt;
    }
  }
  const tooltip = plainText(entry.tooltip, MAX_MENU_TOOLTIP_LENGTH);
  return Object.freeze({
    command: submenu === "" ? command : "",
    ...(submenu === "" ? {} : { submenu }),
    ...(alt === undefined ? {} : { alt }),
    when: whenOf(entry.when, where, warnings),
    group: entry.group as string | undefined,
    ...(tooltip === undefined ? {} : { tooltip }),
    ...(tone === undefined ? {} : { tone }),
    ...(builtInItem === undefined ? {} : { builtInItem }),
  });
}

/** `contributes.submenus`: `[{ id, label, icon?, tooltip? }]`; their entries come from `menus`. */
export function parseSubmenus(
  extensionId: string,
  raw: unknown,
  options: ParseMenusOptions,
  warnings: string[],
): SubmenuContribution[] {
  const submenus: SubmenuContribution[] = [];
  if (raw === undefined) return submenus;
  if (!Array.isArray(raw)) {
    warnings.push('"contributes.submenus" must be an array');
    return submenus;
  }
  raw.forEach((entry: unknown, index) => {
    const where = `contributes.submenus[${index}]`;
    if (!isRecord(entry) || typeof entry.id !== "string" || entry.id === "") {
      warnings.push(`${where}: "id" must be a non-empty string`);
      return;
    }
    // An extension's submenu ids are its own, so one can't fill another's.
    if (!options.builtIn && !entry.id.startsWith(`${extensionId}.`)) {
      warnings.push(`${where}: submenu id "${entry.id}" must start with "${extensionId}."`);
      return;
    }
    if (submenus.some((submenu) => submenu.id === entry.id)) {
      warnings.push(`${where}: duplicate submenu id "${entry.id}"`);
      return;
    }
    const label = plainTitle(entry.label, MAX_MENU_TITLE_LENGTH);
    if (label === undefined) {
      warnings.push(`${where}: "label" must be a non-empty string`);
      return;
    }
    if (!options.builtIn && submenus.length >= MAX_SUBMENUS_PER_EXTENSION) {
      warnings.push(`${where}: more than ${MAX_SUBMENUS_PER_EXTENSION} submenus; ignoring it`);
      return;
    }
    submenus.push({
      id: entry.id,
      label,
      icon: iconOf(entry.icon, where, warnings),
      tooltip: plainText(entry.tooltip, MAX_MENU_TOOLTIP_LENGTH),
      items: [],
    });
  });
  return submenus;
}

export interface ParsedMenus {
  /** Entries per registered menu id, in declaration order. */
  readonly menus: Readonly<Record<string, readonly MenuItemContribution[]>>;
  /** The submenus with their entries. */
  readonly submenus: readonly SubmenuContribution[];
}

/**
 * `contributes.menus` (any host-registered menu id, or one of the extension's own submenus)
 * into checked entries: unknown ids and malformed entries warn and are left out, at most
 * {@link MAX_ENTRIES_PER_EXTENSION_MENU} entries per menu, submenus to
 * {@link MAX_SUBMENU_DEPTH} levels and only where the menu takes them.
 */
export function parseMenus(
  raw: unknown,
  submenus: readonly SubmenuContribution[],
  options: ParseMenusOptions,
  warnings: string[],
): ParsedMenus {
  const menus: Record<string, MenuItemContribution[]> = {};
  const submenuItems = new Map<string, MenuItemContribution[]>();
  if (raw !== undefined && !isRecord(raw)) {
    warnings.push('"contributes.menus" must be an object');
  } else if (raw !== undefined) {
    for (const [menu, entries] of Object.entries(raw)) {
      const descriptor = menuDescriptor(menu);
      const ownSubmenu = submenus.some((submenu) => submenu.id === menu);
      if (!descriptor && !ownSubmenu) {
        warnings.push(`contributes.menus: menu "${menu}" is not supported yet; ignoring it`);
        continue;
      }
      if (!Array.isArray(entries)) {
        warnings.push(`contributes.menus["${menu}"] must be an array`);
        continue;
      }
      const max = options.builtIn ? MAX_ENTRIES_PER_MENU : MAX_ENTRIES_PER_EXTENSION_MENU;
      if (entries.length > max) {
        warnings.push(`contributes.menus["${menu}"]: more than ${max} entries; ignoring the rest`);
      }
      const items: MenuItemContribution[] = [];
      entries.slice(0, max).forEach((entry: unknown, index) => {
        const where = `contributes.menus["${menu}"][${index}]`;
        const item = menuItemOf(
          entry,
          where,
          warnings,
          options.builtIn && descriptor?.builtInItems === true,
          options.builtIn,
        );
        if (!item) return;
        // The host draws these entries itself (the Open In menu, the filter's fields toggle).
        if (
          !options.builtIn &&
          (item.submenu === OPEN_IN_SUBMENU || item.command === TOGGLE_FILTER_FIELDS_COMMAND)
        ) {
          warnings.push(
            `${where}: ${item.submenu ?? item.command} is for built-in extensions; ignoring it`,
          );
          return;
        }
        if (item.submenu !== undefined) {
          const allowed = ownSubmenu || descriptor?.submenus === true;
          if (!allowed) {
            warnings.push(`${where}: nested submenus are not supported`);
            return;
          }
          if (
            item.submenu !== OPEN_IN_SUBMENU &&
            !submenus.some((submenu) => submenu.id === item.submenu)
          ) {
            warnings.push(`${where}: unknown submenu ${JSON.stringify(item.submenu)}`);
            return;
          }
        }
        items.push(item);
      });
      if (ownSubmenu) submenuItems.set(menu, items);
      else menus[menu] = items;
    }
  }
  // A menu is level 1, a submenu it opens level 2, and so on to MAX_SUBMENU_DEPTH: an entry
  // that would open a level past it, or open a submenu that encloses it, is left out.
  const heights = new Map<string, number>();
  const prune = (id: string, path: readonly string[]): number => {
    const known = heights.get(id);
    if (known !== undefined) return known;
    const kept = (submenuItems.get(id) ?? []).filter((item) => {
      if (item.submenu === undefined || !submenuItems.has(item.submenu)) return true;
      if (path.includes(item.submenu) || item.submenu === id) {
        warnings.push(
          `contributes.menus["${id}"]: submenu "${item.submenu}" opens itself; ignoring it`,
        );
        return false;
      }
      // A submenu opened from here is at least a level below this one, itself under a menu.
      if (prune(item.submenu, [...path, id]) + 2 > MAX_SUBMENU_DEPTH) {
        warnings.push(
          `contributes.menus["${id}"]: submenu "${item.submenu}" nests more than ${MAX_SUBMENU_DEPTH} levels; ignoring it`,
        );
        return false;
      }
      return true;
    });
    submenuItems.set(id, kept);
    const height =
      1 +
      Math.max(
        0,
        ...kept
          .filter((item) => item.submenu !== undefined && submenuItems.has(item.submenu))
          .map((item) => heights.get(item.submenu!) ?? 1),
      );
    heights.set(id, height);
    return height;
  };
  for (const id of submenuItems.keys()) prune(id, []);
  return {
    menus: Object.freeze(
      Object.fromEntries(Object.entries(menus).map(([id, items]) => [id, Object.freeze(items)])),
    ),
    submenus: Object.freeze(
      submenus.map((submenu) =>
        Object.freeze({ ...submenu, items: Object.freeze(submenuItems.get(submenu.id) ?? []) }),
      ),
    ),
  };
}
