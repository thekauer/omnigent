// Composer items (`window.createComposerItem`), modelled on VS Code's status bar items: short
// items extensions put in the composer's workspace bar, beside the host's own chips (the
// workspace, the branch, the pull request chip, the task indicators, the context ring). Plain
// data: the registry checks and caps what extensions set, and the composer draws the snapshot
// (`components/composer/ComposerExtensionItems.tsx`, a lazy chunk loaded only once an item
// shows). Nothing draws, and no element is added, while no extension shows an item.

import { useSyncExternalStore } from "react";
import type * as omnigent from "omnigent";
import { isRailViewIconName } from "@/shell/railViewIcons";
import { type ItemCommand, itemCommandOf } from "./itemCommand";
import {
  checkHeaderNumber,
  type SessionHeaderNumberSnapshot,
  sameHeaderNumber,
} from "./sessionHeaderItems";

/**
 * Where an item sits: `Left` and `Right` in the workspace bar; `BeforeModelPicker` in the
 * composer's action row, just before the harness, model and effort picker.
 */
export const ComposerItemAlignment = Object.freeze({
  Left: 1,
  Right: 2,
  BeforeModelPicker: 3,
} as const);
export type ComposerItemAlignmentValue =
  (typeof ComposerItemAlignment)[keyof typeof ComposerItemAlignment];

export const MAX_COMPOSER_ITEM_TEXT_LENGTH = 32;
export const MAX_COMPOSER_ITEM_TOOLTIP_LENGTH = 200;
export const MAX_COMPOSER_ITEM_ROWS = 20;
export const MAX_COMPOSER_ITEM_ROW_TEXT_LENGTH = 120;
/** How many composer items one extension may have at once; past that, new ones never draw. */
export const MAX_COMPOSER_ITEMS_PER_EXTENSION = 10;
/** How many `contributes.composerItemGroups` one extension may declare. */
export const MAX_COMPOSER_ITEM_GROUPS_PER_EXTENSION = 3;

/**
 * Icons the host's own chips use: an extension's item may not wear them, so it can't pass for
 * the workspace, branch, worktree or pull request chip.
 */
export const HOST_CHIP_ICONS: ReadonlySet<string> = new Set([
  "git-branch",
  "git-pull-request",
  "git-compare",
  "folder",
  "folder-tree",
]);

export type ComposerItemTone = "default" | "warning" | "error";

export interface ComposerItemRowSnapshot {
  /** Its place in the list, as a key. */
  readonly id: string;
  readonly icon: string | undefined;
  readonly label: string;
  readonly description: string | undefined;
  readonly command: ItemCommand | undefined;
}

export interface ComposerItemTooltipList {
  readonly title: string | undefined;
  readonly rows: readonly ComposerItemRowSnapshot[];
}

/** What the composer draws for one shown item. Immutable. */
export interface ComposerItemSnapshot {
  /** `<extension id>:<id>`, unique in the window. */
  readonly key: string;
  readonly extensionId: string;
  readonly alignment: ComposerItemAlignmentValue;
  readonly priority: number;
  readonly text: string;
  readonly icon: string | undefined;
  /** A plain text tooltip, or undefined. */
  readonly tooltip: string | undefined;
  /** A list tooltip (a hover list), or undefined. */
  readonly tooltipList: ComposerItemTooltipList | undefined;
  readonly tone: ComposerItemTone;
  /** A checked number drawn as an animated number, with `text` as its label, or undefined. */
  readonly number: SessionHeaderNumberSnapshot | undefined;
  /** Checked CSS (`var(--token)` for a theme colour); undefined: the tone's colour. */
  readonly color: string | undefined;
  readonly command: ItemCommand | undefined;
  /** A group the extension declared (`contributes.composerItemGroups`), or undefined. */
  readonly group: string | undefined;
  readonly accessibilityLabel: string | undefined;
}

/** One `contributes.composerItemGroups` entry, as the registry keeps it. */
export interface ComposerItemGroup {
  readonly id: string;
  readonly extensionId: string;
  readonly label: string;
  readonly icon: string | undefined;
}

/** A built-in chip's place among the items (`contributes.composerItems`, built-ins only). */
export interface BuiltInComposerItem {
  readonly builtInItem: "pullRequests";
  readonly alignment: ComposerItemAlignmentValue;
  readonly priority: number;
}

