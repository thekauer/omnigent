// Reads an extension's `contributes` (views, commands, menus) from its manifest
// into checked plain data. Problems are warnings: the rest still loads.
import { isExtensionViewId } from "@/shell/railTabs";
import { isHostWelcomeId } from "./welcomeContents";
import { isRailViewIconName } from "@/shell/railViewIcons";
import { appShortcutsOwning, BUILT_IN_CHORD_OVERRIDES } from "./appKeyChords";
import { parseWhen, type WhenClause } from "./when";
import {
  type MenuItemContribution,
  OPEN_IN_SUBMENU,
  parseMenus,
  parseSubmenus,
  type SubmenuContribution,
  TITLE_BAR_ITEM_KINDS,
  TITLE_BAR_MENUS,
  type TitleBarItemKind,
  type TitleBarRegion,
  TOGGLE_FILTER_FIELDS_COMMAND,
} from "@/menus/menuItems";
import type { MenuCommandContribution } from "@/menus/menuRegistry";
import { plainTitle } from "@/menus/plainText";
import {
  EMPTY_THEME_CONTRIBUTIONS,
  parseThemeContributions,
  type ThemeContributions,
} from "@/theme/themeContributions";
import { getToken } from "@/theme/tokens/registry";
import {
  type ConfigurationContributions,
  EMPTY_CONFIGURATION_CONTRIBUTIONS,
  parseConfigurationContributions,
} from "@/configuration/configurationContributions";

import {
  RIGHT_PANEL_CONTAINER,
  VIEW_CONTAINER_LOCATION_KEYS,
  type ViewContainerLocation,
} from "@/workbench/viewContainers";
import { isBuiltInViewName } from "@/workbench/builtInViewNames";
import {
  type BuiltInComposerItem,
  ComposerItemAlignment,
  type ComposerItemGroup,
  composerPlainText,
  HOST_CHIP_ICONS,
  MAX_COMPOSER_ITEM_GROUPS_PER_EXTENSION,
} from "./composerItems";

export { RIGHT_PANEL_CONTAINER };
export {
  type MenuItemContribution,
  OPEN_IN_SUBMENU,
  type SubmenuContribution,
  TITLE_BAR_ITEM_KINDS,
  TITLE_BAR_MENUS,
  type TitleBarItemKind,
  type TitleBarRegion,
  TOGGLE_FILTER_FIELDS_COMMAND,
};

/** VS Code's `visibility` of a contributed view: shown, shown collapsed, or left out until asked for. */
export type ViewVisibility = "visible" | "collapsed" | "hidden";

export interface ViewContribution {
  readonly id: string;
  readonly name: string;
  readonly icon: string | undefined;
  readonly order: number;
  /** The view container the view is in (`contributes.views` key). */
  readonly containerId: string;
  /** Shown only while this holds. */
  readonly when?: WhenClause;
  readonly visibility?: ViewVisibility;
  /** The name used out of its container (a moved view), as VS Code's. */
  readonly contextualTitle?: string;
  /** A stacked view's share of its container's height, as a flex weight. */
  readonly initialSize?: number;
  /** Built-in extensions only: the view's body is this host component (builtInViews.ts). */
  readonly builtInView?: string;
  /** Built-in extensions only: the built-in tab id the view stands in for. */
  readonly builtInTab?: string;
  /** A filter field drawn above the rows, with optional extra fields (such as globs). */
  readonly filter?: {
    readonly placeholder: string;
    readonly ariaLabel: string;
    readonly fields?: readonly SearchInputFieldContribution[];
  };
  /** A query form drawn in place of the title bar. */
  readonly searchInput?: SearchInputContribution;
  /** The view's title bar is the host's location bar for `TreeView.location`. */
  readonly location?: boolean;
}

export interface SearchInputOptionContribution {
  readonly id: string;
  readonly title: string;
}

export interface SearchInputFieldContribution {
  readonly id: string;
  readonly label: string;
  readonly placeholder: string | undefined;
}

