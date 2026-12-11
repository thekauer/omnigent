// Window-wide views: registers the views extensions contribute in the rail's view
// registry, keeps each view's title actions in step with the context keys, keeps
// each view's filter text per chat session, and backs `window.createTreeView`.
import { type ComposerItemRegistry, composerItems as windowComposerItems } from "./composerItems";
import {
  type ContributedTitleBarEntry,
  contributedTitleBarEntries,
  MAX_TITLE_BAR_ITEMS_PER_EXTENSION,
} from "@/workbench/titleBar";
import type * as omnigent from "omnigent";
import type {
  RailViewLocation,
  RailViewBadge,
  RailViewHandle,
  RailViewHost,
  RailViewMenuItem,
  RailViewNotice,
  RailSearchInputValue,
  RailViewProgress,
  RailViewRegistry,
  RailViewTag,
  RailViewTitleAction,
} from "@/shell/railViews";
import { isRailViewIconName } from "@/shell/railViewIcons";
import { type Disposable, EventEmitter } from "./base";
import { errorText } from "./progress";
import type { ContextKeyService } from "./contextKeys";
import {
  type ExtensionContributions,
  type ViewContribution,
  type ViewWelcomeContribution,
  OPEN_IN_SUBMENU,
  TOGGLE_FILTER_FIELDS_COMMAND,
} from "./contributions";
import { MAX_MENU_TITLE_LENGTH, MenuIds, TITLE_BAR_MENUS } from "@/menus/menuItems";
import { MenuRegistry } from "@/menus/menuRegistry";
import { type KeybindingSource, lookupPrimaryKeybinding } from "@/menus/keybindingLabels";
import { runMenuEntry } from "@/menus/menuRunner";
import type { ProductKeyedEntries } from "@/menus/productKeyedEntries";
import type { ProductMenusConfig } from "@/menus/productMenus";
import { productAllowsContribution, routeProductCommand } from "@/menus/productMenuRules";
import { plainTitle, titleSkeleton } from "@/menus/plainText";
import type { CommandCaller } from "./commands";
import { createTreeViewModel } from "./treeView";
import { planContentOf } from "./planContent";
import { commandIdProblem } from "./commands";
import {
  MARKDOWN_VIEW_LOADING,
  MAX_MARKDOWN_VIEWS_PER_EXTENSION,
  markdownViewContentOf,
} from "./markdownViewContent";
import { pullRequestContentOf } from "./pullRequestContent";
import { WORKSPACE_SETTING_NAMES } from "./workspaceService";
import {
  type ContributedWelcomeBlock,
  contributedHostWelcome,
  isHostWelcomeId,
  parseWelcomeContents,
  type WelcomeLine,
} from "./welcomeContents";
import {
  type ViewContainerRegistry,
  viewContainers as windowViewContainers,
} from "@/workbench/viewContainers";
import {
  builtInNavigationEntries,
  type ContributedNavigationEntry,
  contributedNavigation,
} from "@/workbench/sidebarNavigation";

const MAX_VIEW_TEXT = 200;
// Room for a status line that quotes a long search query.
const MAX_MESSAGE = 10_000;
const MAX_FILTER = 500;
/** Filter texts kept per view, most recently used last. */
const MAX_FILTER_SESSIONS = 100;
/** Sessions a plan view keeps its last content for, oldest dropped first. */
const MAX_PLAN_SNAPSHOTS = 32;
const NOTICES = new Set<RailViewNotice>(["agentAsleep", "sandboxOffline", "sandboxStarting"]);
const MAX_INPUT_TEXT = 4096;
const MAX_VALIDATION = 300;

/** A search input value with only the contributed options and fields, capped. */
function inputValueOf(
  value: unknown,
  contribution: ViewContribution["searchInput"],
): RailSearchInputValue {
  const record = (typeof value === "object" && value !== null ? value : {}) as {
    query?: unknown;
    options?: Record<string, unknown>;
    fields?: Record<string, unknown>;
  };
  const options = (record.options ?? {}) as Record<string, unknown>;
  const fields = (record.fields ?? {}) as Record<string, unknown>;
  return Object.freeze({
    query: typeof record.query === "string" ? record.query.slice(0, MAX_INPUT_TEXT) : "",
    options: Object.freeze(
      Object.fromEntries(
        (contribution?.options ?? []).map(({ id }) => [
          id,
          Object.hasOwn(options, id) && options[id] === true,
        ]),
      ),
    ),
    fields: Object.freeze(
      Object.fromEntries(
        (contribution?.fields ?? []).map(({ id }) => {
          const text = Object.hasOwn(fields, id) ? fields[id] : undefined;
          return [id, typeof text === "string" ? text.slice(0, MAX_INPUT_TEXT) : ""];
        }),
      ),
    ),
  });
}

/** Words a third party's shown name may not hold: they read as the host's. */
const HOST_NAME_WORDS = ["omnigent", "built-in", "builtin"];

/**
 * The name a third party's entries show (security rule 4): its display name as plain text,
 * unless it reads as the host's or the product's brand name; none (its id then) otherwise.
 */
function provenanceName(
  displayName: string,
  builtIn: boolean,
  brandNames: readonly string[],
): string | undefined {
  const name = plainTitle(displayName, MAX_MENU_TITLE_LENGTH);
  if (name === undefined || name === "") return undefined;
  const skeleton = titleSkeleton(name);
  const reserved = [...HOST_NAME_WORDS, ...brandNames].map(titleSkeleton).filter(Boolean);
  if (!builtIn && reserved.some((word) => skeleton.includes(word))) return undefined;
  return name;
}

/** A surface a menu is drawn on: its keys over the window's, its owner, its args. */
interface MenuSurface {
  readonly menuId: string;
  readonly overrides: Readonly<Record<string, string>>;
  readonly surfaceOwner: string | undefined;
  readonly args: unknown;
  /** The product policy of the mount the surface is drawn in (the window's active one when unset). */
  readonly product?: ProductMenusConfig;
  /** Makes the drawing mount the one a run reaches, before the run. */
  readonly enter?: () => void;
}

/** The most welcome blocks one extension draws on one host empty state (rule 7's caps). */
export const MAX_HOST_WELCOME_BLOCKS_PER_EXTENSION = 3;

/** The mount an action set is drawn in: its product policy, and how a run reaches it. */
export interface MountActionScope {
  readonly product: ProductMenusConfig;
  readonly enter: () => void;
}

/** How many inline buttons a third party draws per toolbar; the rest go to its "..." menu. */
export const MAX_THIRD_PARTY_INLINE_ITEMS = 2;

/** The built-in navigation entries' ids, lower-cased: no other extension's entry takes one. */
function reservedNavigationIds(): ReadonlySet<string> {
  return new Set(builtInNavigationEntries().map((entry) => entry.id.toLowerCase()));
}

function sameInput(left: RailSearchInputValue, right: RailSearchInputValue): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/** The part of the workspace service views follow: the session on screen. */
export interface ViewsWorkspace {
  readonly activeSessionId: string | undefined;
  readonly onDidChangeChangedFiles: omnigent.Event<unknown>;
}