// Format characters (bidi controls, zero-width joiners), other controls and separators.
const UNSAFE_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

/** One line of plain text, unsafe characters dropped, capped by code points. */
export function composerPlainText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  const line = value.replace(/\s+/g, " ").replace(UNSAFE_CHARACTERS, "").trim();
  const codePoints = Array.from(line);
  if (codePoints.length <= maxLength) return line;
  return `${codePoints.slice(0, maxLength - 1).join("")}…`;
}

// A few confusable letters and digits folded to one form, after NFKC and case folding.
const CONFUSABLES: Record<string, string> = {
  "0": "o",
  "1": "l",
  i: "l",
  "|": "l",
  "５": "5",
  "＃": "#",
  "♯": "#",
  "№": "no",
  ρ: "p",
  ο: "o",
  ν: "v",
  а: "a",
  е: "e",
  о: "o",
  р: "p",
  с: "c",
  х: "x",
  ѕ: "s",
  і: "l",
};

/** A text's skeleton for look-alike checks: NFKC, case folded, confusables folded, no spaces. */
export function lookAlikeSkeleton(value: string): string {
  let folded = value.normalize("NFKC").toLowerCase();
  folded = folded.normalize("NFD").replace(/\p{M}/gu, "");
  // Any script's decimal digits read as digits.
  folded = folded.replace(/\p{Nd}/gu, (digit) => (digit >= "0" && digit <= "9" ? digit : "0"));
  return Array.from(folded)
    .map((char) => CONFUSABLES[char] ?? char)
    .join("")
    .replace(/[\s\-_.·•]/g, "");
}