/** `searchInput` of a view: the query box, its option toggles and the extra fields. */
export interface SearchInputContribution {
  readonly placeholder: string;
  readonly ariaLabel: string;
  /** The submit button's label. */
  readonly submitTitle: string;
  readonly options: readonly SearchInputOptionContribution[];
  readonly fields: readonly SearchInputFieldContribution[];
  /** The button that shows the fields: its tooltip and accessible label. */
  readonly fieldsToggle: { readonly title: string; readonly ariaLabel: string } | undefined;
  /** A note under the fields. */
  readonly fieldsHint: string | undefined;
  /** A note at the bottom of the form. */
  readonly hint: string | undefined;
}

export interface KeybindingContribution {
  readonly command: string;
  /** The parsed key: lower-case modifiers and the key, such as `ctrl+shift+f`. */
  readonly key: string;
  /** Used on macOS when set. */
  readonly mac: string | undefined;
  readonly when: WhenClause | undefined;
}

/** A `contributes.commands` entry (category and enablement as VS Code's). */
export type CommandContribution = MenuCommandContribution;

/** A `titleBar/*` menu entry, with its region. */
export interface TitleBarMenuItemContribution extends MenuItemContribution {
  readonly region: TitleBarRegion;
}

/** One `contributes.viewsContainers` entry. */
export interface ViewContainerContribution {
  readonly id: string;
  readonly title: string;
  readonly icon: string | undefined;
  readonly location: ViewContainerLocation;
  readonly order: number;
}

/** One `contributes.viewsWelcome` entry: a view's empty state, with command links. */
export interface ViewWelcomeContribution {
  readonly view: string;
  /** Lines of text; `[text](command:id)` links, a line of a link alone drawn as a button. */
  readonly contents: string;
  readonly when: WhenClause | undefined;
}

export interface ExtensionContributions {
  readonly views: readonly ViewContribution[];
  readonly viewsContainers: readonly ViewContainerContribution[];
  readonly viewsWelcome: readonly ViewWelcomeContribution[];
  readonly commands: readonly CommandContribution[];
  readonly viewTitleMenu: readonly MenuItemContribution[];
  /** `contributes.menus["viewContainer/title"]`: a container's title bar, by `viewContainer`. */
  readonly viewContainerTitleMenu: readonly MenuItemContribution[];
  /** `contributes.menus["sidebar/navigation"]`: the side bar's navigation entries, in order. */
  readonly navigationMenu: readonly MenuItemContribution[];
  /** `contributes.menus["titleBar/left" | "titleBar/center" | "titleBar/right"]`, in order. */
  readonly titleBarMenu: readonly TitleBarMenuItemContribution[];
  readonly submenus: readonly SubmenuContribution[];
  /** `contributes.menus`, every host-registered menu id (the per-menu fields above among them). */
  readonly menus: Readonly<Record<string, readonly MenuItemContribution[]>>;
  readonly keybindings: readonly KeybindingContribution[];
  /** `contributes.themes`, `.colors` and `.fonts` (`theme/themeContributions.ts`). */
  readonly theming: ThemeContributions;
  /** `contributes.configuration` and `.configurationDefaults` (configuration/). */
  readonly configuration: ConfigurationContributions;
  /** `contributes.composerItemGroups`: the groups composer items collapse into. */
  readonly composerItemGroups: readonly ComposerItemGroup[];
  /** `contributes.composerItems`, built-ins only: a built-in chip's place among the items. */
  readonly composerItems: readonly BuiltInComposerItem[];
}

export interface ParseContributionsOptions {
  /** Built-in extensions may bind a view to a built-in tab (`builtInTab`). */
  readonly builtIn?: boolean;
  /** The built-in tab ids a view may stand in for. */
  readonly builtInTabs?: readonly string[];
}

const MAX_NAME_LENGTH = 40;
const MAX_TITLE_LENGTH = 80;
const MAX_ENTRIES = 50;

export const EMPTY_CONTRIBUTIONS: ExtensionContributions = Object.freeze({
  views: [],
  viewsContainers: [],
  viewsWelcome: [],
  commands: [],
  viewTitleMenu: [],
  viewContainerTitleMenu: [],
  navigationMenu: [],
  titleBarMenu: [],
  submenus: [],
  menus: {},
  keybindings: [],
  theming: EMPTY_THEME_CONTRIBUTIONS,
  configuration: EMPTY_CONFIGURATION_CONTRIBUTIONS,
  composerItemGroups: [],
  composerItems: [],
});