export interface ViewsServiceOptions {
  registry: RailViewRegistry;
  /** Where contributed composer item groups go; the window's by default. */
  composerItems?: ComposerItemRegistry;
  /** Where contributed view containers go; the window's by default. */
  containers?: ViewContainerRegistry;
  /** Where other extensions' side bar navigation entries go; the window's by default. */
  navigation?: ProductKeyedEntries<ContributedNavigationEntry>;
  /** The commands and menu entries; a registry of the service's own by default. */
  menus?: MenuRegistry;
  /** The contributed keybindings, for the keys a menu entry shows. */
  keybindings?: KeybindingSource;
  /** The product's names, which a third party's provenance may not read as (none by default). */
  brandNames?: () => readonly string[];
  /** Whether the host owns `command`, so the app's shortcut for it may show (none by default). */
  isBuiltInCommand?: (command: string) => boolean;
  /** Where other extensions' `titleBar/*` entries go; the window's by default. */
  titleBar?: ProductKeyedEntries<ContributedTitleBarEntry>;
  /** Where the host empty states' contributed welcome blocks go; the window's by default. */
  hostWelcome?: ProductKeyedEntries<ContributedWelcomeBlock>;
  contextKeys: ContextKeyService;
  /** Runs a command with JSON arguments for an extension (the window's command registry). */
  executeCommand: (
    command: string,
    args: readonly unknown[],
    caller?: CommandCaller,
  ) => Promise<unknown>;
  /** Shows a failed title action, as VS Code shows a failed command. */
  showError: (message: string) => void;
  /** The workspace on screen; views keep their filter text per its session. */
  workspace?: ViewsWorkspace;
  /**
   * Whether a view's filter text is kept per chat session (`omnigent.workbench.persistViewState`).
   * Without it (or when it answers false) a session switch clears the filters, as upstream.
   */
  persistFilters?: () => boolean;
  /** Called whenever a view comes on screen, for host-side refreshes. */
  onViewShown?: (viewId: string) => void;
  /**
   * Registers each view's `<view id>.focus` command (VS Code's); it resolves to
   * whether the workspace on screen could reveal the view.
   */
  registerFocusCommand?: (
    extensionId: string,
    command: string,
    viewId: string,
    builtIn: boolean,
  ) => Disposable;
}

interface TreeViewEntry {
  readonly owner: object;
  /** Fires with the absolute folder the user picked in the location bar. */
  readonly locationPicked: EventEmitter<string>;
  readonly visibility: EventEmitter<omnigent.TreeViewVisibilityChangeEvent>;
  readonly filterChanged: EventEmitter<string>;
  /** The filter text last delivered, to fire only on a real change. */
  lastFilter: string;
  /** JSON of the filter fields last delivered. */
  lastFields: string;
  readonly inputChanged: EventEmitter<RailSearchInputValue>;
  readonly inputAccepted: EventEmitter<RailSearchInputValue>;
  /** The search input value last delivered. */
  lastInput: RailSearchInputValue | undefined;
  /** Whether the input can be submitted now (enabled and valid). */
  canAccept: () => boolean;
  /** Tells the drawn tree to reload, as when the workspace on screen changed. */
  readonly refresh: () => void;
}

interface ViewEntry {
  readonly extensionId: string;
  readonly handle: RailViewHandle;
  /** JSON of the actions last published, to skip no-op updates. */
  actionsKey: string;
  /** JSON of the welcome contents last published. */
  welcomeKey: string;
  tree: TreeViewEntry | undefined;
  /** The plan view's visibility events, while it has one. */
  plan: { readonly visibility: EventEmitter<omnigent.TreeViewVisibilityChangeEvent> } | undefined;
  /** How many drawn copies of the view are on screen. */
  shown: number;
  /** Filter text per chat session ("" key without one). */
  readonly filters: Map<string, string>;
  /** The filter's extra field values per chat session. */
  readonly filterFields: Map<string, Readonly<Record<string, string>>>;
  /** The contributed extra field ids of the filter. */
  readonly filterFieldIds: readonly string[];
  readonly searchInput: ViewContribution["searchInput"];
  /** Search input values per chat session. */
  readonly inputs: Map<string, RailSearchInputValue>;
  /** Running view progress, latest last, with the chat session each started in. */
  readonly progress: RailViewProgress[];
}

/** Keeps at most {@link MAX_FILTER_SESSIONS} entries, dropping the least recently set. */
function trimSessions(map: Map<string, unknown>): void {
  while (map.size > MAX_FILTER_SESSIONS) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/** The largest badge count kept; a badge draws `99+` past 99. */
export const MAX_BADGE_VALUE = 1_000_000;

function badgeOf(value: unknown): RailViewBadge | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const {
    value: count,
    tooltip,
    label,
    tone,
  } = value as { value?: unknown; tooltip?: unknown; label?: unknown; tone?: unknown };
  if (typeof count !== "number" || !Number.isFinite(count)) return undefined;
  const text = typeof label === "string" && label !== "" ? label.slice(0, 12) : undefined;
  return Object.freeze({
    // A count past any list's: capped, so it stays a number the badge can draw.
    value: Math.min(MAX_BADGE_VALUE, Math.max(0, Math.floor(count))),
    tooltip: typeof tooltip === "string" ? tooltip.slice(0, MAX_VIEW_TEXT) : "",
    ...(text === undefined ? {} : { label: text }),
    ...(tone === "success" || tone === "muted" ? { tone: tone as "success" | "muted" } : {}),
  });
}

function textOf(value: unknown, max: number): string | undefined {
  return typeof value === "string" ? value.slice(0, max) : undefined;
}

function tagOf(value: unknown): RailViewTag | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { text, tooltip, icon } = value as { text?: unknown; tooltip?: unknown; icon?: unknown };
  const label = textOf(text, 40);
  if (!label) return undefined;
  return Object.freeze({
    text: label,
    tooltip: textOf(tooltip, MAX_VIEW_TEXT),
    icon: isRailViewIconName(icon) ? icon : undefined,
  });
}

const sessionKey = (sessionId: string | undefined) => sessionId ?? "";
const NO_FIELDS: Readonly<Record<string, string>> = Object.freeze({});

/** Field values with only the contributed ids, capped. */
function fieldValuesOf(value: unknown, ids: readonly string[]): Readonly<Record<string, string>> {
  const record = (typeof value === "object" && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  return Object.freeze(
    Object.fromEntries(
      ids.map((id) => {
        const text = Object.hasOwn(record, id) ? record[id] : undefined;
        return [id, typeof text === "string" ? text.slice(0, MAX_FILTER) : ""];
      }),
    ),
  );
}

function locationOf(value: unknown): RailViewLocation | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { path, root, error, floor } = value as {
    path?: unknown;
    root?: unknown;
    error?: unknown;
    floor?: unknown;
  };
  if (typeof path !== "string" || path === "" || typeof root !== "string" || root === "") {
    return undefined;
  }
  return Object.freeze({
    path: path.slice(0, 4096),
    root: root.slice(0, 4096),
    error: textOf(error, MAX_VIEW_TEXT * 5) || undefined,
    // Only a string floor: the bar reads it as a path to stay within.
    ...(typeof floor === "string" && floor !== "" ? { floor: floor.slice(0, 4096) } : {}),
  });
}

const CONTEXT_REFERENCE = /\$\{([A-Za-z0-9_.:-]{1,128})\}/g;

/** The `config.*` keys every extension's tooltips may read: the host's own settings. */
const SHARED_TOOLTIP_KEYS: ReadonlySet<string> = new Set(
  WORKSPACE_SETTING_NAMES.map((name) => `config.${name}`),
);

/**
 * What an extension's tooltips may read: its own keys (`<extension id>.*`), the
 * `view` being drawn and the host's settings, never another extension's keys.
 */
function tooltipLookup(
  extensionId: string,
  lookup: (key: string) => unknown,
): (key: string) => unknown {
  const own = `${extensionId}.`;
  return (key) =>
    key === "view" || key.startsWith(own) || SHARED_TOOLTIP_KEYS.has(key) ? lookup(key) : undefined;
}

/** A menu tooltip with each `${context key}` replaced by the key's value, so it can name counts. */
function interpolate(
  text: string | undefined,
  lookup: (key: string) => unknown,
): string | undefined {
  if (text === undefined) return undefined;
  return text
    .replace(CONTEXT_REFERENCE, (_, key: string) => {
      const value = lookup(key);
      return value === undefined || value === null ? "" : String(value);
    })
    .slice(0, MAX_VIEW_TEXT);
}

