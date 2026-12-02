// The user's layout choices as settings (layout plan, JSON-only follow-up): which views and
// navigation entries are hidden, where views are, and the activity bar's order and hidden items
// are keys of the settings JSON, written by hand. Before, the layout state kept them; those
// slots are carried into the settings JSON once (`migrateLayoutIntent`), and read alongside the
// settings until that write succeeds. Plain data.

import {
  type ConfigurationService,
  configurationService,
} from "@/configuration/configurationService";
import {
  isHiddenInMenu,
  type MenuCustomizations,
  MENU_CUSTOMIZATIONS_SETTING,
  readMenuCustomizations,
} from "@/menus/menuCustomizations";
import { LAYOUT_SLOTS, type LayoutStateStore } from "./layoutState";
import { matchesIdPattern, type ProductLayoutPolicy } from "./productLayout";

/** Views and navigation entries the user hides (an id) or shows over the defaults (`!id`). */
export const VIEW_HIDDEN_SETTING = "workbench.view.hidden";
/** `{ [view id]: container id }`: where the user puts views. */
export const VIEW_LOCATIONS_SETTING = "workbench.views.locations";
/** The activity bar's container ids in the user's order; the others follow. */
export const ACTIVITY_BAR_ORDER_SETTING = "workbench.activityBar.order";
/** The activity bar's container ids the user hides. */
export const ACTIVITY_BAR_HIDDEN_SETTING = "workbench.activityBar.hidden";

/**
 * Whether view state outlives the moment (default false, as upstream): the side bar's open state
 * across reloads, the Files and Changes view options in the user's settings, and the Changes
 * filter and mode per session. Off, nothing of it is written.
 */
export const PERSIST_VIEW_STATE_SETTING = "omnigent.workbench.persistViewState";

/** Whether {@link PERSIST_VIEW_STATE_SETTING} is on. */
export function persistsViewState(configuration: ConfigurationService = configurationService) {
  return configuration.getValue(PERSIST_VIEW_STATE_SETTING) === true;
}

/** The keys a product's `lockViewLocations` locks, to what they hold with nothing set. */
export const VIEW_LOCATION_LOCKS: Readonly<Record<string, unknown>> = Object.freeze({
  [VIEW_HIDDEN_SETTING]: Object.freeze([]),
  [VIEW_LOCATIONS_SETTING]: Object.freeze({}),
});

/** What the user chose per view or navigation entry id: `true` hidden, `false` shown. */
export type ViewChoices = Readonly<Record<string, boolean>>;

/** `{ [view id]: container id }`. */
export type ViewLocationMap = Readonly<Record<string, string>>;

export interface ActivityBarChoices {
  /** Container ids in the user's order; others follow in their own order. */
  readonly order: readonly string[];
  /** Container ids the user hid. */
  readonly hidden: readonly string[];
}

const NO_CHOICES: ViewChoices = Object.freeze({});
const NO_LOCATIONS: ViewLocationMap = Object.freeze({});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function frozenOrEmpty<T extends object>(value: T, empty: T): T {
  return Object.keys(value).length === 0 ? empty : Object.freeze(value);
}

/** The ids of a list, once each, in order (anything but a non-empty string is left out). */
export function idListOf(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return Object.freeze([]);
  return Object.freeze([
    ...new Set(value.filter((item): item is string => typeof item === "string" && item !== "")),
  ]);
}

/**
 * `workbench.view.hidden` as choices: an id hides it, `!id` shows it over the defaults
 * (`workbench.view.defaultHidden`, a view's `visibility`); the last entry naming an id wins.
 */
export function viewChoicesOf(value: unknown): ViewChoices {
  const choices = new Map<string, boolean>();
  for (const entry of idListOf(value)) {
    const shown = entry.startsWith("!");
    const id = shown ? entry.slice(1) : entry;
    if (id === "" || id === "__proto__") continue;
    // Re-inserted so the order follows the last entry.
    choices.delete(id);
    choices.set(id, !shown);
  }
  return frozenOrEmpty(Object.fromEntries(choices), NO_CHOICES);
}