const MAX_HINT_LENGTH = 300;
const MAX_WELCOME_LENGTH = 2000;
const VIEW_VISIBILITIES = new Set<ViewVisibility>(["visible", "collapsed", "hidden"]);
const MAX_INPUT_ENTRIES = 8;
const INPUT_ENTRY_ID = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
const KEY_MODIFIERS = new Set(["ctrl", "shift", "alt", "cmd", "meta"]);
/** A key chord such as `ctrl+shift+f`: modifiers, then one letter, digit or F-key. */
const KEY_CHORD = /^(?:(?:ctrl|shift|alt|cmd|meta)\+)*(?:[a-z0-9]|f[1-9]|f1[0-2])$/;

/** A keybinding's key, normalized (lower case, `meta` as `cmd`), or undefined when malformed. */
export function normalizeKeyChord(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const chord = value
    .trim()
    .toLowerCase()
    .replace(/\bmeta\+/g, "cmd+");
  if (!KEY_CHORD.test(chord)) return undefined;
  const parts = chord.split("+");
  const modifiers = parts.slice(0, -1);
  if (new Set(modifiers).size !== modifiers.length) return undefined;
  if (!modifiers.every((modifier) => KEY_MODIFIERS.has(modifier))) return undefined;
  return chord;
}

/**
 * Whether a normalized chord leaves typing alone: it holds Ctrl, Cmd or Alt, or
 * presses an F-key. A bare or Shift-only letter or digit would swallow text.
 */
export function isCommandChord(chord: string): boolean {
  const parts = chord.split("+");
  const key = parts.at(-1) ?? "";
  if (/^f(?:[1-9]|1[0-2])$/.test(key)) return true;
  return parts.slice(0, -1).some((modifier) => modifier !== "shift");
}

/** Why a chord can't be contributed (a bare key, or one the app owns), or undefined when it can. */
function keyChordProblem(
  chord: string,
  mac: boolean,
  allowed: readonly string[],
): string | undefined {
  if (!isCommandChord(chord)) {
    return `needs Ctrl, Cmd or Alt, or an F-key, so it doesn't swallow typing`;
  }
  const owners = appShortcutsOwning(chord, mac);
  // An override lifts only the owners it names; every other owner is named in the warning.
  if (owners.length === 0 || owners.every((owner) => allowed.includes(owner.id))) return undefined;
  const names = owners.map((owner) => `"${owner.label}" (${owner.id})`);
  return owners.length === 1
    ? `is the app's ${names[0]} shortcut`
    : `is the app's ${names.slice(0, -1).join(", ")} and ${names.at(-1)} shortcuts`;
}

function searchInputOf(
  value: unknown,
  where: string,
  warnings: string[],
): SearchInputContribution | undefined {
  if (!isRecord(value)) {
    warnings.push(`${where}: "searchInput" must be an object`);
    return undefined;
  }
  const placeholder = textOf(value.placeholder, MAX_TITLE_LENGTH);
  if (placeholder === undefined) {
    warnings.push(`${where}: "searchInput.placeholder" must be a non-empty string`);
    return undefined;
  }
  const entries = <T>(
    raw: unknown,
    name: string,
    read: (entry: Record<string, unknown>, id: string) => T | undefined,
  ): T[] => {
    if (raw === undefined) return [];
    if (!Array.isArray(raw)) {
      warnings.push(`${where}: "searchInput.${name}" must be an array`);
      return [];
    }
    const seen = new Set<string>();
    return raw.slice(0, MAX_INPUT_ENTRIES).flatMap((entry: unknown, index) => {
      const id = isRecord(entry) ? entry.id : undefined;
      if (!isRecord(entry) || typeof id !== "string" || !INPUT_ENTRY_ID.test(id) || seen.has(id)) {
        warnings.push(`${where}: "searchInput.${name}[${index}]" needs a unique "id"`);
        return [];
      }
      seen.add(id);
      const parsed = read(entry, id);
      if (parsed === undefined) {
        warnings.push(`${where}: "searchInput.${name}[${index}]" needs a title`);
        return [];
      }
      return [parsed];
    });
  };
  const options = entries(value.options, "options", (entry, id) => {
    const title = textOf(entry.title, MAX_TITLE_LENGTH);
    return title === undefined ? undefined : { id, title };
  });
  const fields = entries(value.fields, "fields", (entry, id) => {
    const label = textOf(entry.label, MAX_TITLE_LENGTH);
    return label === undefined
      ? undefined
      : { id, label, placeholder: textOf(entry.placeholder, MAX_TITLE_LENGTH) };
  });
  const toggle = isRecord(value.fieldsToggle) ? value.fieldsToggle : undefined;
  const toggleTitle = toggle ? textOf(toggle.title, MAX_TITLE_LENGTH) : undefined;
  return {
    placeholder,
    ariaLabel: textOf(value.ariaLabel, MAX_TITLE_LENGTH) ?? placeholder,
    submitTitle: textOf(value.submitTitle, MAX_NAME_LENGTH) ?? "Search",
    options: Object.freeze(options),
    fields: Object.freeze(fields),
    fieldsToggle:
      fields.length > 0
        ? {
            title: toggleTitle ?? "Show fields",
            ariaLabel:
              (toggle && textOf(toggle.ariaLabel, MAX_TITLE_LENGTH)) ??
              toggleTitle ??
              "Show fields",
          }
        : undefined,
    fieldsHint: textOf(value.fieldsHint, MAX_HINT_LENGTH),
    hint: textOf(value.hint, MAX_HINT_LENGTH),
  };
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

/** Checks `contributes`; view ids must start with the extension id. */
function textOf(value: unknown, max: number): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim().slice(0, max) : undefined;
}