// The host chips' own label shapes, as skeletons: a pull request number (`#` or `!` and digits), `3 PRs`,
// `1 PR`, `Checking PR…`, `PR unavailable`, and the context ring's `42%`.
const HOST_LABEL_SKELETONS: readonly RegExp[] = [
  /^[#!][\dlo]+$/,
  /^[\dlo]+(pr|prs|pullrequest|pullrequests)$/,
  /^checkingpr…?$/,
  /^prunavallable$/,
  /^[\dlo]+%/,
  /^[\dlo]+%?(ofcontext|context)/,
];

/** Whether `text` reads like a host chip's label (a pull request number, a context ring). */
export function readsLikeHostChip(text: string): boolean {
  const skeleton = lookAlikeSkeleton(text);
  return HOST_LABEL_SKELETONS.some((pattern) => pattern.test(skeleton));
}

/**
 * Whether `text` matches one of `hostTexts` (the bar's workspace folder, branch and worktree,
 * as drawn now) by skeleton. The composer hides such an item while the host shows that text.
 */
export function matchesHostText(text: string, hostTexts: readonly string[]): boolean {
  const skeleton = lookAlikeSkeleton(text);
  if (skeleton === "") return false;
  return hostTexts.some((host) => host !== "" && lookAlikeSkeleton(host) === skeleton);
}

function iconOf(value: unknown): string | undefined {
  return isRailViewIconName(value) && !HOST_CHIP_ICONS.has(value) ? value : undefined;
}

function toneOf(value: unknown): ComposerItemTone {
  return value === "warning" || value === "error" ? value : "default";
}

/** A checked copy of an item's `tooltip`: plain text, or a list of rows. */
export function checkComposerTooltip(
  value: unknown,
): Pick<ComposerItemSnapshot, "tooltip" | "tooltipList"> {
  if (typeof value === "string") {
    const tooltip = composerPlainText(value, MAX_COMPOSER_ITEM_TOOLTIP_LENGTH);
    return { tooltip: tooltip || undefined, tooltipList: undefined };
  }
  if (typeof value !== "object" || value === null) {
    return { tooltip: undefined, tooltipList: undefined };
  }
  const { title, rows } = value as { title?: unknown; rows?: unknown };
  const checkedRows: ComposerItemRowSnapshot[] = [];
  if (Array.isArray(rows)) {
    for (const row of rows.slice(0, MAX_COMPOSER_ITEM_ROWS)) {
      if (typeof row !== "object" || row === null) continue;
      const fields = row as Record<string, unknown>;
      const label = composerPlainText(fields.label, MAX_COMPOSER_ITEM_ROW_TEXT_LENGTH);
      if (label === "") continue;
      const description = composerPlainText(fields.description, MAX_COMPOSER_ITEM_ROW_TEXT_LENGTH);
      checkedRows.push(
        Object.freeze({
          id: String(checkedRows.length),
          icon: iconOf(fields.icon),
          label,
          description: description || undefined,
          command: itemCommandOf(fields.command),
        }),
      );
    }
  }
  const checkedTitle = composerPlainText(title, MAX_COMPOSER_ITEM_ROW_TEXT_LENGTH) || undefined;
  if (checkedRows.length === 0 && checkedTitle === undefined) {
    return { tooltip: undefined, tooltipList: undefined };
  }
  return {
    tooltip: undefined,
    tooltipList: Object.freeze({ title: checkedTitle, rows: Object.freeze(checkedRows) }),
  };
}

/**
 * VS Code's status bar order: left items first, higher priority further left; right items
 * after, higher priority further right... and ties by key.
 */
export function compareComposerItems(
  a: Pick<ComposerItemSnapshot, "alignment" | "priority" | "key">,
  b: Pick<ComposerItemSnapshot, "alignment" | "priority" | "key">,
): number {
  if (a.alignment !== b.alignment) return a.alignment - b.alignment;
  if (a.priority !== b.priority) return b.priority - a.priority;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

const ITEM_KEY_SEPARATOR = ":";

/** A group's key in the registry: its extension's id with its own, so no extension takes another's. */
export function groupKey(extensionId: string, groupId: string): string {
  return `${extensionId} ${groupId}`;
}

interface ItemState {
  snapshot: ComposerItemSnapshot;
  visible: boolean;
}

export interface ComposerItemsSnapshot {
  readonly items: readonly ComposerItemSnapshot[];
  readonly groups: ReadonlyMap<string, ComposerItemGroup>;
  /** The built-in chips' places (the pull request chip's priority), by kind. */
  readonly builtIns: ReadonlyMap<BuiltInComposerItem["builtInItem"], BuiltInComposerItem>;
}

const EMPTY_SNAPSHOT: ComposerItemsSnapshot = Object.freeze({
  items: Object.freeze([]),
  groups: new Map(),
  builtIns: new Map(),
});

/** An inert handle: past the cap, or created after its extension stopped. */
export function detachedComposerItem(
  id: string,
  alignment: ComposerItemAlignmentValue,
  priority: number | undefined,
): omnigent.ComposerItem {
  return {
    id,
    alignment: alignment as omnigent.ComposerItemAlignment,
    priority,
    text: "",
    icon: undefined,
    tooltip: undefined,
    tone: undefined,
    number: undefined,
    color: undefined,
    command: undefined,
    group: undefined,
    accessibilityInformation: undefined,
    show: () => {},
    hide: () => {},
    dispose: () => {},
  };
}

/** The window's composer items and their groups. */
export class ComposerItemRegistry {
  private readonly items = new Map<string, ItemState>();
  private readonly groups = new Map<string, ComposerItemGroup>();
  private readonly builtIns = new Map<BuiltInComposerItem["builtInItem"], BuiltInComposerItem>();
  private readonly listeners = new Set<() => void>();
  private snapshot: ComposerItemsSnapshot = EMPTY_SNAPSHOT;
  private generatedIds = 0;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Shown items in display order, and the groups; a stable reference until something changes. */
  readonly getSnapshot = (): ComposerItemsSnapshot => this.snapshot;

  /** Registers an extension's `contributes.composerItemGroups`; returns their removal. */
  registerGroups(extensionId: string, groups: readonly ComposerItemGroup[]): () => void {
    const added: ComposerItemGroup[] = [];
    for (const group of groups.slice(0, MAX_COMPOSER_ITEM_GROUPS_PER_EXTENSION)) {
      if (group.extensionId !== extensionId) continue;
      const key = groupKey(extensionId, group.id);
      if (this.groups.has(key)) {
        console.warn(`[omnigent-extensions] ${extensionId}: duplicate composer item group ${group.id}`);
        continue;
      }
      this.groups.set(key, group);
      added.push(group);
    }
    if (added.length > 0) this.publish();
    return () => {
      let changed = false;
      for (const group of added) {
        const key = groupKey(extensionId, group.id);
        if (this.groups.get(key) === group) {
          this.groups.delete(key);
          changed = true;
        }
      }
      if (changed) this.publish();
    };
  }

  /** A built-in extension's `contributes.composerItems` entries; returns their removal. */
  registerBuiltIns(items: readonly BuiltInComposerItem[]): () => void {
    for (const item of items) this.builtIns.set(item.builtInItem, item);
    if (items.length > 0) this.publish();
    return () => {
      for (const item of items) {
        if (this.builtIns.get(item.builtInItem) === item) this.builtIns.delete(item.builtInItem);
      }
      if (items.length > 0) this.publish();
    };
  }

  create(
    extensionId: string,
    id: string | undefined,
    alignment: unknown,
    priority: unknown,
    colorOf?: (value: unknown) => string | undefined,
  ): omnigent.ComposerItem {
    const where: ComposerItemAlignmentValue =
      alignment === ComposerItemAlignment.Right
        ? ComposerItemAlignment.Right
        : alignment === ComposerItemAlignment.BeforeModelPicker
          ? ComposerItemAlignment.BeforeModelPicker
          : ComposerItemAlignment.Left;
    const rank = typeof priority === "number" && Number.isFinite(priority) ? priority : undefined;
    const prefix = `${extensionId}${ITEM_KEY_SEPARATOR}`;
    const owned = [...this.items.keys()].filter((key) => key.startsWith(prefix)).length;
    if (owned >= MAX_COMPOSER_ITEMS_PER_EXTENSION) {
      console.warn(
        `[omnigent-extensions] ${extensionId}: more than ${MAX_COMPOSER_ITEMS_PER_EXTENSION} composer items; this one isn't drawn`,
      );
      return detachedComposerItem(`${prefix}${id ?? "item"}`, where, rank);
    }
    let key = `${prefix}${id ?? `item${++this.generatedIds}`}`;
    if (this.items.has(key)) {
      console.warn(`[omnigent-extensions] ${extensionId}: duplicate composer item ${key}`);
      let suffix = 2;
      while (this.items.has(`${key}#${suffix}`)) suffix += 1;
      key = `${key}#${suffix}`;
    }
    const state: ItemState = {
      snapshot: Object.freeze({
        key,
        extensionId,
        alignment: where,
        priority: rank ?? 0,
        text: "",
        icon: undefined,
        tooltip: undefined,
        tooltipList: undefined,
        tone: "default",
        number: undefined,
        color: undefined,
        command: undefined,
        group: undefined,
        accessibilityLabel: undefined,
      }),
      visible: false,
    };
    this.items.set(key, state);
    return this.handle(state, rank, colorOf);
  }

  private handle(
    state: ItemState,
    priority: number | undefined,
    colorOf: ((value: unknown) => string | undefined) | undefined,
  ): omnigent.ComposerItem {
    let disposed = false;
    // What the extension set, as given (VS Code's getters return the value set).
    const given: {
      text: string;
      icon: string | undefined;
      tooltip: string | omnigent.ComposerItemTooltip | undefined;
      tone: omnigent.ComposerItemTone | undefined;
      number: omnigent.SessionHeaderNumber | undefined;
      color: string | omnigent.ThemeColor | undefined;
      command: string | omnigent.Command | undefined;
      group: string | undefined;
      accessibilityInformation: omnigent.AccessibilityInformation | undefined;
    } = {
      text: "",
      icon: undefined,
      tooltip: undefined,
      tone: undefined,
      number: undefined,
      color: undefined,
      command: undefined,
      group: undefined,
      accessibilityInformation: undefined,
    };
    const { extensionId, key } = state.snapshot;
    const update = (patch: Partial<ComposerItemSnapshot>, visible = state.visible) => {
      if (disposed) return;
      const changed =
        visible !== state.visible ||
        Object.entries(patch).some(
          ([field, value]) => state.snapshot[field as keyof ComposerItemSnapshot] !== value,
        );
      if (!changed) return;
      const wasVisible = state.visible;
      state.snapshot = Object.freeze({ ...state.snapshot, ...patch });
      state.visible = visible;
      if (wasVisible || visible) this.publish();
    };
    const warn = (message: string) =>
      console.warn(`[omnigent-extensions] ${extensionId}: composer item ${key} ${message}`);
    return {
      id: key,
      alignment: state.snapshot.alignment as omnigent.ComposerItemAlignment,
      priority,
      get text() {
        return given.text;
      },
      set text(value: string) {
        given.text = typeof value === "string" ? value : "";
        let text = composerPlainText(value, MAX_COMPOSER_ITEM_TEXT_LENGTH);
        if (text !== "" && readsLikeHostChip(text)) {
          warn(`text ${JSON.stringify(text)} reads like a host chip; it isn't drawn`);
          text = "";
        }
        update({ text });
      },
      get icon() {
        return given.icon;
      },
      set icon(value: string | undefined) {
        given.icon = typeof value === "string" ? value : undefined;
        const icon = iconOf(value);
        if (value !== undefined && icon === undefined) {
          warn(`icon ${JSON.stringify(value)} is not an allowed item icon; drawing none`);
        }
        update({ icon });
      },
      get tooltip() {
        return given.tooltip;
      },
      set tooltip(value: string | omnigent.ComposerItemTooltip | undefined) {
        given.tooltip = value ?? undefined;
        update(checkComposerTooltip(value));
      },
      get tone() {
        return given.tone;
      },
      set tone(value: omnigent.ComposerItemTone | undefined) {
        given.tone = value ?? undefined;
        update({ tone: toneOf(value) });
      },
      get number() {
        return given.number;
      },
      set number(value: omnigent.SessionHeaderNumber | undefined) {
        given.number = value ?? undefined;
        // As a header item's number: a checked copy, or the text alone when it can't be drawn.
        const number = checkHeaderNumber(value);
        update({
          number: sameHeaderNumber(number, state.snapshot.number) ? state.snapshot.number : number,
        });
      },
      get color() {
        return given.color;
      },
      set color(value: string | omnigent.ThemeColor | undefined) {
        given.color = value ?? undefined;
        update({ color: colorOf && value !== undefined ? colorOf(value) : undefined });
      },
      get command() {
        return given.command;
      },
      set command(value: string | omnigent.Command | undefined) {
        given.command = value ?? undefined;
        update({ command: itemCommandOf(value) });
      },
      get group() {
        return given.group;
      },
      set group(value: string | undefined) {
        given.group = typeof value === "string" ? value : undefined;
        // Only the extension's own groups (`<extension id>.<name>`); checked against the
        // declared ones when the composer draws.
        const own = typeof value === "string" && value.startsWith(`${extensionId}.`);
        if (value !== undefined && !own) warn(`group ${JSON.stringify(value)} is not its own`);
        update({ group: own ? value : undefined });
      },
      get accessibilityInformation() {
        return given.accessibilityInformation;
      },
      set accessibilityInformation(value: omnigent.AccessibilityInformation | undefined) {
        given.accessibilityInformation = value ?? undefined;
        const label = composerPlainText(
          (value as { label?: unknown } | undefined)?.label,
          MAX_COMPOSER_ITEM_TOOLTIP_LENGTH,
        );
        update({ accessibilityLabel: label && !readsLikeHostChip(label) ? label : undefined });
      },
      show: () => update({}, true),
      hide: () => update({}, false),
      dispose: () => {
        if (disposed) return;
        const wasVisible = state.visible;
        disposed = true;
        this.items.delete(key);
        if (wasVisible) this.publish();
      },
    };
  }

  private publish(): void {
    const items = [...this.items.values()]
      // An item with neither text nor icon would be an empty box.
      .filter(
        (item) => item.visible && (item.snapshot.text !== "" || item.snapshot.icon !== undefined),
      )
      .map((item) => item.snapshot)
      .sort(compareComposerItems);
    this.snapshot =
      items.length === 0 && this.groups.size === 0 && this.builtIns.size === 0
        ? EMPTY_SNAPSHOT
        : Object.freeze({
            items: Object.freeze(items),
            groups: new Map(this.groups),
            builtIns: new Map(this.builtIns),
          });
    for (const listener of [...this.listeners]) listener();
  }
}

/** The window's composer items. */
export const composerItems = new ComposerItemRegistry();

/** The shown items and groups (`registry`: the window's by default). */
export function useComposerItems(
  registry: ComposerItemRegistry = composerItems,
): ComposerItemsSnapshot {
  return useSyncExternalStore(registry.subscribe, registry.getSnapshot, registry.getSnapshot);
}

/** The item's group as declared, or undefined (an undeclared group is no group). */
export function declaredGroupOf(
  item: ComposerItemSnapshot,
  groups: ReadonlyMap<string, ComposerItemGroup>,
): ComposerItemGroup | undefined {
  if (item.group === undefined) return undefined;
  const group = groups.get(groupKey(item.extensionId, item.group));
  return group && group.extensionId === item.extensionId ? group : undefined;
}
