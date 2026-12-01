// The layout state store (layout plan L2): what the user dragged and toggled, as VS Code keeps
// in storage rather than settings (and Theia's `ShellLayoutRestorer` restores): the side bar's
// open state, panel widths, the conversation list's view and collapsed sections. One versioned
// document under `omnigent:layout-state`, by slot; each slot's owner checks what it reads. The
// slots upstream kept under keys of their own (panel sizes, the conversation list's view and
// sections, the workspace panel's default) stay in those keys, as upstream stored them, so the
// persisted state is upstream's; the document holds only the fork's own slots, and is written
// only when one of them is.

import { toast } from "sonner";

/** The document's storage key: `{ version: 1, state: { <slot>: <value> } }`. */
export const LAYOUT_STATE_STORAGE_KEY = "omnigent:layout-state";

/** The slots the built-in layout keeps. */
export const LAYOUT_SLOTS = Object.freeze({
  /** `{ visible: boolean }`: the primary side bar's desktop open state. */
  sidebar: "workbench.parts.sidebar",
  /** The view container the primary side bar shows (absent: the sessions). */
  activeViewContainer: "workbench.sideBar.activeViewContainer",
  /** `"open"` or `"collapsed"`: how the secondary side bar was last left, for new sessions. */
  auxiliaryBarLastVisibility: "workbench.auxiliaryBar.lastVisibility",
  /** Before the settings JSON: `{ order?, hidden? }`, the activity bar's items (migrated). */
  activityBar: "workbench.activityBar",
  /** The resizable panels' widths and shares (`lib/panelSizePreferences.ts`). */
  panelSizes: "workbench.panelSizes",
  /** The conversation list's grouping, ordering and fields (`lib/sidebarViewPreferences.ts`). */
  conversationsView: "omnigent.conversations.list.view",
  /** Titles of the conversation list's collapsed sections. */
  collapsedSections: "omnigent.conversations.list.collapsedSections",
  /** Names of the expanded project folders. */
  expandedProjects: "omnigent.conversations.list.expandedProjects",
  /** Before the settings JSON: `{ [command id]: boolean }`, the navigation's hidden entries (migrated). */
  hiddenNavigationEntries: "omnigent.conversations.navigation.hidden",
  /** Ids of the collapsed session families. */
  collapsedFamilies: "omnigent.conversations.list.collapsedFamilies",
  /** `{ [view id]: { collapsed?: boolean } }`: stacked views collapsed (`hidden`, before, migrated). */
  views: "workbench.views",
  /** Before the settings JSON: `{ [view id]: container id }`, the views moved (migrated). */
  viewLocations: "workbench.views.locations",
});

/**
 * The slots View: Reset Layout clears: the parts' open state, sizes and the active container
 * (it also drops the views' collapsed state from `workbench.views`). The conversation list's own
 * preferences (its view, order and folded sections) are the list's and stay, and the slots that
 * held the user's layout choices before the settings JSON did stay until they are migrated.
 */
export const RESETTABLE_LAYOUT_SLOTS: readonly string[] = Object.freeze([
  LAYOUT_SLOTS.sidebar,
  LAYOUT_SLOTS.activeViewContainer,
  LAYOUT_SLOTS.auxiliaryBarLastVisibility,
  LAYOUT_SLOTS.panelSizes,
]);

/** The keys each slot was stored under before the layout state document. */
export const LEGACY_LAYOUT_STORAGE_KEYS: Readonly<Record<string, string>> = Object.freeze({
  "omnigent:panel-size-preferences": LAYOUT_SLOTS.panelSizes,
  "omnigent:sidebar-view": LAYOUT_SLOTS.conversationsView,
  "omnigent:collapsed-sidebar-sections": LAYOUT_SLOTS.collapsedSections,
  "omnigent:expanded-project-sections": LAYOUT_SLOTS.expandedProjects,
  "omnigent:collapsed-session-families": LAYOUT_SLOTS.collapsedFamilies,
  "omnigent:default-workspace-panel": LAYOUT_SLOTS.auxiliaryBarLastVisibility,
});

/** Upstream keys that hold their value as a plain string, not JSON. */
const RAW_LEGACY_KEYS: ReadonlySet<string> = new Set(["omnigent:default-workspace-panel"]);

/** The largest document stored: a write past it is dropped (the in-memory state stays). */
export const LAYOUT_STATE_MAX_CHARS = 1_048_576;

const VERSION = 1;