/** `filter.fields`: up to four `{ id, label, placeholder? }` text fields under the filter. */
function filterFieldsOf(
  raw: unknown,
  where: string,
  warnings: string[],
): SearchInputFieldContribution[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    warnings.push(`${where}: "filter.fields" must be an array`);
    return [];
  }
  const fields: SearchInputFieldContribution[] = [];
  raw.slice(0, 4).forEach((field: unknown, index) => {
    const record = isRecord(field) ? field : {};
    const id = textOf(record.id, MAX_TITLE_LENGTH);
    const label = textOf(record.label, MAX_TITLE_LENGTH);
    if (!id || fields.some((existing) => existing.id === id)) {
      warnings.push(`${where}: "filter.fields[${index}]" needs a unique "id"`);
      return;
    }
    if (!label) {
      warnings.push(`${where}: "filter.fields[${index}]" needs a label`);
      return;
    }
    fields.push({ id, label, placeholder: textOf(record.placeholder, MAX_TITLE_LENGTH) });
  });
  return fields;
}

/** One menu entry (`{ command | submenu, when?, group?, tooltip?, tone? }`), or undefined. */
/** `contributes.viewsContainers`: `{ activitybar?, secondarySidebar?, panel? }` of `{ id, title, icon? }`. */
function parseViewsContainers(
  extensionId: string,
  raw: unknown,
  warnings: string[],
): ViewContainerContribution[] {
  const containers: ViewContainerContribution[] = [];
  if (raw === undefined) return containers;
  if (!isRecord(raw)) {
    warnings.push('"contributes.viewsContainers" must be an object');
    return containers;
  }
  for (const [key, entries] of Object.entries(raw)) {
    const location = Object.hasOwn(VIEW_CONTAINER_LOCATION_KEYS, key)
      ? VIEW_CONTAINER_LOCATION_KEYS[key]
      : undefined;
    if (location === undefined) {
      warnings.push(
        `contributes.viewsContainers: unknown location "${key}" (activitybar, secondarySidebar or panel); ignoring it`,
      );
      continue;
    }
    if (!Array.isArray(entries)) {
      warnings.push(`contributes.viewsContainers["${key}"] must be an array`);
      continue;
    }
    entries.slice(0, MAX_ENTRIES).forEach((entry: unknown, index) => {
      const where = `contributes.viewsContainers["${key}"][${index}]`;
      if (!isRecord(entry)) {
        warnings.push(`${where} must be an object`);
        return;
      }
      const { id } = entry;
      if (!isExtensionViewId(id) || (id !== extensionId && !id.startsWith(`${extensionId}.`))) {
        warnings.push(`${where}: "id" must be "${extensionId}" or "${extensionId}.<name>"`);
        return;
      }
      if (containers.some((container) => container.id === id)) {
        warnings.push(`${where}: duplicate view container id ${id}`);
        return;
      }
      const title = textOf(entry.title, MAX_NAME_LENGTH);
      if (title === undefined) {
        warnings.push(`${where}: "title" must be a non-empty string`);
        return;
      }
      containers.push({
        id,
        title,
        icon: iconOf(entry.icon, where, warnings),
        location,
        order: containers.length,
      });
    });
  }
  return containers;
}

