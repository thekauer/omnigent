// The window's extension host, shipped in every build: it activates the built-in
// extensions at startup, and the dev loader adds dev-path extensions to the same
// host. Built-ins load from the bundle, so their views register before the first
// render and core tabs never show a blank panel.
import {
  isContainerHiddenByProduct,
  isViewHiddenByProduct,
  isViewRemovedByProduct,
  productLayout,
} from "@/workbench/productLayout";
import { containerLocation, readViewLocations, viewContainerFor } from "@/workbench/viewLocations";
import { layoutState } from "@/workbench/layoutState";
import { builtInExtensions } from "@/builtinExtensions";
import { registerLayoutCommands } from "@/workbench/layoutCommands";
import { registerNavigationCommands } from "@/workbench/navigationCommands";
import { MENU_RECOVERY_CONTEXT_KEY, registerRecoveryCommands } from "@/workbench/recoveryCommands";
import { registerProjectCommands } from "@/workbench/projectCommands";
import { registerChatCommands } from "@/workbench/chatCommands";
import { registerFileCommands } from "@/workbench/fileCommands";
import { registerReviewFileCommands } from "@/workbench/reviewFileCommands";
import { registerWorkspaceTabCommands } from "@/workbench/workspaceTabCommands";
import { registerAccountCommands } from "@/workbench/accountCommands";
import { registerHostToastCommands } from "@/workbench/hostToastCommands";
import { registerRowMenuCommands } from "@/workbench/rowMenuFamilies";
import { registerSectionCommands } from "@/workbench/sectionCommands";
import { registerSessionCommands } from "@/workbench/sessionCommands";
import { type LayoutService, layoutService } from "@/workbench/layoutService";
import { registerLayoutSettingsSchema } from "@/shell/layoutSettingsSchema";
import { persistsViewState } from "@/workbench/layoutSettings";
import { type WorkbenchContext, workbenchContext } from "@/workbench/workbenchContext";
import { type ViewContainerRegistry, viewContainers } from "@/workbench/viewContainers";
import {
  type ConfigurationService,
  configurationService,
} from "@/configuration/configurationService";
import { refreshRunnerHealth } from "@/hooks/useRunnerHealth";
import { type GitHostProviderRegistry, gitHostProviders } from "@/lib/gitHostProviders";
import { hostProgress } from "@/lib/hostProgress";
import { hostReconnectProviders } from "@/lib/hostReconnectProviders";
import {
  currentMountViewActions,
  type MountViewActions,
  type RailViewRegistry,
  railViews,
  setMountViewActions,
} from "@/shell/railViews";
import { type WorkspaceBridge, workspaceBridge } from "@/shell/workspaceBridge";
import { type ThemeContributionSink, themeService } from "@/theme/themeService";
import { registerBuiltInCommands } from "./builtinCommands";
import { CommandRegistry } from "./commands";
import { Disposable } from "./base";
import { ContextKeyService } from "./contextKeys";
import { type KeybindingScope, KeybindingService } from "./keybindings";
import { type ExtensionDescription, ExtensionHost, type ExtensionHostOptions } from "./host";
import { toastNotifications } from "./progress";
import { sessionHeaderItems } from "./sessionHeaderItems";
import { chatStoreSessionSource, SessionsService } from "./sessionsService";
import { SessionTreeService } from "./sessionTreeService";
import { PullRequestsService } from "./pullRequestsService";
import { TasksService } from "./tasksService";
import { ViewsService } from "./viewsService";
import {
  MENU_CUSTOMIZATIONS_SETTING,
  menuCustomizationsKey,
  NO_MENU_CUSTOMIZATIONS,
  readMenuCustomizations,
} from "@/menus/menuCustomizations";
import { brandNamesNow } from "@/lib/branding";
import { MenuRegistry } from "@/menus/menuRegistry";
import { routeProductCommand } from "@/menus/productMenuRules";
import { activeProductMenus, whenActiveProductMenusAllowRun } from "@/menus/productMenus";
import { WorkspaceService } from "./workspaceService";

