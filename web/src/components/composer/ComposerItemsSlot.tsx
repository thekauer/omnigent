// Where the composer's extension items (`window.createComposerItem`) go in the workspace bar:
// before the pull request chip, after it, and before the task indicators. Each slot is drawn
// only while an extension shows an item in the session on screen, to its owner; the drawing
// itself (`ComposerExtensionItems.tsx`) is a lazy chunk.

import { lazy, Suspense, useMemo, useSyncExternalStore } from "react";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { DEFAULT_RAIL_VIEW_ICON, railViewIcon } from "@/shell/railViewIcons";
import { workspaceBridge } from "@/shell/workspaceBridge";
import { runComposerItemCommand } from "@/vscodeExtensions/composerItemCommands";
import { useWorkbenchScope } from "@/workbench/workbenchScope";
import {
  type ComposerItemGroup,
  type ComposerItemSnapshot,
  ComposerItemAlignment,
  declaredGroupOf,
  matchesHostText,
  useComposerItems,
} from "@/vscodeExtensions/composerItems";

const ComposerExtensionItems = lazy(() => import("./ComposerExtensionItems"));

/**
 * `before`, `after` and `right` are the workspace bar's slots; `modelPicker` is the composer's
 * action row, just before the harness, model and effort picker.
 */
export type ComposerItemsSlotName = "before" | "after" | "right" | "modelPicker";

/** The slots' shared layout: the `after` slot measures and plans, the others draw its plan. */
export class ComposerItemsLayoutStore {
  private readonly listeners = new Set<() => void>();
  private readonly elements = new Map<ComposerItemsSlotName, HTMLElement>();
  private plan: unknown = undefined;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getPlan = (): unknown => this.plan;

  setPlan(plan: unknown): void {
    if (plan === this.plan) return;
    this.plan = plan;
    for (const listener of [...this.listeners]) listener();
  }

  setElement(slot: ComposerItemsSlotName, element: HTMLElement | null): void {
    if (element) this.elements.set(slot, element);
    else this.elements.delete(slot);
  }

  element(slot: ComposerItemsSlotName): HTMLElement | undefined {
    return this.elements.get(slot);
  }
}

export interface ComposerItemsView {
  readonly sessionId: string;
  /** The items the workspace bar plans and draws. */
  readonly items: readonly ComposerItemSnapshot[];
  /** The items drawn before the model picker (`ComposerItemAlignment.BeforeModelPicker`). */
  readonly pickerItems: readonly ComposerItemSnapshot[];
  readonly groups: ReadonlyMap<string, ComposerItemGroup>;
  readonly store: ComposerItemsLayoutStore;
}

/** The session on screen (`workspace.activeSessionId`), whose items extensions show. */
export function useActiveWorkspaceSessionId(): string | null {
  return useSyncExternalStore(
    workspaceBridge.subscribe,
    () => workspaceBridge.getState().sessionId,
    () => workspaceBridge.getState().sessionId,
  );
}

/**
 * The items a session's composer draws: only for the session on screen, only to its owner,
 * never on a landing or pending composer (no session id); an item whose text matches one of
 * the host chips' texts (`hostTexts`: the workspace, branch and worktree drawn now) is left out.
 * Null when nothing draws.
 */
export function useComposerItemsView({
  sessionId,
  owner,
  hostTexts,
}: {
  sessionId: string | null;
  owner: boolean;
  hostTexts: readonly (string | null | undefined)[];
}): ComposerItemsView | null {
  const { items, groups } = useComposerItems();
  const activeSessionId = useActiveWorkspaceSessionId();
  const store = useMemo(() => new ComposerItemsLayoutStore(), []);
  const hostKey = hostTexts.map((text) => text ?? "").join("\n");
  const shown = useMemo(() => {
    if (items.length === 0) return items;
    const texts = hostKey.split("\n");
    return items.filter((item) => !matchesHostText(item.text, texts));
  }, [items, hostKey]);
  const drawn = sessionId !== null && owner && sessionId === activeSessionId && shown.length > 0;
  // One object while nothing changed: the slots measure again only when it does.
  return useMemo(() => {
    if (!drawn || sessionId === null) return null;
    const barItems = shown.filter(
      (item) => item.alignment !== ComposerItemAlignment.BeforeModelPicker,
    );
    const pickerItems = shown.filter(
      (item) => item.alignment === ComposerItemAlignment.BeforeModelPicker,
    );
    return { sessionId, items: barItems, pickerItems, groups, store };
  }, [drawn, sessionId, shown, groups, store]);
}