/** Choices as the setting writes them: `id` for hidden, `!id` for shown. */
export function viewHiddenEntriesOf(choices: ViewChoices): string[] {
  return Object.entries(choices).map(([id, hidden]) => (hidden ? id : `!${id}`));
}

/** `workbench.views.locations` (or the old slot): well-formed entries only. */
export function viewLocationsOf(value: unknown): ViewLocationMap {
  if (!isRecord(value)) return NO_LOCATIONS;
  const locations: Record<string, string> = {};
  for (const [viewId, containerId] of Object.entries(value)) {
    if (viewId !== "__proto__" && viewId !== "" && typeof containerId === "string") {
      if (containerId !== "") locations[viewId] = containerId;
    }
  }
  return frozenOrEmpty(locations, NO_LOCATIONS);
}

// --- the layout state slots these used to live in ---------------------------------------

/** The view choices the layout state still holds (its `views` slot). */
export function legacyViewChoices(store: LayoutStateStore): ViewChoices {
  const choices: Record<string, boolean> = {};
  const views = store.get(LAYOUT_SLOTS.views);
  if (isRecord(views)) {
    for (const [viewId, entry] of Object.entries(views)) {
      if (viewId === "__proto__" || !isRecord(entry)) continue;
      if (typeof entry.hidden === "boolean") choices[viewId] = entry.hidden;
    }
  }
  return frozenOrEmpty(choices, NO_CHOICES);
}

/**
 * The navigation choices the layout state still holds: a map of choices, or (older) a list of
 * hidden ids. They move into `workbench.menus.customizations` with the settings' own.
 */
export function legacyNavigationChoices(store: LayoutStateStore): ViewChoices {
  const choices: Record<string, boolean> = {};
  const navigation = store.get(LAYOUT_SLOTS.hiddenNavigationEntries);
  if (Array.isArray(navigation)) {
    for (const id of idListOf(navigation)) if (id !== "__proto__") choices[id] = true;
  } else if (isRecord(navigation)) {
    for (const [id, hidden] of Object.entries(navigation)) {
      if (id !== "__proto__" && typeof hidden === "boolean") choices[id] = hidden;
    }
  }
  return frozenOrEmpty(choices, NO_CHOICES);
}

export function legacyViewLocations(store: LayoutStateStore): ViewLocationMap {
  return viewLocationsOf(store.get(LAYOUT_SLOTS.viewLocations));
}

export function legacyActivityBarChoices(store: LayoutStateStore): ActivityBarChoices {
  const stored = store.get(LAYOUT_SLOTS.activityBar);
  if (!isRecord(stored)) return { order: [], hidden: [] };
  return { order: idListOf(stored.order), hidden: idListOf(stored.hidden) };
}

// --- reading -------------------------------------------------------------------------

/**
 * The user's hidden and shown views (and the navigation entries not migrated yet): the settings
 * JSON's `workbench.view.hidden`, with the layout state's not migrated yet under them. None while
 * the product locks view locations.
 */
export function readUserViewChoices(
  store: LayoutStateStore,
  policy: Pick<ProductLayoutPolicy, "viewLocationsLocked">,
  service: ConfigurationService = configurationService,
): ViewChoices {
  if (policy.viewLocationsLocked()) return NO_CHOICES;
  const chosen = viewChoicesOf(service.getValue(VIEW_HIDDEN_SETTING));
  // A product's lock is the whole value: the old slots' choices don't add to it.
  if (service.isLocked(VIEW_HIDDEN_SETTING)) return chosen;
  const legacy = { ...legacyNavigationChoices(store), ...legacyViewChoices(store) };
  if (Object.keys(legacy).length === 0) return chosen;
  return frozenOrEmpty({ ...legacy, ...chosen }, NO_CHOICES);
}

/** Where the user puts views: the settings JSON's, over the layout state's not migrated yet. */
export function readUserViewLocations(
  store: LayoutStateStore,
  policy: Pick<ProductLayoutPolicy, "viewLocationsLocked">,
  service: ConfigurationService = configurationService,
): ViewLocationMap {
  if (policy.viewLocationsLocked()) return NO_LOCATIONS;
  const chosen = viewLocationsOf(service.getValue(VIEW_LOCATIONS_SETTING));
  if (service.isLocked(VIEW_LOCATIONS_SETTING)) return chosen;
  const legacy = legacyViewLocations(store);
  if (legacy === NO_LOCATIONS) return chosen;
  return frozenOrEmpty({ ...legacy, ...chosen }, NO_LOCATIONS);
}