export interface ExtensionRuntime {
  readonly host: ExtensionHost;
  readonly commands: CommandRegistry;
  readonly contextKeys: ContextKeyService;
  /** Every extension's commands and menu entries. */
  readonly menus: MenuRegistry;
  /** The contributed keybindings, for the keys a row shows. */
  readonly keybindings: KeybindingService;
  /** Whether `command`'s `enablement` holds now: a menu, a row or a key runs it only then. */
  readonly isCommandEnabled: (command: string) => boolean;
  /** The extension's sanitized display name, as its provenance shows it (none: its id). */
  readonly displayNameOf: (extensionId: string) => string | undefined;
  readonly workspace: WorkspaceService;
  /** Resolves once the built-in extensions settled. */
  readonly builtInsStarted: Promise<void>;
  dispose: () => Promise<void>;
}

export interface ExtensionRuntimeOptions {
  registry?: RailViewRegistry;
  bridge?: WorkspaceBridge;
  builtIns?: readonly ExtensionDescription[];
  /** The window's git host providers by default. */
  gitHosts?: GitHostProviderRegistry;
  hostOptions?: Partial<ExtensionHostOptions>;
  /** Where contributed keybindings dispatch; the whole window by default. */
  keybindingScope?: KeybindingScope;
  /** The workbench the layout commands change; the window's by default. */
  layout?: LayoutService;
  /** Where contributed settings go; the window's configuration service by default. */
  configuration?: ConfigurationService;
  /** Where contributed view containers go; the window's by default. */
  containers?: ViewContainerRegistry;
  /** The shell's context keys mirrored into the runtime's; the window's by default. */
  workbenchContext?: WorkbenchContext;
  /** Where contributed themes go; the window's theme service by default. */
  themes?: ThemeContributionSink & { markStarted?: () => void };
}