type LayoutStateValues = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parseJson(raw: string | null): unknown {
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

/** The stored document's slots, or none for anything unreadable or of another version. */
export function readLayoutStateText(raw: string | null): LayoutStateValues {
  const record = parseJson(raw);
  if (!isRecord(record) || record.version !== VERSION || !isRecord(record.state)) {
    return Object.freeze({});
  }
  const state: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const [slot, value] of Object.entries(record.state)) {
    if (slot !== "__proto__" && value !== undefined) state[slot] = value;
  }
  return Object.freeze(state);
}

/** What a slot change says: the slots written (every one on a reset or another tab's write). */
export interface LayoutStateChange {
  readonly slots?: readonly string[];
}

/**
 * The layout state scope of an embed mounted at `basename`: its own document, and with a
 * `workbenchId` (the mount's stable id) its own among the embeds on that basename.
 */
export function embedLayoutScope(basename: string | undefined, workbenchId?: string): string {
  const path = `embed:${basename && basename !== "" ? basename : "/"}`;
  return workbenchId ? `${path}#${workbenchId}` : path;
}

export class LayoutStateStore {
  private readonly baseKey: string;
  private readonly baseLegacy: Readonly<Record<string, string>>;
  /** Whose document this is: "" for the standalone app, `embed:<basename>` for an embed. */
  private scope = "";
  private readonly listeners = new Set<(change: LayoutStateChange) => void>();
  private cache: { stored: readonly (string | null)[]; values: LayoutStateValues } | null = null;
  /** The values while storage refuses writes (quota, privacy mode), so the window keeps them. */
  private unsaved: LayoutStateValues | null = null;
  /** Kept in memory only: no storage key is read or written (see {@link keepInMemory}). */
  private memoryOnly = false;
  /** An embed that keeps the origin's shared upstream keys (see {@link useSharedKeys}). */
  private sharedKeys = false;

  constructor(
    storageKey: string = LAYOUT_STATE_STORAGE_KEY,
    legacy: Readonly<Record<string, string>> = LEGACY_LAYOUT_STORAGE_KEYS,
  ) {
    this.baseKey = storageKey;
    this.baseLegacy = legacy;
  }

  private get storageKey(): string {
    return this.scope === "" ? this.baseKey : `${this.baseKey}@${this.scope}`;
  }

  /** The upstream keys this store keeps its slots in: the standalone app's and a shared embed's. */
  private get legacy(): Readonly<Record<string, string>> {
    return this.scope === "" || this.sharedKeys ? this.baseLegacy : {};
  }

  getScope(): string {
    return this.scope;
  }

  /** The store this one reads and writes: itself (the active mount's for the window's proxy). */
  resolve(): LayoutStateStore {
    return this;
  }

  /**
   * Keeps the state of `scope` from now on (an embed's own, by its basename, so an embed and
   * the standalone app on one origin don't share their layout); listeners hear every slot.
   */
  setScope(scope: string): void {
    if (scope === this.scope && !this.memoryOnly) return;
    this.scope = scope;
    this.memoryOnly = false;
    this.cache = null;
    this.unsaved = null;
    this.fire({});
  }

  /**
   * Keeps the values in memory for this window's life, under no storage key: a mount whose
   * own key another live mount holds must not read or overwrite that mount's document.
   */
  keepInMemory(scope: string): void {
    this.scope = scope;
    this.memoryOnly = true;
    this.cache = null;
    this.unsaved = null;
    this.fire({});
  }

  isMemoryOnly(): boolean {
    return this.memoryOnly;
  }

  /**
   * An embed without its own id keeps the slots upstream kept per origin in upstream's keys,
   * shared with the standalone app as upstream shared them (falling back to the standalone
   * document's slot where an older build of the fork carried a key into it).
   */
  useSharedKeys(): void {
    this.sharedKeys = true;
    this.cache = null;
  }

  private storedTexts(): (string | null)[] {
    const shared = this.scope !== "" && this.sharedKeys ? [this.baseKey] : [];
    return [this.storageKey, ...Object.keys(this.legacy), ...shared].map(readStorage);
  }

  /** Every slot: the document's, then the upstream keys' (which win for their slots). */
  private values(): LayoutStateValues {
    if (typeof window === "undefined") return Object.freeze({});
    if (this.memoryOnly) return this.unsaved ?? Object.freeze({});
    if (this.unsaved) return this.unsaved;
    const stored = this.storedTexts();
    if (this.cache && this.cache.stored.every((text, index) => text === stored[index])) {
      return this.cache.values;
    }
    const legacyKeys = Object.keys(this.legacy);
    const [raw = null, ...rest] = stored;
    const legacyRaw = rest.slice(0, legacyKeys.length);
    const sharedRaw = rest[legacyKeys.length] ?? null;
    const merged: Record<string, unknown> = { ...readLayoutStateText(raw) };
    // A shared embed reads a slot an older build carried into the standalone document.
    const standalone = this.scope !== "" && this.sharedKeys ? readLayoutStateText(sharedRaw) : {};
    legacyKeys.forEach((legacyKey, index) => {
      const slot = this.legacy[legacyKey]!;
      const text = legacyRaw[index] ?? null;
      const value = RAW_LEGACY_KEYS.has(legacyKey) ? (text ?? undefined) : parseJson(text);
      if (value !== undefined) merged[slot] = value;
      else if (!Object.hasOwn(merged, slot) && Object.hasOwn(standalone, slot)) {
        merged[slot] = standalone[slot];
      }
    });
    const values = Object.freeze(merged);
    this.cache = { stored, values };
    return values;
  }