/** Whether `key` has a value from the user or the product (not only its registered default). */
function isSet(key: string, service: ConfigurationService): boolean {
  const inspection = service.inspect(key);
  return (
    inspection.userValue !== undefined ||
    inspection.memoryValue !== undefined ||
    inspection.policyDefaultValue !== undefined ||
    service.isLocked(key)
  );
}

/**
 * The activity bar's order and hidden items: the settings JSON's, with the layout state's not
 * migrated yet (its order while the setting has none, its hidden items added).
 */
export function readActivityBarChoices(
  store: LayoutStateStore,
  service: ConfigurationService = configurationService,
): ActivityBarChoices {
  const legacy = legacyActivityBarChoices(store);
  const order =
    isSet(ACTIVITY_BAR_ORDER_SETTING, service) || legacy.order.length === 0
      ? idListOf(service.getValue(ACTIVITY_BAR_ORDER_SETTING))
      : legacy.order;
  const hidden = idListOf([
    ...idListOf(service.getValue(ACTIVITY_BAR_HIDDEN_SETTING)),
    ...(service.isLocked(ACTIVITY_BAR_HIDDEN_SETTING) ? [] : legacy.hidden),
  ]);
  return Object.freeze({ order, hidden });
}

// --- migration -----------------------------------------------------------------------

export type LayoutIntentMigration = "none" | "migrated" | "kept";

/** A navigation entry the migration knows: its command id and the extension that owns it. */
export interface NavigationRef {
  readonly id: string;
  readonly extensionId: string;
}

/**
 * The user's value of `key` to merge into, or null when the settings JSON holds one its schema
 * doesn't take (left for the user to fix; the slot stays) or the product locks the key.
 */
function mergeBase(key: string, service: ConfigurationService): { value: unknown } | null {
  if (service.isLocked(key)) return null;
  const { userValue } = service.inspect(key);
  if (userValue === undefined && service.hasUserEntry(key)) return null;
  return { value: userValue };
}

const NAVIGATION_MENU = "sidebar/navigation";

/**
 * The navigation entries' hiding as `workbench.menus.customizations` holds it after the move:
 * the old choices' hidden ones, with the user's and the product's patterns kept as they were
 * (the user's value replaces the product's for a menu, so the product's are carried over, except
 * where they would hide an entry the user shows). An entry hidden before stays hidden.
 */
function navigationHiddenAfterMove(
  ids: readonly NavigationRef[],
  choices: ViewChoices,
  service: ConfigurationService,
): string[] {
  const full = readMenuCustomizations(service);
  const defaults = readMenuCustomizations(service, { user: false });
  const userValue = service.inspect(MENU_CUSTOMIZATIONS_SETTING).userValue;
  const userMenu = isRecord(userValue) ? userValue[NAVIGATION_MENU] : undefined;
  const userHidden = isRecord(userMenu) && Array.isArray(userMenu.hidden) ? userMenu.hidden : [];
  const hiddenNow = (customizations: MenuCustomizations, id: string, extensionId: string) =>
    isHiddenInMenu(customizations, NAVIGATION_MENU, id, extensionId);
  // Hidden before: a choice of the settings or the slot hides, else the menus do unless a shown
  // choice overrides the product's or the schema's default (never a hide the user wrote).
  const hiddenBefore = (ref: NavigationRef) => {
    const choice = choices[ref.id];
    if (choice === true) return true;
    if (!hiddenNow(full, ref.id, ref.extensionId)) return false;
    return choice !== false || !hiddenNow(defaults, ref.id, ref.extensionId);
  };
  const known = ids.map((ref) => ({ ref, hidden: hiddenBefore(ref) }));
  const explicit = known.filter((entry) => entry.hidden).map((entry) => entry.ref.id);
  const shown = [
    ...known.filter((entry) => !entry.hidden).map((entry) => entry.ref.id),
    ...Object.keys(choices).filter((id) => choices[id] === false),
  ];
  // The menu's default hides (trusted and extensions') outlive the user's value, which replaces them.
  const defaultHides = (defaults.get(NAVIGATION_MENU)?.hidden ?? [])
    .map((rule) => rule.pattern)
    .filter((pattern) => !shown.some((id) => matchesIdPattern(id, [pattern])));
  return [
    ...new Set([
      ...userHidden.filter((item): item is string => typeof item === "string"),
      ...defaultHides,
      ...explicit,
    ]),
  ];
}