/** JSON of the parts of title actions a drawn bar shows, to skip no-op updates. */
/** What an entry draws that can change while its id stays. */
function itemKeyOf(item: RailViewMenuItem | RailViewTitleAction): unknown[] {
  return [item.id, item.title, item.icon, item.toggled, item.enabled, item.keybinding];
}

function actionsKeyOf(actions: readonly RailViewTitleAction[]): string {
  return JSON.stringify(
    actions.map((action) => [
      action.id,
      action.kind,
      action.title,
      action.tooltip,
      action.icon,
      action.toggled,
      action.tone,
      action.group,
      action.overflowGroup,
      action.provenance,
      ...itemKeyOf(action),
      action.alt === undefined ? undefined : itemKeyOf(action.alt),
      action.items?.map(itemKeyOf),
    ]),
  );
}

/** The first `max` entries of each extension. */
function capPerExtension<Entry extends { readonly extensionId: string }>(
  entries: readonly Entry[],
  max: number,
): Entry[] {
  const counts = new Map<string, number>();
  return entries.filter((entry) => {
    const count = (counts.get(entry.extensionId) ?? 0) + 1;
    counts.set(entry.extensionId, count);
    return count <= max;
  });
}

export class ViewsService {
  private readonly options: ViewsServiceOptions;
  private readonly views = new Map<string, ViewEntry>();
  /** Every extension's commands, menu entries and submenus (the window's menu registry). */
  private readonly menuRegistry: MenuRegistry;
  private readonly welcome: { extensionId: string; entry: ViewWelcomeContribution }[] = [];
  /** JSON of the container title actions last published. */
  private containerActionsKey = "";
  /** The loaded extensions' display names, for provenance. */
  private readonly displayNames = new Map<string, string>();
  private readonly unsubscribe: () => void;
  private readonly navigation: ProductKeyedEntries<ContributedNavigationEntry>;
  private readonly titleBar: ProductKeyedEntries<ContributedTitleBarEntry>;
  private readonly hostWelcome: ProductKeyedEntries<ContributedWelcomeBlock>;
  private workspaceSession: string | undefined;

  constructor(options: ViewsServiceOptions) {
    this.options = options;
    this.menuRegistry = options.menus ?? new MenuRegistry();
    // The context keys' owner check reads the loaded extensions from here.
    options.contextKeys.setExtensionIds(() => this.menuRegistry.loadedExtensions());
    const subscription = options.contextKeys.onDidChange(() => this.refreshActions());
    // A product policy change (the active mount's) changes what the window's stores draw.
    const registrySubscription = this.menuRegistry.onDidChange(() => this.refreshActions());
    this.navigation = options.navigation ?? contributedNavigation;
    this.titleBar = options.titleBar ?? contributedTitleBarEntries;
    this.navigation.setResolver((product) => this.navigationEntries(product));
    this.titleBar.setResolver((product) => this.titleBarEntries(product));
    this.hostWelcome = options.hostWelcome ?? contributedHostWelcome;
    this.hostWelcome.setResolver((product) => this.hostWelcomeEntries(product));
    // The settings' menu hiding and order changes what every menu draws.
    const customizationsSubscription = this.menuRegistry.onDidChangeCustomizations(() =>
      this.refreshActions(),
    );
    this.workspaceSession = options.workspace?.activeSessionId;
    const workspaceSubscription = options.workspace?.onDidChangeChangedFiles(() =>
      this.workspaceChanged(),
    );
    this.unsubscribe = () => {
      subscription.dispose();
      registrySubscription();
      customizationsSubscription();
      workspaceSubscription?.dispose();
    };
  }

  /** The commands and menu entries every extension contributed. */
  get menus(): MenuRegistry {
    return this.menuRegistry;
  }

  private get containers(): ViewContainerRegistry {
    return this.options.containers ?? windowViewContainers;
  }

  /** VS Code's `view.<id>.visible`: a drawn copy of the view is on screen. */
  private setVisibleKey(viewId: string, visible: boolean): void {
    try {
      this.options.contextKeys.setHost(`view.${viewId}.visible`, visible ? true : undefined);
    } catch {
      // A view id too long for a context key: `when` can't read it.
    }
  }

  private currentSession(): string | undefined {
    return this.options.workspace?.activeSessionId;
  }

  /** Stores a view's search input for a session, and tells its tree when that session is on screen. */
  private writeSearchInput(
    view: ViewEntry,
    sessionId: string | undefined,
    value: RailSearchInputValue,
  ): void {
    if (!view.searchInput) return;
    const key = sessionKey(sessionId);
    const input = inputValueOf(value, view.searchInput);
    view.inputs.delete(key);
    view.inputs.set(key, input);
    trimSessions(view.inputs);
    const tree = view.tree;
    if (
      tree &&
      key === sessionKey(this.currentSession()) &&
      (!tree.lastInput || !sameInput(tree.lastInput, input))
    ) {
      tree.lastInput = input;
      tree.inputChanged.fire(input);
    }
  }

  /** Another workspace came on screen: filters follow it, and drawn trees re-check their data. */
  private workspaceChanged(): void {
    const session = this.currentSession();
    if (session === this.workspaceSession) return;
    this.workspaceSession = session;
    const keepFilters = this.options.persistFilters?.() === true;
    for (const entry of this.views.values()) {
      // Not kept per session: the next session's search starts empty.
      if (!keepFilters) entry.filters.clear();
      const tree = entry.tree;
      if (!tree) continue;
      const filter = entry.filters.get(sessionKey(session)) ?? "";
      const fieldsKey = JSON.stringify(this.fieldsFor(entry, session));
      if (filter !== tree.lastFilter || fieldsKey !== tree.lastFields) {
        tree.lastFilter = filter;
        tree.lastFields = fieldsKey;
        tree.filterChanged.fire(filter);
      }
      if (entry.searchInput) {
        const input = this.inputFor(entry, session);
        if (!tree.lastInput || !sameInput(input, tree.lastInput)) {
          tree.lastInput = input;
          tree.inputChanged.fire(input);
        }
      }
      tree.refresh();
    }
  }

  private fieldsFor(entry: ViewEntry, sessionId: string | undefined) {
    return entry.filterFields.get(sessionKey(sessionId)) ?? fieldValuesOf({}, entry.filterFieldIds);
  }

  private inputFor(entry: ViewEntry, sessionId: string | undefined): RailSearchInputValue {
    return entry.inputs.get(sessionKey(sessionId)) ?? inputValueOf(undefined, entry.searchInput);
  }