/** Builds the host and its services, and starts the built-in extensions. */
export function createExtensionRuntime(options: ExtensionRuntimeOptions = {}): ExtensionRuntime {
  const registry = options.registry ?? railViews;
  const bridge = options.bridge ?? workspaceBridge;
  const commands = new CommandRegistry();
  const contextKeys = new ContextKeyService();
  // The window's commands and menu entries (menus plan MN1).
  const menus = new MenuRegistry();
  // Declared extensions reserve their context key namespaces before they load (rule 9): a
  // shorter id's extension can't write under a longer declared one's id.
  const declaredIds = new Set<string>();
  contextKeys.setExtensionIds(() => [...menus.loadedExtensions(), ...declaredIds]);
  // A command id can't sit in a loaded (or declared) extension's namespace (`commandIdProblem`).
  commands.setLoadedExtensions(() => [...menus.loadedExtensions(), ...declaredIds]);
  const workspace = new WorkspaceService(bridge, options.configuration ?? configurationService);
  const themes = options.themes ?? themeService;
  const builtInCommands = registerBuiltInCommands(commands, {
    contextKeys,
    workspace: bridge,
    themes: "select" in themes ? (themes as typeof themeService) : undefined,
  });
  // VS Code's layout commands and the parts' visibility context keys.
  const layoutCommands = registerLayoutCommands(commands, options.layout ?? layoutService, {
    contextKeys,
    configuration: options.configuration ?? configurationService,
    ...(options.containers ? { containers: options.containers } : {}),
  });
  const navigationCommands = registerNavigationCommands(commands);
  // The recovery items' commands (Settings, the Command Palette), per mount.
  const recoveryCommands = registerRecoveryCommands(commands);
  const sessionCommands = registerSessionCommands(commands);
  const projectCommands = registerProjectCommands(commands);
  const sectionCommands = registerSectionCommands(commands);
  // The message toolbars' commands (chat/message/title), run on the message that is drawn.
  const chatCommands = registerChatCommands(commands);
  // The Files rows' and file viewer's commands (`omnigent.files.*`, menus plan MN9).
  const fileCommands = registerFileCommands(commands);
  const workspaceTabCommands = registerWorkspaceTabCommands(commands);
  // The row menus' commands (automation, workflow, grid, inbox) and the account commands (MN11).
  const rowMenuCommands = registerRowMenuCommands(commands);
  const accountCommands = registerAccountCommands(commands);
  // The host's toast buttons as commands (`omnigent.toast.*`, menus plan MN12).
  const toastCommands = registerHostToastCommands(commands);
  // The diff review file and folder commands (`omnigent.scm.*`, menus plan MN10).
  const reviewFileCommands = registerReviewFileCommands(commands);
  // The settings JSON's completions for the layout keys: the views and containers there are.
  const layoutSettingsSchema = registerLayoutSettingsSchema(
    options.configuration ?? configurationService,
    registry,
    options.containers ?? viewContainers,
  );
  // `config.<setting>` context keys, as in VS Code, so `when` and `toggled` can read settings.
  let settingKeys = new Set<string>();
  const syncSettings = () => {
    const next = new Set<string>();
    for (const [name, value] of Object.entries(workspace.settingValues())) {
      try {
        contextKeys.setHost(`config.${name}`, value);
        next.add(name);
      } catch {
        // A key too long for a context key: `when` can't read it, `getConfiguration` can.
      }
    }
    for (const name of settingKeys) {
      if (!next.has(name)) contextKeys.setHost(`config.${name}`, undefined);
    }
    settingKeys = next;
  };
  syncSettings();
  const settingsSubscription = workspace.onDidChangeConfiguration(syncSettings);
  // The shell's workbench keys (`omnigent.session.*`, `omnigent.serverFeature.*`).
  const shellContext = options.workbenchContext ?? workbenchContext;
  const mirrorShellContext = (keys: readonly string[]) => {
    for (const key of keys) {
      try {
        contextKeys.setHost(key, shellContext.get(key));
      } catch {
        // A key too long for a context key.
      }
    }
  };
  mirrorShellContext(Object.keys(shellContext.snapshot()));
  const shellContextSubscription = new Disposable(shellContext.subscribe(mirrorShellContext));
  // The settings' menu hiding and order (menus plan MN3), kept current with the setting and
  // its defaults (an extension's `configurationDefaults` arrive with the extension).
  const menuSettings = options.configuration ?? configurationService;
  const syncMenuCustomizations = () => {
    const next = readMenuCustomizations(menuSettings);
    // A product lock reads the value without the user's (per mount, see the registry).
    const withoutUser = readMenuCustomizations(menuSettings, { user: false });
    const text = `${menuCustomizationsKey(next)}|${menuCustomizationsKey(withoutUser)}`;
    if (text === menuCustomizationsText) return;
    menuCustomizationsText = text;
    menus.setCustomizations(next, withoutUser);
    // A product's value that fails closed shows the recovery items (`omnigent.menus.recovery`).
    contextKeys.setHost(
      MENU_RECOVERY_CONTEXT_KEY,
      [...next.values()].some((menu) => menu.keep !== undefined),
    );
  };
  let menuCustomizationsText = `${menuCustomizationsKey(NO_MENU_CUSTOMIZATIONS)}|${menuCustomizationsKey(NO_MENU_CUSTOMIZATIONS)}`;
  syncMenuCustomizations();
  const menuCustomizationsSubscription = new Disposable(
    menuSettings.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(MENU_CUSTOMIZATIONS_SETTING)) syncMenuCustomizations();
    }),
  );
  const menuDefaultsSubscription = new Disposable(
    menuSettings.onDidChangeSchema(syncMenuCustomizations),
  );
  // The product's `hiddenCommands` (refused) and `replace` apply to the window's runs, under the
  // active mount's policy (menus plan, "Product control").
  // A third party's run waits for the server's answer (`/v1/info`) before it is routed, and is
  // refused if it doesn't come; a host run waits briefly only where a source holds product menus
  // (menus plan, "Settled gate").
  commands.setGate(
    (id) => routeProductCommand(activeProductMenus.get(), id),
    whenActiveProductMenusAllowRun,
  );
  const keybindings = new KeybindingService({
    contextKeys,
    executeCommand: (command) => commands.execute(command, [], () => {}),
    executeCommandFor: (command, extensionId) =>
      commands.execute(command, [], () => {}, { extensionId }),
    logError: (message, error) => console.error(`[omnigent-extensions] ${message}`, error),
    scope: options.keybindingScope,
    isEnabled: (command) => menus.isEnabled(command, contextKeys.lookup()),
    // A key of a command the product hides passes on, as a disabled one does.
    route: (command) => {
      const route = routeProductCommand(activeProductMenus.get(), command);
      return "command" in route ? route.command : undefined;
    },
  });
  const productMenusSubscription = new Disposable(
    activeProductMenus.subscribe(() => menus.productChanged()),
  );
  const containerRegistry = options.containers ?? viewContainers;
  const views = new ViewsService({
    registry,
    ...(options.containers ? { containers: options.containers } : {}),
    contextKeys,
    executeCommand: (command, args, caller) => commands.execute(command, args, () => {}, caller),
    menus,
    keybindings,
    brandNames: brandNamesNow,
    // The app's shortcut labels only the host's registered built-in commands.
    isBuiltInCommand: (command) => commands.isBuiltIn(command),
    showError: (message) => toastNotifications.error(message),
    workspace,
    persistFilters: () => persistsViewState(menuSettings),
    // VS Code's `<view>.focus`: the workspace on screen shows the view's tab and focuses it.
    // A side bar view's: the side bar shows its container.
    registerFocusCommand: (extensionId, command, viewId, builtIn) =>
      commands.register(
        extensionId,
        command,
        () => {
          // A view the product removed doesn't show. The window's proxies: the active mount's.
          if (isViewHiddenByProduct(viewId, productLayout)) return false;
          // Where the view is now: the user may have moved it.
          const view = registry.get(viewId);
          if (view && isViewRemovedByProduct(view, productLayout)) return false;
          const containerId = view
            ? viewContainerFor(
                view,
                readViewLocations(
                  layoutState,
                  productLayout,
                  options.configuration ?? configurationService,
                ),
                productLayout,
                containerRegistry,
              )
            : undefined;
          if (containerId && isContainerHiddenByProduct(containerId, productLayout)) return false;
          if (containerId && containerLocation(containerId, containerRegistry) === "sidebar") {
            (options.layout ?? layoutService).openViewContainer(containerId);
            return true;
          }
          return bridge.rail()?.reveal(viewId) ?? false;
        },
        { builtIn },
      ),
  });
  // A view's title actions under each mount's own policy (the rail's per-mount draw).
  const mountActions: MountViewActions = {
    actionsOf: (viewId, mount) => views.titleActions(viewId, mount),
    containerActionsOf: (containerId, mount) => views.containerTitleActions(containerId, mount),
    subscribe: (listener) => {
      const keySubscription = contextKeys.onDidChange(listener);
      const removeMenus = menus.onDidChange(listener);
      const removeCustomizations = menus.onDidChangeCustomizations(listener);
      return () => {
        keySubscription.dispose();
        removeMenus();
        removeCustomizations();
      };
    },
  };
  setMountViewActions(mountActions);
  // `view.<id>.available` while the workspace on screen can show that view's tab.
  let availableViews = new Set<string>();
  const syncAvailableViews = () => {
    const next = new Set(bridge.rail()?.views ?? []);
    for (const viewId of availableViews) {
      if (!next.has(viewId)) contextKeys.setHost(`view.${viewId}.available`, undefined);
    }
    for (const viewId of next) contextKeys.setHost(`view.${viewId}.available`, true);
    availableViews = next;
  };
  syncAvailableViews();
  const railSubscription = new Disposable(bridge.subscribeRails(syncAvailableViews));
  const sessionTree = new SessionTreeService(bridge);
  const tasks = new TasksService(bridge);
  const pullRequests = new PullRequestsService(bridge);
  const sessions = new SessionsService(chatStoreSessionSource());
  const host = new ExtensionHost({
    onDeclared: (ids) => {
      for (const id of ids) declaredIds.add(id);
    },
    services: {
      headerItems: sessionHeaderItems,
      sessions,
      commands,
      notifications: toastNotifications,
      hostReconnect: { registry: hostReconnectProviders, onReconnected: refreshRunnerHealth },
      hostProgress,
      views,
      workspace,
      sessionTree,
      tasks,
      pullRequests,
      gitHosts: options.gitHosts ?? gitHostProviders,
      keybindings,
      themes,
      configuration: options.configuration ?? configurationService,
      layout: options.layout ?? layoutService,
    },
    ...options.hostOptions,
  });
  // The shell runs built-in commands (such as `omnigent.revealInFiles`) through its bridge;
  // an extension's commands, in the page or on the Node side, are not the shell's to run.
  bridge.setCommandRunner((command, args) => commands.executeBuiltIn(command, args));
  const builtInsStarted = host.start(options.builtIns ?? builtInExtensions());
  // Built-ins contribute as they start (synchronously): a theme chosen but not among
  // them, nor in an extension still loading, is unavailable from here on.
  themes.markStarted?.();
  return {
    host,
    commands,
    contextKeys,
    menus,
    keybindings,
    isCommandEnabled: (command) => menus.isEnabled(command, contextKeys.lookup()),
    displayNameOf: (extensionId) => views.displayNameOf(extensionId),
    workspace,
    builtInsStarted,
    dispose: async () => {
      bridge.setCommandRunner(null);
      await host.dispose();
      builtInCommands.dispose();
      layoutCommands.dispose();
      navigationCommands.dispose();
      recoveryCommands.dispose();
      sessionCommands.dispose();
      projectCommands.dispose();
      sectionCommands.dispose();
      chatCommands.dispose();
      fileCommands.dispose();
      workspaceTabCommands.dispose();
      rowMenuCommands.dispose();
      accountCommands.dispose();
      toastCommands.dispose();
      reviewFileCommands.dispose();
      layoutSettingsSchema.dispose();
      settingsSubscription.dispose();
      shellContextSubscription.dispose();
      menuCustomizationsSubscription.dispose();
      productMenusSubscription.dispose();
      menuDefaultsSubscription.dispose();
      railSubscription.dispose();
      keybindings.dispose();
      views.dispose();
      if (currentMountViewActions() === mountActions) setMountViewActions(undefined);
      workspace.dispose();
      sessionTree.dispose();
      tasks.dispose();
      pullRequests.dispose();
      sessions.dispose();
    },
  };
}