/**
 * Carries the layout state's old layout choices into the user's settings JSON: hidden and shown
 * views into `workbench.view.hidden` (after the user's own entries, for ids they don't name),
 * the navigation entries' hidden and shown choices into `workbench.menus.customizations`
 * (`sidebar/navigation`, see {@link navigationHiddenAfterMove}) and out of `workbench.view.hidden`,
 * moved views into `workbench.views.locations` (ids not there yet), the activity bar's order
 * (when the setting has none) and hidden items (added). Each slot is removed only once its keys
 * are written, in one edit, and the navigation ids stay hidden until then; a key the product
 * locks, one whose value doesn't fit its schema, or a settings JSON that doesn't parse keeps its
 * slot, which still applies, and a later call tries again.
 */
export function migrateLayoutIntent(
  store: LayoutStateStore,
  service: ConfigurationService = configurationService,
  navigation: readonly NavigationRef[] = [],
  policy?: Pick<ProductLayoutPolicy, "viewLocationsLocked" | "settled">,
  /** Whether the built-in extensions have started, so every navigation default is in. */
  extensionsStarted = true,
): LayoutIntentMigration {
  if (typeof window === "undefined" || store.isMemoryOnly()) return "none";
  const views = legacyViewChoices(store);
  const navigationSlot = legacyNavigationChoices(store);
  const locations = legacyViewLocations(store);
  const bar = legacyActivityBarChoices(store);
  const hasViews = Object.keys(views).length > 0;
  const hasLocations = Object.keys(locations).length > 0;
  const hasBar = bar.order.length > 0 || bar.hidden.length > 0;
  const slots = {
    views: store.get(LAYOUT_SLOTS.views),
    navigation: store.get(LAYOUT_SLOTS.hiddenNavigationEntries),
    locations: store.get(LAYOUT_SLOTS.viewLocations),
    bar: store.get(LAYOUT_SLOTS.activityBar),
  };
  const viewsHoldHidden =
    isRecord(slots.views) &&
    Object.values(slots.views).some((entry) => isRecord(entry) && "hidden" in entry);
  // The navigation ids the settings JSON names (the navigation's, not the views') move too.
  const navigationIds = new Set(navigation.map((ref) => ref.id));
  const settingBase = mergeBase(VIEW_HIDDEN_SETTING, service);
  const settingEntries = idListOf(settingBase?.value);
  const settingChoices = viewChoicesOf(settingEntries);
  // The navigation's hide moves only once the mount's product config has settled (its server
  // answer is in, so a lock is known) and the extensions have started (so every default is in).
  // Until then its ids keep hiding in `workbench.view.hidden`, and a lock on view locations
  // (which means it doesn't apply) keeps them as they are. A product lock on `workbench.view.hidden`
  // keeps them too: moving them would undo the lock's value (the slot stays, and doesn't apply).
  const navigationMovable = (): boolean =>
    extensionsStarted &&
    (policy?.settled() ?? true) &&
    !policy?.viewLocationsLocked() &&
    !service.isLocked(VIEW_HIDDEN_SETTING);
  const navigationLegacy: ViewChoices = {
    ...navigationSlot,
    ...Object.fromEntries(Object.entries(settingChoices).filter(([id]) => navigationIds.has(id))),
  };
  const navigationHeld = Object.keys(navigationLegacy).length > 0 && !navigationMovable();
  const navigationChoices: ViewChoices = navigationMovable() ? navigationLegacy : {};
  const navigationMoving = Object.keys(navigationChoices).length > 0;
  const settingNavigationIds = Object.keys(settingChoices).filter((id) => navigationIds.has(id));
  if (
    !hasViews &&
    !hasLocations &&
    !hasBar &&
    !viewsHoldHidden &&
    !navigationMoving &&
    !navigationHeld &&
    slots.navigation === undefined &&
    slots.locations === undefined &&
    slots.bar === undefined
  ) {
    return "none";
  }
  const writes: (readonly [readonly string[], unknown])[] = [];
  const done = {
    views: !hasViews || settingBase !== null,
    // The slot's choices stay (and keep applying) until they move.
    navigation: !navigationHeld && !navigationMoving,
    locations: !hasLocations,
    bar: !hasBar,
  };
  // The navigation's hiding moves into `sidebar/navigation.hidden` with the settings' other keys
  // in one edit; the ids stay in `workbench.view.hidden` (still hiding) until that edit lands.
  const menuBase = navigationMoving ? mergeBase(MENU_CUSTOMIZATIONS_SETTING, service) : null;
  const navigationWritable =
    menuBase !== null && (settingBase !== null || settingNavigationIds.length === 0);
  const navigationRefs: NavigationRef[] = [
    ...navigation,
    ...Object.keys(navigationChoices)
      .filter((id) => !navigationIds.has(id))
      .map((id) => ({ id, extensionId: "" })),
  ];
  // Checked again at the write: the policy and the extensions may have moved since the choices.
  const navigationNext =
    navigationWritable && navigationMovable()
      ? navigationHiddenAfterMove(navigationRefs, navigationChoices, service)
      : undefined;
  if (navigationNext !== undefined) done.navigation = true;
  if (settingBase !== null) {
    const moved = new Set(navigationNext === undefined ? [] : Object.keys(navigationChoices));
    const kept = settingEntries.filter((entry) => !moved.has(entry.replace(/^!/, "")));
    const named = new Set(Object.keys(settingChoices));
    const added = viewHiddenEntriesOf(
      Object.fromEntries(Object.entries(views).filter(([id]) => !named.has(id) && !moved.has(id))),
    );
    const next = [...kept, ...added];
    const unchanged =
      next.length === settingEntries.length &&
      next.every((entry, index) => entry === settingEntries[index]);
    if (!unchanged) writes.push([[VIEW_HIDDEN_SETTING], next]);
  }
  if (navigationNext !== undefined && menuBase !== null) {
    const menuValue = isRecord(menuBase.value) ? menuBase.value : {};
    const menu = isRecord(menuValue[NAVIGATION_MENU]) ? menuValue[NAVIGATION_MENU] : {};
    const current = Array.isArray(menu.hidden) ? menu.hidden : undefined;
    const unchanged =
      current !== undefined &&
      current.length === navigationNext.length &&
      current.every((item, index) => item === navigationNext[index]);
    // Only `sidebar/navigation.hidden` is written: the text's other members keep their comments.
    if (!unchanged) {
      writes.push([[MENU_CUSTOMIZATIONS_SETTING, NAVIGATION_MENU, "hidden"], navigationNext]);
    }
  }
  if (hasLocations) {
    const base = mergeBase(VIEW_LOCATIONS_SETTING, service);
    if (base) {
      const current = viewLocationsOf(base.value);
      const merged = { ...locations, ...(isRecord(base.value) ? base.value : {}) };
      if (Object.keys(merged).length > Object.keys(current).length || !isRecord(base.value)) {
        writes.push([[VIEW_LOCATIONS_SETTING], merged]);
      }
      done.locations = true;
    }
  }
  if (hasBar) {
    const orderBase = bar.order.length > 0 ? mergeBase(ACTIVITY_BAR_ORDER_SETTING, service) : null;
    const hiddenBase =
      bar.hidden.length > 0 ? mergeBase(ACTIVITY_BAR_HIDDEN_SETTING, service) : null;
    const orderReady = bar.order.length === 0 || orderBase !== null;
    const hiddenReady = bar.hidden.length === 0 || hiddenBase !== null;
    if (orderReady && hiddenReady) {
      if (orderBase && orderBase.value === undefined) {
        writes.push([[ACTIVITY_BAR_ORDER_SETTING], [...bar.order]]);
      }
      if (hiddenBase) {
        const current = idListOf(hiddenBase.value);
        const merged = idListOf([...current, ...bar.hidden]);
        if (merged.length > current.length) {
          writes.push([[ACTIVITY_BAR_HIDDEN_SETTING], merged]);
        }
      }
      done.bar = true;
    }
  }
  let persisted: boolean;
  try {
    persisted = service.updateUserPaths(writes);
  } catch (error) {
    warnKept(store, error);
    return "kept";
  }
  // Storage refused the settings JSON: the slots are all that holds the choices.
  if (!persisted) {
    warnKept(store, new Error("the browser's storage refused the settings JSON"));
    return "kept";
  }
  if (done.views && isRecord(slots.views)) {
    const kept: Record<string, unknown> = {};
    for (const [viewId, entry] of Object.entries(slots.views)) {
      if (!isRecord(entry)) continue;
      const { hidden: _hidden, ...rest } = entry;
      if (Object.keys(rest).length > 0) kept[viewId] = rest;
    }
    store.set(LAYOUT_SLOTS.views, Object.keys(kept).length > 0 ? kept : undefined);
  }
  if (done.navigation) store.set(LAYOUT_SLOTS.hiddenNavigationEntries, undefined);
  if (done.locations) store.set(LAYOUT_SLOTS.viewLocations, undefined);
  if (done.bar) store.set(LAYOUT_SLOTS.activityBar, undefined);
  return done.views && done.navigation && done.locations && done.bar ? "migrated" : "kept";
}