  /**
   * Writes `slots` of `values`: an upstream slot to its own key (removed when absent), the
   * others to the document, which is written only when it holds a slot or already exists.
   * False when storage refused a write.
   */
  private store(values: LayoutStateValues, slots: readonly string[]): boolean {
    const legacySlots = new Map(Object.entries(this.legacy).map(([key, slot]) => [slot, key]));
    let ok = true;
    for (const slot of slots) {
      const legacyKey = legacySlots.get(slot);
      if (legacyKey === undefined) continue;
      const value = values[slot];
      try {
        if (value === undefined) window.localStorage.removeItem(legacyKey);
        else {
          window.localStorage.setItem(
            legacyKey,
            RAW_LEGACY_KEYS.has(legacyKey) && typeof value === "string"
              ? value
              : JSON.stringify(value),
          );
        }
      } catch {
        ok = false;
      }
    }
    const own = Object.fromEntries(
      Object.entries(values).filter(([slot]) => !legacySlots.has(slot)),
    );
    const touchesOwn = slots.some((slot) => !legacySlots.has(slot));
    if (touchesOwn && (Object.keys(own).length > 0 || readStorage(this.storageKey) !== null)) {
      ok = this.persist(own) && ok;
    } else if (
      readStorage(this.storageKey) !== null &&
      slots.some((slot) => legacySlots.has(slot))
    ) {
      // An upstream slot an older build kept in the document moves back to its own key.
      const doc = readLayoutStateText(readStorage(this.storageKey));
      if (slots.some((slot) => Object.hasOwn(doc, slot))) ok = this.persist(own) && ok;
    }
    return ok;
  }

  /**
   * Writes the document; false when storage refused it, or holds a newer version's document
   * (a build rolled back keeps its changes in memory rather than erase the newer one's).
   */
  private persist(values: LayoutStateValues): boolean {
    const text = JSON.stringify({ version: VERSION, state: values });
    if (text.length > LAYOUT_STATE_MAX_CHARS) return false;
    const existing = parseJson(readStorage(this.storageKey));
    // Only a well-formed newer version is kept: `1e999` or `1.5` is a corrupt document.
    if (
      isRecord(existing) &&
      Number.isSafeInteger(existing.version) &&
      (existing.version as number) > VERSION
    ) {
      return false;
    }
    try {
      window.localStorage.setItem(this.storageKey, text);
      return true;
    } catch {
      return false;
    }
  }

  /** The value of `slot`, as stored (its owner checks it), or undefined. */
  get(slot: string): unknown {
    const values = this.values();
    return Object.hasOwn(values, slot) ? values[slot] : undefined;
  }

  /** Stores `value` (undefined removes it) at `slot`. */
  set(slot: string, value: unknown): void {
    if (typeof window === "undefined") return;
    const current = this.values();
    if (value === undefined && !Object.hasOwn(current, slot)) return;
    const next = Object.fromEntries(Object.entries(current).filter(([key]) => key !== slot));
    if (value !== undefined) next[slot] = value;
    this.write(next, [slot]);
  }

  private warnedUnsaved = false;

  /** The layout can't be stored (over the size cap, storage refused): say so, once. */
  private warnUnsaved(): void {
    if (this.warnedUnsaved) return;
    this.warnedUnsaved = true;
    console.warn("[layout] the layout state can't be stored; changes last for this window only");
    toast.warning("Layout changes last for this window only", {
      description: "The browser's storage refused them, or they are too large to keep.",
    });
  }

  /**
   * Removes `slots` in one write (View: Reset Layout's), returning what they held, for an
   * undo; listeners hear those slots.
   */
  resetSlots(slots: readonly string[]): Record<string, unknown> {
    const removed: Record<string, unknown> = {};
    if (typeof window === "undefined") return removed;
    const current = this.values();
    for (const slot of slots) if (Object.hasOwn(current, slot)) removed[slot] = current[slot];
    if (Object.keys(removed).length === 0) return removed;
    this.write(
      Object.fromEntries(Object.entries(current).filter(([slot]) => !slots.includes(slot))),
      slots,
    );
    return removed;
  }