  private viewHost(viewId: string, entry: () => ViewEntry | undefined): RailViewHost {
    return Object.freeze({
      getFilter: (sessionId: string | undefined) =>
        entry()?.filters.get(sessionKey(sessionId)) ?? "",
      setFilter: (sessionId: string | undefined, text: string) => {
        const view = entry();
        if (!view) return;
        const key = sessionKey(sessionId);
        const value = String(text).slice(0, MAX_FILTER);
        view.filters.delete(key);
        if (value !== "") view.filters.set(key, value);
        trimSessions(view.filters);
        const tree = view.tree;
        if (tree && key === sessionKey(this.currentSession()) && tree.lastFilter !== value) {
          tree.lastFilter = value;
          tree.filterChanged.fire(value);
        }
      },
      getFilterFields: (sessionId: string | undefined) => {
        const view = entry();
        return view ? this.fieldsFor(view, sessionId) : NO_FIELDS;
      },
      setFilterFields: (
        sessionId: string | undefined,
        fields: Readonly<Record<string, string>>,
      ) => {
        const view = entry();
        if (!view || view.filterFieldIds.length === 0) return;
        const key = sessionKey(sessionId);
        const values = fieldValuesOf(fields, view.filterFieldIds);
        view.filterFields.delete(key);
        view.filterFields.set(key, values);
        trimSessions(view.filterFields);
        const tree = view.tree;
        const json = JSON.stringify(values);
        if (tree && key === sessionKey(this.currentSession()) && tree.lastFields !== json) {
          tree.lastFields = json;
          tree.filterChanged.fire(tree.lastFilter);
        }
      },
      navigate: (sessionId: string | undefined, path: string) => {
        const tree = entry()?.tree;
        if (!tree || typeof path !== "string" || path === "") return;
        if (sessionKey(sessionId) !== sessionKey(this.currentSession())) return;
        tree.locationPicked.fire(path.slice(0, 4096));
      },
      reportVisible: () => {
        const view = entry();
        if (!view) return () => {};
        view.shown += 1;
        if (view.shown === 1) {
          view.tree?.visibility.fire({ visible: true });
          view.plan?.visibility.fire({ visible: true });
          this.setVisibleKey(viewId, true);
        }
        this.options.onViewShown?.(viewId);
        let done = false;
        return () => {
          if (done) return;
          done = true;
          view.shown -= 1;
          if (view.shown === 0) {
            view.tree?.visibility.fire({ visible: false });
            view.plan?.visibility.fire({ visible: false });
            if (this.views.get(viewId) === view) this.setVisibleKey(viewId, false);
          }
        };
      },
      runCommand: (command: string, args: readonly unknown[] = []) => {
        // A link of a view that is gone runs nothing: never as the host.
        const extensionId = entry()?.extensionId;
        if (extensionId === undefined) return;
        // A command whose `enablement` doesn't hold runs from no link either.
        if (!this.menuRegistry.isEnabled(command, this.options.contextKeys.lookup())) return;
        this.options.executeCommand(command, args, { extensionId }).catch((error: unknown) => {
          this.options.showError(`${command}: ${errorText(error)}`);
        });
      },
      runCommandForResult: async (command: string, args: readonly unknown[] = []) => {
        const extensionId = entry()?.extensionId;
        if (extensionId === undefined) return { ok: false };
        if (!this.menuRegistry.isEnabled(command, this.options.contextKeys.lookup())) {
          return { ok: false };
        }
        try {
          return {
            ok: true,
            value: await this.options.executeCommand(command, args, { extensionId }),
          };
        } catch (error) {
          this.options.showError(`${command}: ${errorText(error)}`);
          return { ok: false };
        }
      },
      getSearchInput: (sessionId: string | undefined) => {
        const view = entry();
        return view ? this.inputFor(view, sessionId) : inputValueOf(undefined, undefined);
      },
      setSearchInput: (sessionId: string | undefined, value: RailSearchInputValue) => {
        const view = entry();
        if (view) this.writeSearchInput(view, sessionId, value);
      },
      subscribeSearchInput: (
        sessionId: string | undefined,
        listener: (value: RailSearchInputValue) => void,
      ) => {
        const tree = entry()?.tree;
        if (!tree) return () => {};
        const key = sessionKey(sessionId);
        const subscription = tree.inputChanged.event((value) => {
          if (key === sessionKey(this.currentSession())) listener(value);
        });
        return () => subscription.dispose();
      },
      acceptSearchInput: (sessionId: string | undefined) => {
        const view = entry();
        const tree = view?.tree;
        if (
          !view?.searchInput ||
          !tree ||
          sessionKey(sessionId) !== sessionKey(this.currentSession())
        ) {
          return;
        }
        if (!tree.canAccept()) return;
        tree.inputAccepted.fire(this.inputFor(view, sessionId));
      },
    });
  }

  /** Registers an extension's views, commands and menus; returns their removal. */
  addExtension(
    extensionId: string,
    contributions: ExtensionContributions,
    { builtIn = false, displayName }: { builtIn?: boolean; displayName?: string } = {},
  ): () => void {
    const added: string[] = [];
    if (displayName !== undefined) {
      const name = provenanceName(displayName, builtIn, this.options.brandNames?.() ?? []);
      if (name !== undefined) this.displayNames.set(extensionId, name);
    }
    const focusCommands: Disposable[] = [];
    if (!builtIn) {
      // The built-in entries' ids are the host's rows: another extension's entry can't take one.
      const reserved = reservedNavigationIds();
      for (const item of contributions.navigationMenu) {
        if (reserved.has(item.command.toLowerCase())) {
          console.warn(
            `[omnigent-extensions] ${extensionId}: sidebar/navigation entry ${item.command} is a built-in entry; ignoring it`,
          );
        }
      }
    }
    const removeMenus = this.menuRegistry.addExtension(
      extensionId,
      {
        commands: contributions.commands,
        menus: contributions.menus,
        submenus: contributions.submenus,
      },
      { builtIn },
    );
    for (const entry of contributions.viewsWelcome) this.welcome.push({ extensionId, entry });
    const composerRegistry = this.options.composerItems ?? windowComposerItems;
    const removeComposerGroups = composerRegistry.registerGroups(
      extensionId,
      contributions.composerItemGroups,
    );
    const removeComposerBuiltIns = builtIn
      ? composerRegistry.registerBuiltIns(contributions.composerItems)
      : () => {};
    const removeContainers = contributions.viewsContainers.map((container) =>
      this.containers.register({ ...container, extensionId, builtIn }),
    );
    for (const view of contributions.views) {
      if (this.views.has(view.id) || this.options.registry.get(view.id)) {
        console.warn(`[omnigent-extensions] ${extensionId}: view ${view.id} already exists`);
        continue;
      }
      if (!this.containers.get(view.containerId)) {
        console.warn(
          `[omnigent-extensions] ${extensionId}: unknown view container "${view.containerId}" for view ${view.id}; ignoring it`,
        );
        continue;
      }
      const handle = this.options.registry.register(
        {
          id: view.id,
          extensionId,
          name: view.name,
          icon: view.icon,
          ...(view.builtInTab === undefined ? {} : { builtInTab: view.builtInTab }),
          ...(view.filter === undefined ? {} : { filter: view.filter }),
          ...(view.searchInput === undefined ? {} : { searchInput: view.searchInput }),
          ...(view.location ? { locationBar: true } : {}),
          containerId: view.containerId,
          ...(view.when === undefined ? {} : { when: view.when }),
          ...(view.visibility === undefined ? {} : { visibility: view.visibility }),
          ...(view.contextualTitle === undefined ? {} : { contextualTitle: view.contextualTitle }),
          ...(view.initialSize === undefined ? {} : { initialSize: view.initialSize }),
          ...(view.builtInView === undefined ? {} : { builtInView: view.builtInView }),
        },
        view.order,
      );
      const entry: ViewEntry = {
        extensionId,
        handle,
        actionsKey: "",
        welcomeKey: "[]",
        tree: undefined,
        plan: undefined,
        shown: 0,
        filters: new Map(),
        filterFields: new Map(),
        filterFieldIds: (view.filter?.fields ?? []).map((field) => field.id),
        searchInput: view.searchInput,
        inputs: new Map(),
        progress: [],
      };
      this.views.set(view.id, entry);
      handle.update({
        host: this.viewHost(view.id, () => (this.views.get(view.id) === entry ? entry : undefined)),
      });
      added.push(view.id);
      const focus = this.options.registerFocusCommand?.(
        extensionId,
        `${view.id}.focus`,
        view.id,
        builtIn,
      );
      if (focus) focusCommands.push(focus);
    }
    this.refreshActions();
    return () => {
      removeComposerGroups();
      removeComposerBuiltIns();
      for (const remove of removeContainers) remove();
      for (let index = this.welcome.length - 1; index >= 0; index -= 1) {
        if (this.welcome[index].extensionId === extensionId) this.welcome.splice(index, 1);
      }
      removeMenus();
      if (!this.menuRegistry.loadedExtensions().has(extensionId))
        this.displayNames.delete(extensionId);
      for (const focus of focusCommands) focus.dispose();
      for (const viewId of added) {
        if ((this.views.get(viewId)?.shown ?? 0) > 0) this.setVisibleKey(viewId, false);
        this.views.get(viewId)?.handle.dispose();
        this.views.delete(viewId);
      }
      this.markdownViews.delete(extensionId);
      this.refreshActions();
    };
  }