const warnedStores = new WeakSet<LayoutStateStore>();

function warnKept(store: LayoutStateStore, error: unknown): void {
  if (warnedStores.has(store)) return;
  warnedStores.add(store);
  console.warn(
    "[layout] the layout choices couldn't be moved into the settings JSON yet; they still apply",
    error,
  );
}

/** The stores whose old choices are being migrated: the mounted apps' layout states. */
const migratingStores = new Set<LayoutStateStore>();

/** Drops every mounted app's old moves (View: Reset View Locations), so none migrates back. */
export function clearLegacyViewLocations(): void {
  for (const store of migratingStores) store.set(LAYOUT_SLOTS.viewLocations, undefined);
}

/**
 * Migrates `store`'s old layout choices now and whenever its document is read again (a scope
 * change), the settings change (a settings JSON fixed by hand, a lock lifted) or the navigation's
 * entries change (an extension registered one, so its old hide moves too). Returns the removal.
 */
export function installLayoutIntentMigration(
  store: LayoutStateStore,
  service: ConfigurationService = configurationService,
  navigation: {
    entries?: () => readonly NavigationRef[];
    subscribe?: (listener: () => void) => () => void;
    /** The mount's product layout: a lock on view locations keeps the navigation's hides. */
    policy?: Pick<ProductLayoutPolicy, "viewLocationsLocked" | "settled" | "subscribe">;
    /** Resolves once the built-in extensions have started (their navigation defaults are in). */
    extensionsStarted?: Promise<unknown>;
  } = {},
): () => void {
  let running = false;
  let started = navigation.extensionsStarted === undefined;
  const run = () => {
    if (running) return;
    running = true;
    try {
      migrateLayoutIntent(store, service, navigation.entries?.() ?? [], navigation.policy, started);
    } finally {
      running = false;
    }
  };
  migratingStores.add(store);
  run();
  const stopStore = store.subscribe((change) => {
    // A whole new document (a scope change, a reset); the slots written are the shell's own.
    if (change.slots === undefined) run();
  });
  const stopSettings = service.onDidChangeConfiguration(run);
  // A product's lock (or its settled answer) can arrive after mount: the move is read again then.
  const stopNavigation = navigation.subscribe?.(run) ?? (() => {});
  const stopPolicy = navigation.policy?.subscribe(run) ?? (() => {});
  let removed = false;
  const markStarted = () => {
    if (removed) return;
    started = true;
    run();
  };
  navigation.extensionsStarted?.then(markStarted, markStarted);
  return () => {
    removed = true;
    migratingStores.delete(store);
    stopStore();
    stopSettings();
    stopNavigation();
    stopPolicy();
  };
}