  /** Puts `values` back into their slots (an undone reset), keeping the others. */
  restoreSlots(values: Readonly<Record<string, unknown>>): void {
    if (typeof window === "undefined" || Object.keys(values).length === 0) return;
    this.write({ ...this.values(), ...values }, Object.keys(values));
  }

  private write(next: Record<string, unknown>, slots: readonly string[]): void {
    const values = Object.freeze(next);
    if (!this.memoryOnly && this.store(values, slots)) {
      this.unsaved = null;
      this.cache = { stored: this.storedTexts(), values };
    } else {
      if (!this.memoryOnly && this.unsaved === null) this.warnUnsaved();
      this.unsaved = values;
    }
    this.fire({ slots: [...slots] });
  }

  /** Removes every slot. */
  reset(): void {
    if (typeof window === "undefined") return;
    this.unsaved = null;
    this.cache = null;
    if (this.memoryOnly) {
      this.fire({});
      return;
    }
    try {
      window.localStorage.removeItem(this.storageKey);
      for (const legacyKey of Object.keys(this.legacy)) window.localStorage.removeItem(legacyKey);
    } catch {
      // Storage refused: nothing to clear.
    }
    this.fire({});
  }

  subscribe(listener: (change: LayoutStateChange) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private fire(change: LayoutStateChange): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(change);
      } catch (error) {
        console.error("[layout] a layout state listener failed", error);
      }
    }
  }
}

/** The standalone app's layout state (an embed's mount has its own, `workbench/workbenchScope.ts`). */
export const standaloneLayoutState = new LayoutStateStore();

let activeStore: LayoutStateStore = standaloneLayoutState;
const activeListeners = new Set<(change: LayoutStateChange) => void>();
let activeUnsubscribe: (() => void) | null = null;

function followActive(): void {
  activeUnsubscribe?.();
  activeUnsubscribe =
    activeListeners.size === 0
      ? null
      : activeStore.subscribe((change) => {
          for (const listener of [...activeListeners]) {
            try {
              listener(change);
            } catch (error) {
              console.error("[layout] a layout state listener failed", error);
            }
          }
        });
}

/**
 * The layout state the window's code outside a mount's React tree reads and writes (commands,
 * preferences): the active mount's (the one last mounted or used), the standalone app's
 * otherwise. Inside a mount, read the mount's own (`useWorkbenchScope`).
 */
class ActiveLayoutStateStore extends LayoutStateStore {
  override resolve(): LayoutStateStore {
    return activeStore;
  }
  override getScope(): string {
    return activeStore.getScope();
  }
  override setScope(scope: string): void {
    activeStore.setScope(scope);
  }
  override get(slot: string): unknown {
    return activeStore.get(slot);
  }
  override set(slot: string, value: unknown): void {
    activeStore.set(slot, value);
  }
  override resetSlots(slots: readonly string[]): Record<string, unknown> {
    return activeStore.resetSlots(slots);
  }
  override restoreSlots(values: Readonly<Record<string, unknown>>): void {
    activeStore.restoreSlots(values);
  }
  override reset(): void {
    activeStore.reset();
  }
  override subscribe(listener: (change: LayoutStateChange) => void): () => void {
    activeListeners.add(listener);
    if (activeListeners.size === 1) followActive();
    return () => {
      activeListeners.delete(listener);
      if (activeListeners.size === 0) followActive();
    };
  }
}

/** The active mount's layout state (the standalone app's unless an embed is active). */
export const layoutState: LayoutStateStore = new ActiveLayoutStateStore();

/** Makes `store` the active layout state (null: the standalone app's); listeners hear every slot. */
export function setActiveLayoutState(store: LayoutStateStore | null): void {
  if (assignActiveLayoutState(store)) announceActiveLayoutState();
}

/**
 * Makes `store` the active layout state without telling the listeners: the window's switch
 * between mounts assigns every part first, then announces (`announceActiveLayoutState`).
 */
export function assignActiveLayoutState(store: LayoutStateStore | null): boolean {
  const next = store ?? standaloneLayoutState;
  if (next === activeStore) return false;
  activeStore = next;
  followActive();
  return true;
}

/** Tells the layout state listeners that the active state changed. */
export function announceActiveLayoutState(): void {
  for (const listener of [...activeListeners]) {
    try {
      listener({});
    } catch (error) {
      console.error("[layout] a layout state listener failed", error);
    }
  }
}

export function activeLayoutState(): LayoutStateStore {
  return activeStore;
}