  /**
   * The extension finished activating, or failed (`error`): its views stop
   * showing as loading, and a failure shows as the views' error state.
   */
  extensionSettled(extensionId: string, error?: string): void {
    for (const entry of this.views.values()) {
      if (entry.extensionId === extensionId) {
        entry.handle.update({ loading: false, ...(error === undefined ? {} : { error }) });
      }
    }
  }

  /**
   * Shows `title` as progress in `viewId` (a view of `extensionId`) until the
   * returned function is called; throws for a view it did not contribute.
   */
  beginProgress(extensionId: string, viewId: string, title: string): () => void {
    const entry = this.views.get(viewId);
    if (!entry || entry.extensionId !== extensionId) {
      throw new Error(`no view with id '${viewId}' is contributed by ${extensionId}`);
    }
    const progress: RailViewProgress = Object.freeze({
      title: title.slice(0, MAX_VIEW_TEXT),
      sessionId: this.currentSession(),
    });
    entry.progress.push(progress);
    entry.handle.update({ progress: Object.freeze([...entry.progress]) });
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const index = entry.progress.indexOf(progress);
      if (index >= 0) entry.progress.splice(index, 1);
      entry.handle.update({ progress: Object.freeze([...entry.progress]) });
    };
  }

  /**
   * Runs a menu entry, for the extension whose entry it is: resolved again under the surface's
   * keys at the click, so an entry gone, disabled or without its `alt` runs nothing.
   */
  private runner(
    surface: MenuSurface,
    path: readonly string[],
    title: string,
    alt = false,
  ): () => Promise<void> {
    return () => {
      surface.enter?.();
      return runMenuEntry(
        this.menuRegistry,
        { menuId: surface.menuId, path, alt },
        {
          lookup: this.options.contextKeys.lookup(surface.overrides),
          ...(surface.surfaceOwner === undefined ? {} : { surfaceOwner: surface.surfaceOwner }),
          ...(surface.product === undefined ? {} : { product: surface.product }),
        },
        surface.args,
        this.options.executeCommand,
      ).then(
        () => undefined,
        (error: unknown) => {
          this.options.showError(`${title}: ${errorText(error)}`);
        },
      );
    };
  }

  /** The view/title actions of `viewId` under the current context keys (and `mount`'s policy). */
  titleActions(viewId: string, mount?: MountActionScope): RailViewTitleAction[] {
    return this.menuActions(
      MenuIds.viewTitle,
      { view: viewId },
      this.views.get(viewId)?.extensionId,
      mount,
    );
  }

  /** The viewContainer/title actions of `containerId` under the current context keys (and `mount`'s policy). */
  containerTitleActions(containerId: string, mount?: MountActionScope): RailViewTitleAction[] {
    return this.menuActions(
      MenuIds.viewContainerTitle,
      { viewContainer: containerId },
      this.containers.get(containerId)?.extensionId,
      mount,
    );
  }

  private menuActions(
    menuId: string,
    overrides: Readonly<Record<string, string>>,
    surfaceOwner: string | undefined,
    mount?: MountActionScope,
  ): RailViewTitleAction[] {
    const lookup = this.options.contextKeys.lookup(overrides);
    const surface: MenuSurface = {
      menuId,
      overrides,
      surfaceOwner,
      args: undefined,
      ...(mount === undefined ? {} : { product: mount.product, enter: mount.enter }),
    };
    const actions: RailViewTitleAction[] = [];
    const items = this.menuRegistry.resolve(menuId, {
      lookup,
      ...(surfaceOwner === undefined ? {} : { surfaceOwner }),
      ...(mount === undefined ? {} : { product: mount.product }),
    });
    // A third party draws at most this many inline buttons per toolbar (security rule 6).
    const inlineCounts = new Map<string, number>();
    const windowLookup = this.options.contextKeys.lookup();
    const keysOf = (command: string) => {
      // The window's keys, as a key press dispatches with: never the surface's overrides.
      const keys = lookupPrimaryKeybinding(
        command,
        windowLookup,
        this.options.keybindings,
        undefined,
        this.options.isBuiltInCommand,
      );
      return keys.length === 0 ? {} : { keybinding: Object.freeze(keys) };
    };
    for (const item of items) {
      const tooltipKeys = tooltipLookup(item.extensionId, lookup);
      let group: RailViewTitleAction["group"] =
        item.groupName === "navigation" || item.groupName === "filter"
          ? item.groupName
          : "overflow";
      if (group !== "overflow" && !item.privileged) {
        const count = (inlineCounts.get(item.extensionId) ?? 0) + 1;
        inlineCounts.set(item.extensionId, count);
        if (count > MAX_THIRD_PARTY_INLINE_ITEMS) group = "overflow";
      }
      const placement = {
        group,
        ...(group === "overflow"
          ? { overflowGroup: item.privileged ? item.groupName : `~${item.extensionId}` }
          : {}),
        ...(item.privileged ? {} : this.provenanceOf(item.extensionId)),
      };
      const tone = item.tone === "warning" ? item.tone : undefined;
      const id = item.id;
      if (id === TOGGLE_FILTER_FIELDS_COMMAND || id === OPEN_IN_SUBMENU) {
        // Controls the host draws itself: the filter's fields toggle, the Open In menu.
        actions.push({
          id,
          kind: id === OPEN_IN_SUBMENU ? "openIn" : "filterFields",
          title: id === OPEN_IN_SUBMENU ? "Open in" : "Files to include / exclude",
          tooltip: interpolate(item.tooltip, tooltipKeys),
          icon: undefined,
          toggled: undefined,
          tone: undefined,
          ...placement,
          run: () => Promise.resolve(),
        });
        continue;
      }
      if (item.submenu !== undefined) {
        const entries: RailViewMenuItem[] = (item.items ?? [])
          .filter((entry) => entry.submenu === undefined && entry.command !== "")
          .map((entry) => ({
            id: entry.command,
            title: entry.title,
            icon: entry.icon,
            toggled: entry.toggled,
            run: this.runner(surface, [id, entry.id], entry.title),
            ...(entry.enabled ? {} : { enabled: false }),
            ...keysOf(entry.command),
          }));
        actions.push({
          id,
          title: item.title,
          tooltip: interpolate(item.tooltip, tooltipKeys),
          icon: item.icon,
          toggled: undefined,
          tone,
          ...placement,
          run: () => Promise.resolve(),
          items: entries,
        });
        continue;
      }
      const alt = item.alt;
      actions.push({
        id,
        title: item.title,
        tooltip: interpolate(item.tooltip, tooltipKeys),
        icon: item.icon,
        toggled: item.toggled,
        tone,
        ...placement,
        run: this.runner(surface, [id], item.title),
        ...(item.enabled ? {} : { enabled: false }),
        ...keysOf(item.command),
        ...(alt === undefined
          ? {}
          : {
              alt: {
                id: alt.command,
                title: alt.title,
                icon: alt.icon,
                toggled: alt.toggled,
                run: this.runner(surface, [id], alt.title, true),
                ...(alt.enabled ? {} : { enabled: false }),
                ...keysOf(alt.command),
              },
            }),
      });
    }
    return actions;
  }

  /** The sanitized display name a third party's entries show (none when it reads as the host's). */
  displayNameOf(extensionId: string): string | undefined {
    return this.displayNames.get(extensionId);
  }

  /** A third party's name for its entries on another's surface (security rule 4): its id, else. */
  private provenanceOf(extensionId: string): { provenance: string } {
    return { provenance: this.displayNames.get(extensionId) ?? extensionId };
  }

  /** The side bar's contributed navigation entries under `product` (a mount's policy). */
  private navigationEntries(product: ProductMenusConfig): ContributedNavigationEntry[] {
    const lookup = this.options.contextKeys.lookup();
    const reserved = reservedNavigationIds();
    return this.menuRegistry
      .resolve(MenuIds.sidebarNavigation, { lookup, includeInactive: true, product })
      .filter(
        (item) => !item.builtIn && item.command !== "" && !reserved.has(item.command.toLowerCase()),
      )
      .map((item) => ({
        id: item.command,
        title: item.title,
        icon: item.icon,
        when: item.when,
        extensionId: item.extensionId,
        builtIn: false,
        active: item.active,
        provenance: this.provenanceOf(item.extensionId).provenance,
        // Its own `@order` (a manifest's or the settings') orders it; none keeps the registry's.
        order: (item.group ?? "").includes("@") ? item.order : undefined,
      }));
  }

  /** The title bar's contributed command entries under `product` (a mount's policy). */
  private titleBarEntries(product: ProductMenusConfig): ContributedTitleBarEntry[] {
    const lookup = this.options.contextKeys.lookup();
    // The title bar is a host toolbar with no "..." menu: a third party's buttons past its
    // inline cap in a region aren't drawn (security rule 6).
    const items = Object.entries(TITLE_BAR_MENUS).flatMap(([menuId, region]) => {
      const drawn = new Map<string, number>();
      return (
        this.menuRegistry
          .resolve(menuId, { lookup, includeInactive: true, product })
          // A built-in command's entry draws here like a third party's, under its `when`.
          .filter((item) => item.command !== "")
          .filter((item) => {
            if (!item.active) return true;
            const count = (drawn.get(item.extensionId) ?? 0) + 1;
            drawn.set(item.extensionId, count);
            return count <= MAX_THIRD_PARTY_INLINE_ITEMS;
          })
          .map((item) => ({ extensionId: item.extensionId, item, region }))
      );
    });
    return capPerExtension(items, MAX_TITLE_BAR_ITEMS_PER_EXTENSION).map(
      ({ extensionId, item, region }) => ({
        region,
        command: item.command,
        builtInItem: undefined,
        title: item.title,
        icon: item.icon,
        tooltip: item.tooltip,
        when: item.when,
        extensionId,
        group: item.group,
        active: item.active,
        builtIn: item.builtIn,
        ...this.provenanceOf(extensionId),
      }),
    );
  }

  /**
   * The host empty states' welcome blocks under `product`: each block whose `when` holds, that the
   * product's `contributions` takes from its extension, with the links of the commands the product
   * doesn't hide (menus plan, "Product control"; a welcome is keyed by its host id there).
   */
  private hostWelcomeEntries(product: ProductMenusConfig): ContributedWelcomeBlock[] {
    const lookup = this.options.contextKeys.lookup();
    const blocks: ContributedWelcomeBlock[] = [];
    // Blocks drawn per extension and host id: past the cap an extension's further blocks are left out.
    const drawn = new Map<string, number>();
    for (const { extensionId, entry } of this.welcome) {
      if (!isHostWelcomeId(entry.view)) continue;
      if (entry.when && !entry.when.evaluate(lookup)) continue;
      if (!productAllowsContribution(product, entry.view, extensionId)) continue;
      const drawnKey = JSON.stringify([extensionId, entry.view]);
      if ((drawn.get(drawnKey) ?? 0) >= MAX_HOST_WELCOME_BLOCKS_PER_EXTENSION) continue;
      // A link's target is the product's route for its command (a replacement in place; a hidden
      // command refused), and must be a command its owner declares or a built-in.
      const target = (command: string): string | undefined => {
        const route = routeProductCommand(product, command);
        if ("refused" in route) return undefined;
        return this.menuRegistry.commandInfo(route.command) !== undefined
          ? route.command
          : undefined;
      };
      const lines = parseWelcomeContents(entry.contents).flatMap((line): WelcomeLine[] => {
        if (line.button) {
          const command = target(line.button.command);
          return command === undefined ? [] : [{ ...line, button: { ...line.button, command } }];
        }
        // A link that doesn't run keeps its text, as a plain part.
        const parts = line.parts.map((part) => {
          if (part.command === undefined) return part;
          const command = target(part.command);
          return command === undefined ? { id: part.id, text: part.text } : { ...part, command };
        });
        return [{ ...line, parts }];
      });
      if (lines.length === 0) continue;
      drawn.set(drawnKey, (drawn.get(drawnKey) ?? 0) + 1);
      blocks.push(
        Object.freeze({
          hostId: entry.view,
          extensionId,
          key: `${extensionId}:${blocks.length}`,
          lines: Object.freeze(lines),
          run: (command: string) => this.runWelcomeLink(extensionId, command),
        }),
      );
    }
    return blocks;
  }

  /** Runs a welcome link's command for the extension whose welcome it is, if it is enabled. */
  private runWelcomeLink(extensionId: string, command: string): void {
    if (!this.menuRegistry.isEnabled(command, this.options.contextKeys.lookup())) return;
    this.options.executeCommand(command, [], { extensionId }).catch((error: unknown) => {
      this.options.showError(`${command}: ${errorText(error)}`);
    });
  }

  private refreshActions(): void {
    const lookup = this.options.contextKeys.lookup();
    this.hostWelcome.refresh();
    for (const [viewId, entry] of this.views) {
      const actions = this.titleActions(viewId);
      const key = actionsKeyOf(actions);
      if (key !== entry.actionsKey) {
        entry.actionsKey = key;
        entry.handle.update({ actions });
      }
      const view = this.options.registry.get(viewId);
      // A view's `when` and its welcome blocks follow the context keys.
      const active = !view?.when || view.when.evaluate(lookup);
      const welcome = this.welcome
        .filter(
          ({ entry: block }) =>
            block.view === viewId && (!block.when || block.when.evaluate(lookup)),
        )
        .map(({ entry: block }) => block.contents);
      const welcomeKey = JSON.stringify(welcome);
      if (welcomeKey !== entry.welcomeKey) {
        entry.welcomeKey = welcomeKey;
        entry.handle.update({ welcome: Object.freeze(welcome.map((contents) => ({ contents }))) });
      }
      entry.handle.update({ active });
    }
    this.navigation.refresh();
    this.titleBar.refresh();
    const containerActions = new Map<string, readonly RailViewTitleAction[]>();
    for (const container of this.containers.getSnapshot().containers) {
      const actions = this.containerTitleActions(container.id);
      if (actions.length > 0) containerActions.set(container.id, Object.freeze(actions));
    }
    const containerKey = JSON.stringify(
      [...containerActions].map(([id, actions]) => [id, actionsKeyOf(actions)]),
    );
    if (containerKey !== this.containerActionsKey) {
      this.containerActionsKey = containerKey;
      this.containers.setTitleActions(containerActions);
    }
  }

  /** `window.createTreeView` for `extensionId`; throws for a view it did not contribute. */
  createTreeView<T>(
    extensionId: string,
    viewId: string,
    options: omnigent.TreeViewOptions<T>,
    logError: (message: string, error?: unknown) => void,
  ): omnigent.TreeView<T> {
    const entry = this.views.get(viewId);
    if (!entry || entry.extensionId !== extensionId) {
      throw new Error(`no view with id '${viewId}' is contributed by ${extensionId}`);
    }
    if (entry.tree !== undefined || entry.plan !== undefined) {
      throw new Error(`view '${viewId}' already has a tree or plan view`);
    }
    const provider = options?.treeDataProvider;
    if (
      typeof provider !== "object" ||
      provider === null ||
      typeof provider.getChildren !== "function" ||
      typeof provider.getTreeItem !== "function"
    ) {
      throw new TypeError(
        "createTreeView needs a treeDataProvider with getChildren and getTreeItem",
      );
    }
    const workspace = this.options.workspace;
    const tree = createTreeViewModel(provider, {
      // A tree item's command runs for the view's extension.
      executeCommand: (command, args) =>
        this.options.executeCommand(command, args, { extensionId }),
      isEnabled: (command) =>
        this.menuRegistry.isEnabled(command, this.options.contextKeys.lookup()),
      logError: (message, error) => logError(`tree view ${viewId}: ${message}`, error),
      ...(workspace ? { dataSessionId: () => workspace.activeSessionId } : {}),
    });
    const treeEntry: TreeViewEntry = {
      owner: {},
      locationPicked: new EventEmitter((error) =>
        logError("onDidChangeLocation listener threw", error),
      ),
      lastFields: JSON.stringify(this.fieldsFor(entry, this.currentSession())),
      visibility: new EventEmitter((error) =>
        logError("onDidChangeVisibility listener threw", error),
      ),
      filterChanged: new EventEmitter((error) =>
        logError("onDidChangeFilter listener threw", error),
      ),
      lastFilter: entry.filters.get(sessionKey(this.currentSession())) ?? "",
      inputChanged: new EventEmitter((error) => logError("onDidChangeValue listener threw", error)),
      inputAccepted: new EventEmitter((error) => logError("onDidAccept listener threw", error)),
      lastInput: entry.searchInput ? this.inputFor(entry, this.currentSession()) : undefined,
      canAccept: () => inputState.enabled && inputState.validationMessage === undefined,
      refresh: tree.refresh,
    };
    const inputState: { validationMessage: string | undefined; enabled: boolean } = {
      validationMessage: undefined,
      enabled: true,
    };
    const updateInput = () => {
      if (disposed) return;
      entry.handle.update({
        searchValidation: inputState.validationMessage,
        searchEnabled: inputState.enabled,
      });
    };
    const searchInput: omnigent.ViewSearchInput | undefined = entry.searchInput
      ? {
          get value() {
            return disposed ? inputValueOf(undefined, entry.searchInput) : currentInput();
          },
          setValue: (value: omnigent.SearchInputValue) => {
            if (!disposed) this.writeSearchInput(entry, currentSession(), value);
          },
          onDidChangeValue: treeEntry.inputChanged.event,
          onDidAccept: treeEntry.inputAccepted.event,
          get validationMessage() {
            return inputState.validationMessage;
          },
          set validationMessage(value) {
            inputState.validationMessage = textOf(value, MAX_VALIDATION) || undefined;
            updateInput();
          },
          get enabled() {
            return inputState.enabled;
          },
          set enabled(value) {
            inputState.enabled = value !== false;
            updateInput();
          },
        }
      : undefined;
    let presentation: "tree" | "graph" = "tree";
    let location: RailViewLocation | undefined;
    let filterRevision = 0;
    const selectionChanged = new EventEmitter<omnigent.TreeViewSelectionChangeEvent<T>>((error) =>
      logError("onDidChangeSelection listener threw", error),
    );
    const stopSelection = tree.onSelection((selection) => {
      if (!disposed) selectionChanged.fire(Object.freeze({ selection }));
    });
    entry.tree = treeEntry;
    const state: {
      title: string | undefined;
      description: string | undefined;
      message: string | undefined;
      messageSeverity: "info" | "error" | undefined;
      notice: RailViewNotice | undefined;
      tag: RailViewTag | undefined;
      badge: omnigent.ViewBadge | undefined;
    } = {
      title: undefined,
      description: undefined,
      message: undefined,
      messageSeverity: undefined,
      notice: undefined,
      tag: undefined,
      badge: undefined,
    };
    let disposed = false;
    const currentSession = () => this.currentSession();
    const currentInput = () => this.inputFor(entry, currentSession());
    const currentFields = () => this.fieldsFor(entry, currentSession());
    entry.handle.update({ tree: tree.model });
    const update = () => {
      if (disposed) return;
      entry.handle.update({
        title: state.title,
        description: state.description,
        message: state.message,
        messageSeverity: state.messageSeverity,
        notice: state.notice,
        tag: state.tag,
        badge: badgeOf(state.badge),
      });
    };
    const view: omnigent.TreeView<T> = {
      get title() {
        return state.title;
      },
      set title(value) {
        state.title = textOf(value, MAX_VIEW_TEXT);
        update();
      },
      get description() {
        return state.description;
      },
      set description(value) {
        state.description = textOf(value, MAX_VIEW_TEXT);
        update();
      },
      get message() {
        return state.message;
      },
      set message(value) {
        state.message = textOf(value, MAX_MESSAGE);
        update();
      },
      get messageSeverity() {
        return state.messageSeverity;
      },
      set messageSeverity(value) {
        state.messageSeverity = value === "error" || value === "info" ? value : undefined;
        update();
      },
      get notice() {
        return state.notice;
      },
      set notice(value) {
        state.notice = NOTICES.has(value as RailViewNotice) ? (value as RailViewNotice) : undefined;
        update();
      },
      get tag() {
        return state.tag;
      },
      set tag(value) {
        state.tag = tagOf(value);
        update();
      },
      get badge() {
        return state.badge;
      },
      set badge(value) {
        const badge = badgeOf(value);
        // Only a changed badge re-renders the tab strip.
        const previous = badgeOf(state.badge);
        if (
          badge?.value === previous?.value &&
          badge?.tooltip === previous?.tooltip &&
          badge?.label === previous?.label &&
          badge?.tone === previous?.tone
        ) {
          return;
        }
        state.badge = badge;
        update();
      },
      get visible() {
        return !disposed && entry.shown > 0;
      },
      onDidChangeVisibility: treeEntry.visibility.event,
      get filter() {
        return disposed ? "" : (entry.filters.get(sessionKey(currentSession())) ?? "");
      },
      onDidChangeFilter: treeEntry.filterChanged.event,
      setFilter: (text: string) => {
        if (disposed) return;
        const session = currentSession();
        const key = sessionKey(session);
        const value = String(text ?? "").slice(0, MAX_FILTER);
        if ((entry.filters.get(key) ?? "") === value) return;
        entry.filters.delete(key);
        if (value !== "") entry.filters.set(key, value);
        trimSessions(entry.filters);
        filterRevision += 1;
        entry.handle.update({ filterRevision });
        if (treeEntry.lastFilter !== value) {
          treeEntry.lastFilter = value;
          treeEntry.filterChanged.fire(value);
        }
      },
      get filterFields() {
        return disposed ? NO_FIELDS : currentFields();
      },
      get selection() {
        return disposed ? Object.freeze([]) : tree.selection();
      },
      onDidChangeSelection: selectionChanged.event,
      reveal: (element: T, revealOptions?: omnigent.TreeViewRevealOptions) =>
        disposed
          ? Promise.reject(new Error("the tree view was disposed"))
          : tree.reveal(element, revealOptions, currentSession()),
      get location() {
        return location;
      },
      set location(value) {
        location = locationOf(value);
        if (!disposed) entry.handle.update({ location });
      },
      onDidChangeLocation: treeEntry.locationPicked.event,
      searchInput,
      get presentation() {
        return presentation;
      },
      set presentation(value) {
        presentation = value === "graph" ? "graph" : "tree";
        if (!disposed) entry.handle.update({ presentation });
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        tree.dispose();
        stopSelection();
        selectionChanged.dispose();
        treeEntry.locationPicked.dispose();
        treeEntry.visibility.dispose();
        treeEntry.filterChanged.dispose();
        treeEntry.inputChanged.dispose();
        treeEntry.inputAccepted.dispose();
        if (entry.tree === treeEntry) {
          entry.tree = undefined;
          // Back to VS Code's "no data provider" state; the view stays contributed.
          entry.handle.update({
            tree: undefined,
            title: undefined,
            description: undefined,
            message: undefined,
            messageSeverity: undefined,
            notice: undefined,
            tag: undefined,
            badge: undefined,
            searchValidation: undefined,
            searchEnabled: true,
            presentation: "tree",
            location: undefined,
          });
        }
      },
    };
    return view;
  }

  /** `window.createPlanView` for `extensionId`; throws for a view it did not contribute. */
  createPlanView(
    extensionId: string,
    viewId: string,
    logError: (message: string, error?: unknown) => void,
  ): omnigent.PlanView {
    const entry = this.views.get(viewId);
    if (!entry || entry.extensionId !== extensionId) {
      throw new Error(`no view with id '${viewId}' is contributed by ${extensionId}`);
    }
    if (entry.tree !== undefined || entry.plan !== undefined) {
      throw new Error(`view '${viewId}' already has a tree or plan view`);
    }
    return this.createPlanContent(entry, logError);
  }

  /** `window.createPullRequestView` for `extensionId`; throws for a view it did not contribute. */
  createPullRequestView(
    extensionId: string,
    viewId: string,
    logError: (message: string, error?: unknown) => void,
  ): omnigent.PullRequestView {
    const entry = this.views.get(viewId);
    if (!entry || entry.extensionId !== extensionId) {
      throw new Error(`no view with id '${viewId}' is contributed by ${extensionId}`);
    }
    if (entry.tree !== undefined || entry.plan !== undefined) {
      throw new Error(`view '${viewId}' already has content`);
    }
    // The plan slot carries any host-drawn content's visibility.
    const contentEntry = {
      visibility: new EventEmitter<omnigent.TreeViewVisibilityChangeEvent>((error) =>
        logError("onDidChangeVisibility listener threw", error),
      ),
    };
    entry.plan = contentEntry;
    let content = pullRequestContentOf(undefined);
    let disposed = false;
    let bySession: ReadonlyMap<string, omnigent.PullRequestViewContent> = new Map();
    entry.handle.update({ pullRequests: content, pullRequestsBySession: bySession });
    return {
      get content() {
        return content;
      },
      set content(value) {
        if (disposed) return;
        content = pullRequestContentOf(value, logError);
        if (content.kind === "pullRequests") {
          const next = new Map(bySession);
          next.delete(content.sessionId);
          next.set(content.sessionId, content);
          for (const oldest of next.keys()) {
            if (next.size <= MAX_PLAN_SNAPSHOTS) break;
            next.delete(oldest);
          }
          bySession = next;
        }
        entry.handle.update({ pullRequests: content, pullRequestsBySession: bySession });
      },
      get visible() {
        return !disposed && entry.shown > 0;
      },
      onDidChangeVisibility: contentEntry.visibility.event,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        contentEntry.visibility.dispose();
        if (entry.plan === contentEntry) {
          entry.plan = undefined;
          entry.handle.update({ pullRequests: undefined, pullRequestsBySession: new Map() });
        }
      },
    };
  }

  /** Markdown views each extension created, for the per-extension cap. */
  private readonly markdownViews = new Map<string, number>();

  /** `window.createMarkdownView` for `extensionId`; throws for a view it did not contribute. */
  createMarkdownView(
    extensionId: string,
    viewId: string,
    logError: (message: string, error?: unknown) => void,
  ): omnigent.MarkdownView {
    const entry = this.views.get(viewId);
    if (!entry || entry.extensionId !== extensionId) {
      throw new Error(`no view with id '${viewId}' is contributed by ${extensionId}`);
    }
    if (entry.tree !== undefined || entry.plan !== undefined) {
      throw new Error(`view '${viewId}' already has content`);
    }
    const created = this.markdownViews.get(extensionId) ?? 0;
    if (created >= MAX_MARKDOWN_VIEWS_PER_EXTENSION) {
      throw new Error(
        `${extensionId} already has ${MAX_MARKDOWN_VIEWS_PER_EXTENSION} Markdown views`,
      );
    }
    this.markdownViews.set(extensionId, created + 1);
    // The plan slot carries any host-drawn content's visibility.
    const contentEntry = {
      visibility: new EventEmitter<omnigent.TreeViewVisibilityChangeEvent>((error) =>
        logError("onDidChangeVisibility listener threw", error),
      ),
    };
    entry.plan = contentEntry;
    let content = MARKDOWN_VIEW_LOADING;
    let disposed = false;
    let bySession: ReadonlyMap<string, omnigent.MarkdownViewContent> = new Map();
    const menuRegistry = this.menuRegistry;
    entry.handle.update({ markdown: content, markdownBySession: bySession });
    return {
      get content() {
        return content;
      },
      set content(value) {
        if (disposed) return;
        content = markdownViewContentOf(
          value,
          extensionId,
          logError,
          // As the command registry decides: a loaded extension's namespace is its own.
          (command) =>
            commandIdProblem(extensionId, command, menuRegistry.loadedExtensions()) === undefined,
        );
        const sessionId = content.kind === "markdown" ? content.sessionId : undefined;
        if (sessionId !== undefined) {
          const next = new Map(bySession);
          next.delete(sessionId);
          next.set(sessionId, content);
          for (const oldest of next.keys()) {
            if (next.size <= MAX_PLAN_SNAPSHOTS) break;
            next.delete(oldest);
          }
          bySession = next;
        }
        entry.handle.update({ markdown: content, markdownBySession: bySession });
      },
      get visible() {
        return !disposed && entry.shown > 0;
      },
      onDidChangeVisibility: contentEntry.visibility.event,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        contentEntry.visibility.dispose();
        this.markdownViews.set(extensionId, (this.markdownViews.get(extensionId) ?? 1) - 1);
        if (entry.plan === contentEntry) {
          entry.plan = undefined;
          entry.handle.update({ markdown: undefined, markdownBySession: new Map() });
        }
      },
    };
  }

  private createPlanContent(
    entry: ViewEntry,
    logError: (message: string, error?: unknown) => void,
  ): omnigent.PlanView {
    const planEntry = {
      visibility: new EventEmitter<omnigent.TreeViewVisibilityChangeEvent>((error) =>
        logError("onDidChangeVisibility listener threw", error),
      ),
    };
    entry.plan = planEntry;
    let content = planContentOf(undefined);
    let disposed = false;
    // Each session's last content, so every grid cell draws its own session's plan.
    let bySession: ReadonlyMap<string, omnigent.PlanViewContent> = new Map();
    entry.handle.update({ plan: content, planBySession: bySession });
    return {
      get content() {
        return content;
      },
      set content(value) {
        if (disposed) return;
        content = planContentOf(value, logError);
        const sessionId = content.kind === "loading" ? undefined : content.sessionId;
        if (sessionId !== undefined) {
          const next = new Map(bySession);
          next.delete(sessionId);
          next.set(sessionId, content);
          for (const oldest of next.keys()) {
            if (next.size <= MAX_PLAN_SNAPSHOTS) break;
            next.delete(oldest);
          }
          bySession = next;
        }
        entry.handle.update({ plan: content, planBySession: bySession });
      },
      get visible() {
        return !disposed && entry.shown > 0;
      },
      onDidChangeVisibility: planEntry.visibility.event,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        planEntry.visibility.dispose();
        if (entry.plan === planEntry) {
          entry.plan = undefined;
          entry.handle.update({ plan: undefined, planBySession: new Map() });
        }
      },
    };
  }

  dispose(): void {
    this.unsubscribe();
  }
}