/** One slot; draws nothing (no element) without a view. */
export function ComposerItemsSlot({
  view,
  slot,
}: {
  view: ComposerItemsView | null;
  slot: ComposerItemsSlotName;
}) {
  // Nothing mounts for a slot with no items of its own: stock DOM, and no empty slot elements.
  if (!view) return null;
  const own = slot === "modelPicker" ? view.pickerItems : view.items;
  if (own.length === 0) return null;
  return (
    <Suspense fallback={null}>
      <ComposerExtensionItems view={view} slot={slot} />
    </Suspense>
  );
}

/** One row the chat header's phone menu draws for the composer items. */
export interface FoldedComposerItemRow {
  readonly key: string;
  /** "Artifacts (3)" for a group; an item's text otherwise. */
  readonly label: string;
  readonly icon: string | undefined;
  /** What its list shows. */
  readonly items: readonly ComposerItemSnapshot[];
  /** A lone item's command, run instead of opening a list when it has no list. */
  readonly command: ComposerItemSnapshot["command"];
}

/**
 * The composer items a phone folds into the chat header's menu (the workspace bar is not
 * drawn there): one row per group with its item count, then each item without a group. Only
 * for the session on screen, to its owner.
 */
export function useFoldedComposerItems({
  sessionId,
  owner,
  enabled,
}: {
  sessionId: string | null | undefined;
  owner: boolean;
  enabled: boolean;
}): readonly FoldedComposerItemRow[] {
  const { items: allItems, groups } = useComposerItems();
  const activeSessionId = useActiveWorkspaceSessionId();
  return useMemo(() => {
    // The action row's items have no phone place: the picker itself sits in the header there.
    const items = allItems.filter(
      (item) => item.alignment !== ComposerItemAlignment.BeforeModelPicker,
    );
    if (!enabled || !owner || !sessionId || sessionId !== activeSessionId || items.length === 0) {
      return [];
    }
    const rows: FoldedComposerItemRow[] = [];
    const byGroup = new Map<string, ComposerItemSnapshot[]>();
    for (const item of items) {
      const group = declaredGroupOf(item, groups);
      if (group) {
        const members = byGroup.get(group.id);
        if (members) {
          members.push(item);
          continue;
        }
        const list = [item];
        byGroup.set(group.id, list);
        rows.push({
          key: `group ${group.id}`,
          label: group.label,
          icon: group.icon ?? "paperclip",
          items: list,
          command: undefined,
        });
      } else {
        rows.push({
          key: `item ${item.key}`,
          label: item.text || item.accessibilityLabel || item.key,
          icon: item.icon,
          items: [item],
          command: item.tooltipList ? undefined : item.command,
        });
      }
    }
    return rows.map((row) =>
      row.key.startsWith("group ") ? { ...row, label: `${row.label} (${row.items.length})` } : row,
    );
  }, [enabled, owner, sessionId, activeSessionId, allItems, groups]);
}

const ComposerItemsSheet = lazy(() =>
  import("./ComposerExtensionItems").then((module) => ({ default: module.ComposerItemsSheet })),
);

/** The phone's list for a folded row; drawn only while open. */
export function FoldedComposerItemsSheet({
  row,
  onClose,
}: {
  row: FoldedComposerItemRow | null;
  onClose: () => void;
}) {
  if (!row) return null;
  return (
    <Suspense fallback={null}>
      <ComposerItemsSheet title={row.label} items={row.items} onClose={onClose} />
    </Suspense>
  );
}

/** The folded rows in the phone menu, after a separator when `separated`. */
export function FoldedComposerItemsMenuItems({
  rows,
  separated,
  onOpen,
}: {
  rows: readonly FoldedComposerItemRow[];
  separated: boolean;
  onOpen: (row: FoldedComposerItemRow) => void;
}) {
  const scope = useWorkbenchScope();
  if (rows.length === 0) return null;
  return (
    <>
      {separated && <DropdownMenuSeparator />}
      {rows.map((row) => {
        const Icon = row.icon ? (railViewIcon(row.icon) ?? DEFAULT_RAIL_VIEW_ICON) : undefined;
        const lone = row.items.length === 1 ? row.items[0] : undefined;
        return (
          <DropdownMenuItem
            key={row.key}
            data-composer-items-folded={row.key}
            onSelect={() => {
              if (row.command && lone) runComposerItemCommand(scope, lone.extensionId, row.command);
              else onOpen(row);
            }}
            className="mobile-touch-target gap-2.5 px-2.5 py-2 text-ui"
          >
            {Icon && <Icon className="size-4" aria-hidden />}
            {row.label}
          </DropdownMenuItem>
        );
      })}
    </>
  );
}