/** `contributes.composerItemGroups`: `[{ id, label, icon? }]`, ids under the extension's. */
function parseComposerItemGroups(
  extensionId: string,
  raw: unknown,
  warnings: string[],
): ComposerItemGroup[] {
  const groups: ComposerItemGroup[] = [];
  if (raw === undefined) return groups;
  if (!Array.isArray(raw)) {
    warnings.push('"contributes.composerItemGroups" must be an array');
    return groups;
  }
  if (raw.length > MAX_COMPOSER_ITEM_GROUPS_PER_EXTENSION) {
    warnings.push(
      `contributes.composerItemGroups: at most ${MAX_COMPOSER_ITEM_GROUPS_PER_EXTENSION} groups; ignoring the rest`,
    );
  }
  raw.slice(0, MAX_COMPOSER_ITEM_GROUPS_PER_EXTENSION).forEach((entry: unknown, index) => {
    const where = `contributes.composerItemGroups[${index}]`;
    if (!isRecord(entry)) {
      warnings.push(`${where} must be an object`);
      return;
    }
    const { id } = entry;
    if (!isExtensionViewId(id) || !id.startsWith(`${extensionId}.`)) {
      warnings.push(`${where}: "id" must be "${extensionId}.<name>"`);
      return;
    }
    if (groups.some((group) => group.id === id)) {
      warnings.push(`${where}: duplicate group id ${id}`);
      return;
    }
    const label = composerPlainText(entry.label, MAX_NAME_LENGTH);
    if (label === "") {
      warnings.push(`${where}: "label" must be a non-empty string`);
      return;
    }
    let icon = iconOf(entry.icon, where, warnings);
    if (icon !== undefined && HOST_CHIP_ICONS.has(icon)) {
      warnings.push(`${where}: icon "${icon}" is a host chip's; using none`);
      icon = undefined;
    }
    groups.push(Object.freeze({ id, extensionId, label, icon }));
  });
  return groups;
}

const BUILT_IN_COMPOSER_ITEMS = new Set(["pullRequests"]);

/** `contributes.composerItems`, built-ins only: `[{ builtInItem, alignment?, priority? }]`. */
function parseBuiltInComposerItems(
  raw: unknown,
  builtIn: boolean,
  warnings: string[],
): BuiltInComposerItem[] {
  const items: BuiltInComposerItem[] = [];
  if (raw === undefined) return items;
  if (!builtIn) {
    warnings.push('"contributes.composerItems" is for built-in extensions; ignoring it');
    return items;
  }
  if (!Array.isArray(raw)) {
    warnings.push('"contributes.composerItems" must be an array');
    return items;
  }
  raw.slice(0, MAX_ENTRIES).forEach((entry: unknown, index) => {
    const where = `contributes.composerItems[${index}]`;
    if (
      !isRecord(entry) ||
      typeof entry.builtInItem !== "string" ||
      !BUILT_IN_COMPOSER_ITEMS.has(entry.builtInItem)
    ) {
      warnings.push(`${where}: unknown built-in item`);
      return;
    }
    items.push(
      Object.freeze({
        builtInItem: entry.builtInItem as BuiltInComposerItem["builtInItem"],
        alignment:
          entry.alignment === "right" ? ComposerItemAlignment.Right : ComposerItemAlignment.Left,
        priority:
          typeof entry.priority === "number" && Number.isFinite(entry.priority)
            ? entry.priority
            : 0,
      }),
    );
  });
  return items;
}