// The window's one runtime, shared by the standalone app and every embedded
// OmnigentApp on the page. The standalone app keeps it for the page's lifetime;
// embeds hold it while mounted, and the last one to unmount disposes it.
let runtime: ExtensionRuntime | undefined;
const hostChangeListeners = new Set<() => void>();

/** Sets the window's runtime (or clears it) and tells the host's listeners. */
function setRuntime(next: ExtensionRuntime | undefined): void {
  if (runtime === next) return;
  runtime = next;
  for (const listener of [...hostChangeListeners]) listener();
}
/** Set once a caller keeps the runtime for the page's lifetime. */
let pinned = false;
/** Mounted embeds holding the runtime. */
let holds = 0;
let disposeTimer: ReturnType<typeof setTimeout> | undefined;
/** A disposal still removing the previous runtime's views. */
let disposing: Promise<void> | undefined;
/** Created after `disposing` settles, for a hold taken meanwhile. */
let restarting = false;

/**
 * How long a runtime started by {@link ensureExtensionHost} waits for a hold
 * before it is disposed. A render React discards before commit (it suspended or
 * threw) starts the runtime but never runs the effect that holds it; a render
 * that commits holds it well within this time, even when React yields between
 * render and effects.
 */
export const UNRETAINED_DISPOSE_MS = 1_000;

