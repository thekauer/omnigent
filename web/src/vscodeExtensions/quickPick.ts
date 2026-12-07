// `window.showQuickPick`, as VS Code's: an extension's list of items for the user to pick from,
// drawn by the host in the existing quick pick dialog (`components/ui/quick-pick`) with the
// extension's name as its provenance. The checks and caps are here; the dialog is drawn by
// `shell/ExtensionQuickPick.tsx`, a lazy chunk mounted only after the first call. One pick is
// open at a time in the window; the open one resolves when the user picks an item, or
// `undefined` on Escape, a click outside, a route change, or a new pick that is refused.

import { useSyncExternalStore } from "react";
import { isRailViewIconName } from "@/shell/railViewIcons";
import { composerPlainText } from "./composerItems";

/** As `vscode.QuickPickItemKind`: a separator is a line that heads the items after it. */
export const QuickPickItemKind = Object.freeze({ Separator: -1, Default: 0 } as const);

/** At most this many items reach the picker; more are dropped with a console warning. */
export const MAX_QUICK_PICK_ITEMS = 1000;
export const MAX_QUICK_PICK_LABEL_LENGTH = 200;
export const MAX_QUICK_PICK_TEXT_LENGTH = 300;

/** One checked item, as the picker draws it. `value` is the item object the extension passed. */
export interface QuickPickEntry {
  readonly value: unknown;
  readonly label: string;
  readonly description: string | undefined;
  readonly detail: string | undefined;
  /** An allowlisted rail icon name, or undefined. */
  readonly icon: string | undefined;
  /** The separator's label that heads this item's group, or undefined. */
  readonly group: string | undefined;
}

export interface QuickPickOptions {
  readonly title: string | undefined;
  readonly placeHolder: string | undefined;
  readonly matchOnDescription: boolean;
  readonly matchOnDetail: boolean;
}

/** An open pick: what the picker draws and the call waiting for it. */
export interface QuickPickRequest extends QuickPickOptions {
  readonly id: number;
  readonly extensionId: string;
  /** The extension's display name, shown as the picker's provenance. */
  readonly extensionName: string;
  /** Checked entries, or the checks of a promise of them; the picker waits on it. */
  readonly entries: Promise<readonly QuickPickEntry[]>;
  /** The workbench mount the pick opens in (`WorkbenchScope.id`). */
  readonly scopeId: string;
}

/** A plain one-line text, capped; undefined when nothing is left. */
function plainLine(value: unknown, max: number): string | undefined {
  const text = composerPlainText(value, max);
  return text === "" ? undefined : text;
}

/** The options a pick takes, checked: plain titles, and booleans for the matching flags. */
export function quickPickOptions(options: unknown): QuickPickOptions {
  const fields = typeof options === "object" && options !== null ? options : {};
  const { title, placeHolder, matchOnDescription, matchOnDetail } = fields as Record<
    string,
    unknown
  >;
  return Object.freeze({
    title: plainLine(title, MAX_QUICK_PICK_LABEL_LENGTH),
    placeHolder: plainLine(placeHolder, MAX_QUICK_PICK_LABEL_LENGTH),
    matchOnDescription: matchOnDescription === true,
    matchOnDetail: matchOnDetail === true,
  });
}

/**
 * The items as the picker may draw them: at most {@link MAX_QUICK_PICK_ITEMS}, each with a
 * plain label (at most 200 characters, never empty), a plain description and detail (at most
 * 300 each), an allowlisted icon if it names one, and the group of the separator before it.
 * Anything else is dropped, with a warning for each.
 */
export function checkQuickPickItems(
  items: unknown,
  warn: (message: string) => void = () => {},
): readonly QuickPickEntry[] {
  if (!Array.isArray(items)) return Object.freeze([]);
  if (items.length > MAX_QUICK_PICK_ITEMS) {
    warn(`showQuickPick: more than ${MAX_QUICK_PICK_ITEMS} items; the rest are not shown`);
  }
  const entries: QuickPickEntry[] = [];
  let group: string | undefined;
  for (const raw of items.slice(0, MAX_QUICK_PICK_ITEMS)) {
    if (typeof raw !== "object" || raw === null) {
      warn("showQuickPick: an item is not an object; it is not shown");
      continue;
    }
    const fields = raw as Record<string, unknown>;
    if (fields.kind === QuickPickItemKind.Separator) {
      group = plainLine(fields.label, MAX_QUICK_PICK_LABEL_LENGTH);
      continue;
    }
    const label = plainLine(fields.label, MAX_QUICK_PICK_LABEL_LENGTH);
    if (label === undefined) {
      warn("showQuickPick: an item has no label; it is not shown");
      continue;
    }
    let icon: string | undefined;
    if (fields.iconPath !== undefined) {
      if (isRailViewIconName(fields.iconPath)) icon = fields.iconPath;
      else warn(`showQuickPick: an item's icon is not an allowed icon; drawing none`);
    }
    entries.push(
      Object.freeze({
        value: raw,
        label,
        description: plainLine(fields.description, MAX_QUICK_PICK_TEXT_LENGTH),
        detail: plainLine(fields.detail, MAX_QUICK_PICK_TEXT_LENGTH),
        icon,
        group,
      }),
    );
  }
  return Object.freeze(entries);
}