/** `contributes.viewsWelcome`: `[{ view, contents, when? }]`. */
function parseViewsWelcome(raw: unknown, warnings: string[]): ViewWelcomeContribution[] {
  const welcome: ViewWelcomeContribution[] = [];
  if (raw === undefined) return welcome;
  if (!Array.isArray(raw)) {
    warnings.push('"contributes.viewsWelcome" must be an array');
    return welcome;
  }
  raw.slice(0, MAX_ENTRIES).forEach((entry: unknown, index) => {
    const where = `contributes.viewsWelcome[${index}]`;
    // A view id, or a host empty state's id (menus plan MN12: the new session landing and the chat
    // and side chat empty states draw a contributed welcome only).
    if (!isRecord(entry) || !(isExtensionViewId(entry.view) || isHostWelcomeId(entry.view))) {
      warnings.push(`${where}: "view" must be a view id or a host empty state`);
      return;
    }
    if (typeof entry.contents !== "string" || entry.contents.trim() === "") {
      warnings.push(`${where}: "contents" must be a non-empty string`);
      return;
    }
    welcome.push({
      view: entry.view,
      contents: entry.contents.slice(0, MAX_WELCOME_LENGTH),
      when: whenOf(entry.when, where, warnings),
    });
  });
  return welcome;
}