// Embeds share the window with their host page: their keybindings dispatch only
// from inside a mounted app root. The standalone app owns the page.
const EMBED_KEYBINDING_SCOPE = "appRoot" satisfies KeybindingScope;

function ensureRuntime(): void {
  if (runtime || restarting) return;
  if (!disposing) {
    setRuntime(createExtensionRuntime({ keybindingScope: EMBED_KEYBINDING_SCOPE }));
    return;
  }
  // The previous runtime's views keep their ids until its disposal finishes, so
  // the next one starts after it; a restored extension tab waits meanwhile.
  restarting = true;
  const viewsLoaded = railViews.beginLoading();
  void disposing.finally(() => {
    restarting = false;
    if (holds > 0 || pinned) {
      if (!runtime) setRuntime(createExtensionRuntime({ keybindingScope: EMBED_KEYBINDING_SCOPE }));
    }
    viewsLoaded();
  });
}

function cancelScheduledDispose(): void {
  if (disposeTimer === undefined) return;
  clearTimeout(disposeTimer);
  disposeTimer = undefined;
}

/** Disposes the runtime after `delayMs` unless a hold or the page keeps it meanwhile. */
function scheduleDispose(delayMs: number): void {
  cancelScheduledDispose();
  disposeTimer = setTimeout(() => {
    disposeTimer = undefined;
    if (holds > 0 || pinned || !runtime) return;
    const current = runtime;
    setRuntime(undefined);
    const done = current.dispose().catch((error: unknown) => {
      console.error("[omnigent-extensions] could not dispose the extension host", error);
    });
    disposing = done;
    void done.finally(() => {
      if (disposing === done) disposing = undefined;
    });
  }, delayMs);
}