interface PendingPick {
  readonly request: QuickPickRequest;
  readonly resolve: (value: unknown) => void;
}

/** After a pick closes without a choice, new picks are refused for this long (no re-open loop). */
export const QUICK_PICK_DISMISS_COOLDOWN_MS = 3_000;
/** A pick no mounted picker has drawn by then closes, so it cannot block later picks. */
export const QUICK_PICK_UNDRAWN_TIMEOUT_MS = 10_000;

/** The window's quick pick: one open at a time. */
export class ExtensionQuickPicks {
  private pending: PendingPick | undefined;
  private dismissedAt = -Infinity;
  private undrawnTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }
  private requestedOnce = false;
  private nextId = 0;
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** The open pick, or null. Stable until it closes. */
  readonly getSnapshot = (): QuickPickRequest | null => this.pending?.request ?? null;

  /** Whether any extension has asked for a pick: the picker is mounted from then on. */
  isRequested(): boolean {
    return this.requestedOnce;
  }

  /**
   * Opens `request` (without its id) and resolves with the picked item's value, or `undefined`
   * when the pick closes without one. A pick while another is open resolves `undefined`.
   */
  open(
    request: Omit<QuickPickRequest, "id">,
    warn: (message: string) => void = () => {},
  ): Promise<unknown> {
    if (this.pending) {
      warn("showQuickPick: another pick is open; this one is not shown");
      return Promise.resolve(undefined);
    }
    if (this.now() - this.dismissedAt < QUICK_PICK_DISMISS_COOLDOWN_MS) {
      warn("showQuickPick: a pick was just dismissed; this one is not shown");
      return Promise.resolve(undefined);
    }
    this.requestedOnce = true;
    const id = ++this.nextId;
    // A failed item source closes the pick; the caller's promise resolves undefined.
    request.entries.catch((error: unknown) => {
      warn(`showQuickPick: the items failed (${String(error)})`);
      this.close(undefined);
    });
    return new Promise<unknown>((resolve) => {
      this.pending = { request: { ...request, id }, resolve };
      this.undrawnTimer = setTimeout(() => {
        if (this.pending?.request.id === id) this.close(undefined);
      }, QUICK_PICK_UNDRAWN_TIMEOUT_MS);
      this.publish();
    });
  }

  /** A mounted picker drew pick `id`: it no longer times out undrawn. */
  drawn(id: number): void {
    if (this.pending?.request.id === id && this.undrawnTimer !== undefined) {
      clearTimeout(this.undrawnTimer);
      this.undrawnTimer = undefined;
    }
  }

  /** Closes any open pick and forgets the last dismissal (tests). */
  reset(): void {
    this.close(undefined);
    this.dismissedAt = -Infinity;
  }

  /** The picker of `scopeId` that drew pick `id` unmounted: that pick closes with no choice. */
  closeScope(scopeId: string, id: number): void {
    const request = this.pending?.request;
    if (request?.scopeId === scopeId && request.id === id) this.close(undefined);
  }

  /** Closes the open pick with `value` (undefined for none); a closed one ignores it. */
  close(value: unknown): void {
    const pending = this.pending;
    if (!pending) return;
    this.pending = undefined;
    if (this.undrawnTimer !== undefined) clearTimeout(this.undrawnTimer);
    this.undrawnTimer = undefined;
    if (value === undefined) this.dismissedAt = this.now();
    pending.resolve(value);
    this.publish();
  }

  private publish(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

/** The window's quick pick. */
export const extensionQuickPicks = new ExtensionQuickPicks();

/** Whether an extension has asked for a pick, so the shell mounts its picker from then on. */
export function useExtensionQuickPickRequested(
  registry: ExtensionQuickPicks = extensionQuickPicks,
): boolean {
  return useSyncExternalStore(
    registry.subscribe,
    () => registry.isRequested(),
    () => registry.isRequested(),
  );
}