export function parseContributions(
  extensionId: string,
  raw: unknown,
  options: ParseContributionsOptions = {},
): { contributions: ExtensionContributions; warnings: string[] } {
  const warnings: string[] = [];
  if (raw === undefined) return { contributions: EMPTY_CONTRIBUTIONS, warnings };
  if (!isRecord(raw)) {
    warnings.push('"contributes" must be an object');
    return { contributions: EMPTY_CONTRIBUTIONS, warnings };
  }
  const views: ViewContribution[] = [];
  if (raw.views !== undefined) {
    if (!isRecord(raw.views)) {
      warnings.push('"contributes.views" must be an object of view containers');
    } else {
      for (const [container, entries] of Object.entries(raw.views)) {
        // Whether the container exists is checked when the views register: it may be another
        // extension's.
        if (!isExtensionViewId(container)) {
          warnings.push(`contributes.views: invalid view container id "${container}"; ignoring it`);
          continue;
        }
        if (!Array.isArray(entries)) {
          warnings.push(`contributes.views["${container}"] must be an array`);
          continue;
        }
        entries.slice(0, MAX_ENTRIES).forEach((entry: unknown, index) => {
          const where = `contributes.views["${container}"][${index}]`;
          if (!isRecord(entry)) {
            warnings.push(`${where} must be an object`);
            return;
          }
          const { id, name } = entry;
          if (!isExtensionViewId(id) || !id.startsWith(`${extensionId}.`)) {
            warnings.push(`${where}: "id" must be "${extensionId}.<name>"`);
            return;
          }
          if (views.some((view) => view.id === id)) {
            warnings.push(`${where}: duplicate view id ${id}`);
            return;
          }
          if (typeof name !== "string" || name.trim() === "") {
            warnings.push(`${where}: "name" must be a non-empty string`);
            return;
          }
          let builtInTab: string | undefined;
          if (entry.builtInTab !== undefined) {
            if (!options.builtIn) {
              warnings.push(`${where}: "builtInTab" is for built-in extensions; ignoring it`);
            } else if (
              typeof entry.builtInTab !== "string" ||
              !(options.builtInTabs ?? []).includes(entry.builtInTab)
            ) {
              warnings.push(`${where}: unknown built-in tab ${JSON.stringify(entry.builtInTab)}`);
            } else if (views.some((view) => view.builtInTab === entry.builtInTab)) {
              warnings.push(`${where}: built-in tab ${entry.builtInTab} is already taken`);
            } else {
              builtInTab = entry.builtInTab;
            }
          }
          let filter: ViewContribution["filter"];
          if (entry.filter !== undefined) {
            const placeholder = isRecord(entry.filter)
              ? textOf(entry.filter.placeholder, MAX_TITLE_LENGTH)
              : undefined;
            if (placeholder === undefined) {
              warnings.push(`${where}: "filter.placeholder" must be a non-empty string`);
            } else {
              const record = entry.filter as Record<string, unknown>;
              const fields = filterFieldsOf(record.fields, where, warnings);
              filter = {
                placeholder,
                ariaLabel: textOf(record.ariaLabel, MAX_TITLE_LENGTH) ?? placeholder,
                ...(fields.length === 0 ? {} : { fields }),
              };
            }
          }
          if (entry.location === true && !options.builtIn) {
            warnings.push(`${where}: "location" is for built-in extensions; ignoring it`);
          }
          const searchInput =
            entry.searchInput === undefined
              ? undefined
              : searchInputOf(entry.searchInput, where, warnings);
          let visibility: ViewVisibility | undefined;
          if (entry.visibility !== undefined) {
            if (VIEW_VISIBILITIES.has(entry.visibility as ViewVisibility)) {
              visibility = entry.visibility as ViewVisibility;
            } else {
              warnings.push(
                `${where}: "visibility" must be "visible", "collapsed" or "hidden"; ignoring it`,
              );
            }
          }
          let initialSize: number | undefined;
          if (entry.initialSize !== undefined) {
            if (
              typeof entry.initialSize === "number" &&
              Number.isFinite(entry.initialSize) &&
              entry.initialSize > 0
            ) {
              initialSize = entry.initialSize;
            } else {
              warnings.push(`${where}: "initialSize" must be a positive number; ignoring it`);
            }
          }
          let builtInView: string | undefined;
          if (entry.builtInView !== undefined) {
            if (!options.builtIn) {
              warnings.push(`${where}: "builtInView" is for built-in extensions; ignoring it`);
            } else if (!isBuiltInViewName(entry.builtInView)) {
              warnings.push(`${where}: unknown built-in view ${JSON.stringify(entry.builtInView)}`);
            } else {
              builtInView = entry.builtInView;
            }
          }
          if (entry.type !== undefined && entry.type !== "tree") {
            warnings.push(`${where}: only "tree" views are supported; ignoring "type"`);
          }
          const contextualTitle = textOf(entry.contextualTitle, MAX_NAME_LENGTH);
          const when = whenOf(entry.when, where, warnings);
          views.push({
            id,
            name: name.trim().slice(0, MAX_NAME_LENGTH),
            icon: iconOf(entry.icon, where, warnings),
            order: views.length,
            containerId: container,
            ...(when === undefined ? {} : { when }),
            ...(visibility === undefined ? {} : { visibility }),
            ...(contextualTitle === undefined ? {} : { contextualTitle }),
            ...(initialSize === undefined ? {} : { initialSize }),
            ...(builtInView === undefined ? {} : { builtInView }),
            ...(builtInTab === undefined ? {} : { builtInTab }),
            ...(filter === undefined ? {} : { filter }),
            ...(searchInput === undefined ? {} : { searchInput }),
            ...(entry.location === true && options.builtIn ? { location: true } : {}),
          });
        });
      }
    }
  }

  const viewsContainers = parseViewsContainers(extensionId, raw.viewsContainers, warnings);
  const viewsWelcome = parseViewsWelcome(raw.viewsWelcome, warnings);
  const composerItemGroups = parseComposerItemGroups(extensionId, raw.composerItemGroups, warnings);
  const composerItems = parseBuiltInComposerItems(
    raw.composerItems,
    options.builtIn === true,
    warnings,
  );

  const commands: CommandContribution[] = [];
  if (raw.commands !== undefined) {
    if (!Array.isArray(raw.commands)) {
      warnings.push('"contributes.commands" must be an array');
    } else {
      raw.commands.slice(0, MAX_ENTRIES).forEach((entry: unknown, index) => {
        const where = `contributes.commands[${index}]`;
        if (!isRecord(entry) || typeof entry.command !== "string" || entry.command === "") {
          warnings.push(`${where}: "command" must be a non-empty string`);
          return;
        }
        const title = plainTitle(entry.title, MAX_TITLE_LENGTH);
        if (title === undefined) {
          warnings.push(`${where}: "title" must be a non-empty string`);
          return;
        }
        const category =
          entry.category === undefined ? undefined : plainTitle(entry.category, MAX_NAME_LENGTH);
        if (entry.category !== undefined && category === undefined) {
          warnings.push(`${where}: "category" must be a non-empty string; ignoring it`);
        }
        const enablement = whenOf(entry.enablement, where, warnings);
        const requiresArgs = entry["omnigent.requiresArgs"];
        if (requiresArgs !== undefined && typeof requiresArgs !== "boolean") {
          warnings.push(`${where}: "omnigent.requiresArgs" must be a boolean; ignoring it`);
        }
        const continuesInPalette = entry["omnigent.continuesInPalette"];
        if (continuesInPalette !== undefined && typeof continuesInPalette !== "boolean") {
          warnings.push(`${where}: "omnigent.continuesInPalette" must be a boolean; ignoring it`);
        }
        commands.push(
          Object.freeze({
            command: entry.command,
            title,
            icon: iconOf(entry.icon, where, warnings),
            toggled: whenOf(entry.toggled, where, warnings),
            ...(category === undefined ? {} : { category }),
            ...(enablement === undefined ? {} : { enablement }),
            ...(requiresArgs === true ? { requiresArgs: true } : {}),
            ...(continuesInPalette === true ? { continuesInPalette: true } : {}),
          }),
        );
      });
    }
  }

  const parsed = parseMenus(
    raw.menus,
    parseSubmenus(extensionId, raw.submenus, { builtIn: options.builtIn === true }, warnings),
    { builtIn: options.builtIn === true },
    warnings,
  );
  const submenus = parsed.submenus;
  const viewTitleMenu = parsed.menus["view/title"] ?? [];
  const viewContainerTitleMenu = parsed.menus["viewContainer/title"] ?? [];
  const navigationMenu = (parsed.menus["sidebar/navigation"] ?? []).filter(
    (item) => item.submenu === undefined,
  );
  const titleBarMenu: TitleBarMenuItemContribution[] = Object.entries(TITLE_BAR_MENUS).flatMap(
    ([menu, region]) =>
      (parsed.menus[menu] ?? [])
        .filter((item) => item.submenu === undefined)
        .map((item) => Object.freeze({ ...item, region })),
  );
  const keybindings: KeybindingContribution[] = [];
  if (raw.keybindings !== undefined) {
    if (!Array.isArray(raw.keybindings)) {
      warnings.push('"contributes.keybindings" must be an array');
    } else {
      raw.keybindings.slice(0, MAX_ENTRIES).forEach((entry: unknown, index) => {
        const where = `contributes.keybindings[${index}]`;
        if (!isRecord(entry) || typeof entry.command !== "string" || entry.command === "") {
          warnings.push(`${where}: "command" must be a non-empty string`);
          return;
        }
        const key = normalizeKeyChord(entry.key);
        if (key === undefined) {
          warnings.push(`${where}: invalid key ${JSON.stringify(entry.key)}`);
          return;
        }
        const mac = entry.mac === undefined ? undefined : normalizeKeyChord(entry.mac);
        if (entry.mac !== undefined && mac === undefined) {
          warnings.push(`${where}: invalid mac key ${JSON.stringify(entry.mac)}`);
          return;
        }
        const allowed = options.builtIn
          ? (BUILT_IN_CHORD_OVERRIDES[`${extensionId} ${entry.command}`] ?? [])
          : [];
        const otherProblem = keyChordProblem(key, false, allowed);
        const macProblem = keyChordProblem(mac ?? key, true, allowed);
        if (otherProblem !== undefined || macProblem !== undefined) {
          const [chord, problem] =
            otherProblem !== undefined ? [key, otherProblem] : [mac ?? key, macProblem];
          warnings.push(`${where}: key "${chord}" ${problem}; the keybinding is ignored`);
          return;
        }
        keybindings.push({
          command: entry.command,
          key,
          mac,
          when: whenOf(entry.when, where, warnings),
        });
      });
    }
  }
  const theming = parseThemeContributions(extensionId, raw, {
    isKnownToken: (id) => getToken(id) !== undefined,
  });
  warnings.push(...theming.warnings);
  const configuration = parseConfigurationContributions(extensionId, raw, {
    builtIn: options.builtIn === true,
  });
  warnings.push(...configuration.warnings);
  return {
    contributions: Object.freeze({
      theming: theming.contributions,
      configuration: configuration.contributions,
      keybindings: Object.freeze(keybindings),
      views: Object.freeze(views),
      viewsContainers: Object.freeze(viewsContainers),
      viewsWelcome: Object.freeze(viewsWelcome),
      commands: Object.freeze(commands),
      viewTitleMenu: Object.freeze(viewTitleMenu),
      viewContainerTitleMenu: Object.freeze(viewContainerTitleMenu),
      navigationMenu: Object.freeze(navigationMenu),
      titleBarMenu: Object.freeze(titleBarMenu),
      submenus,
      menus: parsed.menus,
      composerItemGroups: Object.freeze(composerItemGroups),
      composerItems: Object.freeze(composerItems),
    }),
    warnings,
  };
}