/**
 * The window's extension runtime, kept for the page's lifetime; created, with
 * the built-ins started, on first call. For the standalone app and the dev loader.
 * Its keybindings dispatch from anywhere in the window.
 */
export function startExtensionHost(): ExtensionRuntime {
  pinned = true;
  cancelScheduledDispose();
  if (!runtime) {
    if (disposing) throw new Error("the extension host is still being disposed");
    const created = createExtensionRuntime();
    setRuntime(created);
    return created;
  }
  return runtime;
}

/**
 * Starts the window's extension runtime, with the built-ins, unless it already
 * runs. Idempotent and synchronous, so a caller can run it before its first
 * render and the built-in views are registered by then. It takes no hold: pair
 * it with {@link retainExtensionHost}. A runtime nothing holds or keeps within
 * {@link UNRETAINED_DISPOSE_MS} is disposed. Started here, for embeds, its
 * keybindings dispatch only from inside a mounted `.omnigent-app` root.
 */
export function ensureExtensionHost(): void {
  ensureRuntime();
  if (holds > 0 || pinned) cancelScheduledDispose();
  else scheduleDispose(UNRETAINED_DISPOSE_MS);
}

/**
 * Holds the window's extension runtime, starting it if needed, until the
 * returned release runs. When the last hold is released and nothing keeps the
 * runtime for the page's lifetime, it is disposed after the current task, so an
 * immediate remount (React StrictMode, a host re-rendering its route) reuses it.
 */
export function retainExtensionHost(): () => void {
  holds += 1;
  ensureExtensionHost();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
    if (holds > 0 || pinned) return;
    scheduleDispose(0);
  };
}

/** The window's runtime, if one runs. */
export function currentExtensionHost(): ExtensionRuntime | undefined {
  return runtime;
}

/** Tells `listener` when the window's runtime starts or is disposed (see {@link currentExtensionHost}). */
export function onExtensionHostChange(listener: () => void): () => void {
  hostChangeListeners.add(listener);
  return () => {
    hostChangeListeners.delete(listener);
  };
}
