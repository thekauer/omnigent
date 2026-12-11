// Builds the `omnigent` module an extension imports. One instance per extension,
// like VS Code's per-extension `vscode` module, so every call is attributable.
import {
  type TitleBarItemRegistry,
  titleBarItems as windowTitleBarItems,
} from "@/workbench/titleBar";
import type { ConfigurationContributions } from "@/configuration/configurationContributions";
import type * as omnigent from "omnigent";
import type { ThemeContributionSink } from "@/theme/themeService";
import {
  ColorThemeKind,
  type ColorThemes,
  colorThemes as windowColorThemes,
  ThemeColor,
} from "@/theme/colorThemes";
import type { GitHostProviderRegistry } from "@/lib/gitHostProviders";
import type { HostProgressLocations } from "@/lib/hostProgress";
import {
  RECONNECT_STEP,
  type HostReconnectProviderRegistry,
  type ReconnectHost,
  type ReconnectOutcome,
} from "@/lib/hostReconnectProviders";
import { isThenable } from "@/lib/thenable";
import {
  CancellationTokenSource,
  Disposable,
  EventEmitter,
  disposeAll,
  type DisposableLike,
} from "./base";
import type { CommandHandler, CommandRegistry } from "./commands";
import type { NodeProgressEvent } from "./nodeCommands";
import {
  runWithProgress,
  type Notifications,
  type ProgressNotification,
  type ProgressReport,
  type ProgressReporter,
  MAX_TOAST_TEXT,
  MAX_TOASTS_IN_FLIGHT,
  toastItems,
  type ToastKind,
} from "./progress";
import { plainText } from "@/menus/plainText";
import { SessionHeaderItemAlignment, type SessionHeaderItemRegistry } from "./sessionHeaderItems";
import {
  ComposerItemAlignment,
  type ComposerItemRegistry,
  composerItems as windowComposerItems,
  detachedComposerItem,
} from "./composerItems";
import type { SessionsService } from "./sessionsService";
import type { SessionTreeService } from "./sessionTreeService";
import type { PullRequestsService } from "./pullRequestsService";
import type { TasksService } from "./tasksService";
import type { KeybindingService } from "./keybindings";
import { ExtensionLayoutEvents, visibleViewContainer } from "./layoutEvents";
import {
  isPart,
  type LayoutService,
  layoutService,
  type PartVisibilityChange,
  Parts,
} from "@/workbench/layoutService";
import { layoutWidthOf } from "@/workbench/layoutViewport";
import type { ViewsService } from "./viewsService";
import { createEnvApi, type EnvApiDeps, pageHasUserGesture } from "./envApi";
import { activeWorkbenchScope } from "@/workbench/workbenchScope";
import {
  checkQuickPickItems,
  type ExtensionQuickPicks,
  extensionQuickPicks,
  quickPickOptions,
} from "./quickPick";
import { extensionFileDialogs, type OpenDialogRequest, openDialogOptions } from "./fileDialog";
import { extensionInputBoxes, inputBoxOptions, type InputBoxRequest } from "./inputBox";
import type { ExtensionPromptRegistry } from "./extensionPrompts";

/** How long after a file pick the same extension may open an input box without a gesture. */
export const FILE_PICK_BOX_WINDOW_MS = 30_000;
/** The last time each extension's file dialog resolved with a file. */
const lastFilePickAt = new Map<string, number>();
import { textSearchQueryProblem, type WorkspaceService } from "./workspaceService";

export const OMNIGENT_API_VERSION = "0.1.0";

/** The module namespace `import * as omnigent from "omnigent"` yields. */
export type OmnigentApi = typeof omnigent;

/**
 * Names the dev plugin re-exports from the per-extension module. Kept in sync
 * with `OMNIGENT_API_EXPORTS` in vite.omnigentExtensions.ts (a test checks it).
 */
export const OMNIGENT_API_EXPORT_NAMES = [
  "version",
  "Disposable",
  "EventEmitter",
  "SessionHeaderItemAlignment",
  "window",
  "sessions",
  "commands",
  "hosts",
  "workspace",
  "git",
  "pullRequests",
  "TreeItemCollapsibleState",
  "CancellationTokenSource",
  "ThemeColor",
  "ColorThemeKind",
  "env",
  "ComposerItemAlignment",
  "QuickPickItemKind",
] as const;

/** As `vscode.QuickPickItemKind`. */
export const QuickPickItemKind = Object.freeze({ Separator: -1, Default: 0 });

/** As `vscode.TreeItemCollapsibleState`. */
export const TreeItemCollapsibleState = Object.freeze({ None: 0, Collapsed: 1, Expanded: 2 });

export interface HostServices {
  headerItems: SessionHeaderItemRegistry;
  /** `window.createTitleBarItem`'s items; the window's when unset. */
  titleBarItems?: TitleBarItemRegistry;
  /** `window.createComposerItem`'s items; the window's when unset. */
  composerItems?: ComposerItemRegistry;
  sessions: SessionsService;
  commands: CommandRegistry;
  notifications: Notifications;
  hostReconnect: {
    registry: HostReconnectProviderRegistry;
    /** Called after a provider's reconnect succeeded, to refresh host liveness. */
    onReconnected?: () => void;
  };
  /** Progress shown inline at a host (`withProgress({ location: { hostId } })`). */
  hostProgress: HostProgressLocations;
  views: ViewsService;
  workspace: WorkspaceService;
  sessionTree: SessionTreeService;
  tasks: TasksService;
  pullRequests: PullRequestsService;
  gitHosts: GitHostProviderRegistry;
  /** Contributed keybindings; without it, `contributes.keybindings` is ignored. */
  keybindings?: KeybindingService;
  /** Contributed themes, colours and fonts; without it, they are ignored. */
  themes?: ThemeContributionSink;
  /** The colour theme extensions read (`window.activeColorTheme`); the window's by default. */
  colorThemes?: ColorThemes;
  /** Contributed settings and their defaults; without it, they are ignored. */
  configuration?: ConfigurationContributionSink;
  /** The layout extensions read (`window.layout`); the window's (the active mount's) by default. */
  layout?: LayoutService;
  /** How `env.openExternal` checks for a user gesture and opens a link; the page's by default. */
  env?: Pick<EnvApiDeps, "hasUserGesture" | "open" | "warn">;
  /** `window.showQuickPick`'s pick; the window's when unset. */
  quickPicks?: ExtensionQuickPicks;
  /** `window.showOpenDialog`'s dialog; the window's when unset. */
  fileDialogs?: ExtensionPromptRegistry<OpenDialogRequest, string>;
  /** `window.showInputBox`'s box; the window's when unset. */
  inputBoxes?: ExtensionPromptRegistry<InputBoxRequest, string>;
}

/** Where an extension's `contributes.configuration` and `configurationDefaults` go. */
export interface ConfigurationContributionSink {
  addExtension: (
    extensionId: string,
    contributions: ConfigurationContributions,
    log?: Pick<Console, "warn">,
    options?: { builtIn?: boolean },
  ) => () => void;
}

export type ExtensionLogger = (message: string, error?: unknown) => void;

/** An API instance plus everything it handed out, for teardown on deactivate. */
export interface ExtensionApiHandle {
  api: OmnigentApi;
  dispose: () => void;
}

/** A disposed item that was never registered, for calls after deactivation. */
function inertSessionHeaderItem(
  extensionId: string,
  id: string | undefined,
  alignment: number | undefined,
  priority: number | undefined,
): omnigent.SessionHeaderItem {
  return {
    id: `${extensionId}.${id ?? "disposed"}`,
    alignment: (alignment === SessionHeaderItemAlignment.Right
      ? SessionHeaderItemAlignment.Right
      : SessionHeaderItemAlignment.Left) as omnigent.SessionHeaderItemAlignment,
    priority: typeof priority === "number" && Number.isFinite(priority) ? priority : undefined,
    text: "",
    tooltip: undefined,
    color: undefined,
    number: undefined,
    show: () => {},
    hide: () => {},
    dispose: () => {},
  };
}

export function createExtensionApi(
  extensionId: string,
  services: HostServices,
  logError: ExtensionLogger,
  { builtIn = false }: { builtIn?: boolean } = {},
): ExtensionApiHandle {
  const resources = new Set<DisposableLike>();
  // Once disposed (deactivate, failed or timed-out activation), the instance is
  // inert: a late caller gets handles that are already disposed, nothing more.
  let disposed = false;
  const refuse = (what: string) =>
    logError(`${what} called after the extension was deactivated; ignoring it`);
  const track = <T extends DisposableLike>(resource: T): T => {
    resources.add(resource);
    return resource;
  };

  // Host events delivered to this extension: a throwing or rejecting listener is
  // logged against the extension and never reaches other listeners or the UI.
  const guard = <T>(event: omnigent.Event<T>, name: string): omnigent.Event<T> => {
    return (listener, thisArgs, disposables) => {
      if (disposed) {
        refuse(name);
        return new Disposable(() => {});
      }
      const subscription = event((data) => {
        // A host event already being delivered when the extension was torn down.
        if (disposed) return;
        try {
          const result: unknown = listener.call(thisArgs, data);
          // By shape: zone.js replaces the global Promise, so instanceof misses async listeners.
          if (isThenable(result)) {
            result.then(undefined, (error: unknown) =>
              logError(`${name} listener rejected`, error),
            );
          }
        } catch (error) {
          logError(`${name} listener threw`, error);
        }
      });
      const tracked = track(
        new Disposable(() => {
          resources.delete(tracked);
          subscription.dispose();
        }),
      );
      if (Array.isArray(disposables)) disposables.push(tracked);
      return tracked;
    };
  };

  function createSessionHeaderItem(
    idOrAlignment?: string | omnigent.SessionHeaderItemAlignment,
    alignmentOrPriority?: omnigent.SessionHeaderItemAlignment | number,
    priority?: number,
  ): omnigent.SessionHeaderItem {
    const hasId = typeof idOrAlignment === "string";
    const id = hasId ? idOrAlignment : undefined;
    const alignment = hasId ? alignmentOrPriority : idOrAlignment;
    const itemPriority = hasId ? priority : alignmentOrPriority;
    if (disposed) {
      refuse("createSessionHeaderItem");
      return inertSessionHeaderItem(extensionId, id, alignment, itemPriority);
    }
    const item = services.headerItems.create(extensionId, id, alignment, itemPriority, (value) =>
      colors.cssColor(extensionId, value, "SessionHeaderItem.color"),
    );
    const dispose = item.dispose;
    item.dispose = () => {
      resources.delete(item);
      dispose();
    };
    return track(item);
  }

  function createTitleBarItem(
    id?: string,
    region?: omnigent.TitleBarRegion,
    priority?: number,
  ): omnigent.TitleBarItem {
    const registry = services.titleBarItems ?? windowTitleBarItems;
    const item = registry.create(
      extensionId,
      typeof id === "string" ? id : undefined,
      region,
      typeof priority === "number" ? priority : undefined,
      (value) => colors.cssColor(extensionId, value, "TitleBarItem.color"),
    );
    if (disposed) {
      refuse("createTitleBarItem");
      item.dispose();
      return item;
    }
    const dispose = item.dispose;
    item.dispose = () => {
      resources.delete(item);
      dispose();
    };
    return track(item);
  }

  /**
   * `window.showQuickPick`: a pick in the quick pick dialog, with this extension's name as its
   * provenance. Only after a user gesture (the page's transient activation, as `env.openExternal`
   * has it); otherwise, while another pick is open, or when the items fail, it resolves
   * `undefined`. Resolves the picked item's object (the one passed), or `undefined`.
   */
  function showQuickPick(items: unknown, options?: unknown): Promise<unknown> {
    if (disposed) {
      refuse("showQuickPick");
      return Promise.resolve(undefined);
    }
    if (!Array.isArray(items) && !isThenable(items)) {
      return Promise.reject(
        new TypeError("showQuickPick needs an array of items, or a promise of one"),
      );
    }
    const hasUserGesture = services.env?.hasUserGesture ?? pageHasUserGesture;
    if (!hasUserGesture()) {
      logError("window.showQuickPick refused outside a user gesture");
      return Promise.resolve(undefined);
    }
    const warn = (message: string) => logError(message);
    const registry = services.quickPicks ?? extensionQuickPicks;
    return registry.open(
      {
        ...quickPickOptions(options),
        extensionId,
        extensionName: services.views.displayNameOf(extensionId) ?? extensionId,
        entries: Promise.resolve(items).then((list) => checkQuickPickItems(list, warn)),
        scopeId: activeWorkbenchScope().id,
      },
      warn,
    );
  }

  /**
   * `window.showOpenDialog`: the workspace browser of a session (the session on screen by
   * default), listing folders and the files with the given extensions. Only after a user gesture,
   * as `showQuickPick`; resolves the absolute path of the file picked, or `undefined`.
   */
  function showOpenDialog(options?: unknown): Promise<string | undefined> {
    if (disposed) {
      refuse("showOpenDialog");
      return Promise.resolve(undefined);
    }
    const hasUserGesture = services.env?.hasUserGesture ?? pageHasUserGesture;
    if (!hasUserGesture()) {
      logError("window.showOpenDialog refused outside a user gesture");
      return Promise.resolve(undefined);
    }
    const warn = (message: string) => logError(message);
    const checked = openDialogOptions(options, services.workspace.activeSessionId, warn);
    if (!checked) return Promise.resolve(undefined);
    const registry = services.fileDialogs ?? extensionFileDialogs;
    return (
      registry.open(
        {
          ...checked,
          extensionId,
          extensionName: services.views.displayNameOf(extensionId) ?? extensionId,
          scopeId: activeWorkbenchScope().id,
        },
        warn,
      ) as Promise<string | undefined>
    ).then((file) => {
      if (file !== undefined) lastFilePickAt.set(extensionId, Date.now());
      return file;
    });
  }

  /**
   * `window.showInputBox`: one line of text in a box the host draws, headed by the extension's
   * name. Resolves the trimmed text accepted, or `undefined` on a dismissal. It needs a user
   * gesture, or a file this extension picked in its dialog within the last 30 s (the box comes
   * after the pick, when the activation has lapsed). One box at a time, as the quick pick.
   */
  function showInputBox(options?: unknown): Promise<string | undefined> {
    if (disposed) {
      refuse("showInputBox");
      return Promise.resolve(undefined);
    }
    const hasUserGesture = services.env?.hasUserGesture ?? pageHasUserGesture;
    const pickedRecently =
      Date.now() - (lastFilePickAt.get(extensionId) ?? -Infinity) < FILE_PICK_BOX_WINDOW_MS;
    if (!hasUserGesture() && !pickedRecently) {
      logError("window.showInputBox refused outside a user gesture or a recent file pick");
      return Promise.resolve(undefined);
    }
    const warn = (message: string) => logError(message);
    const registry = services.inputBoxes ?? extensionInputBoxes;
    return registry.open(
      {
        ...inputBoxOptions(options),
        extensionId,
        extensionName: services.views.displayNameOf(extensionId) ?? extensionId,
        scopeId: activeWorkbenchScope().id,
      },
      warn,
    );
  }

  function createComposerItem(
    idOrAlignment?: string | omnigent.ComposerItemAlignment,
    alignmentOrPriority?: omnigent.ComposerItemAlignment | number,
    priority?: number,
  ): omnigent.ComposerItem {
    const hasId = typeof idOrAlignment === "string";
    const id = hasId ? idOrAlignment : undefined;
    const alignment = hasId ? alignmentOrPriority : idOrAlignment;
    const itemPriority = hasId ? priority : alignmentOrPriority;
    const registry = services.composerItems ?? windowComposerItems;
    if (disposed) {
      refuse("createComposerItem");
      return detachedComposerItem(
        `${extensionId}:${id ?? "item"}`,
        alignment === ComposerItemAlignment.Right
          ? ComposerItemAlignment.Right
          : alignment === ComposerItemAlignment.BeforeModelPicker
            ? ComposerItemAlignment.BeforeModelPicker
            : ComposerItemAlignment.Left,
        typeof itemPriority === "number" ? itemPriority : undefined,
      );
    }
    const item = registry.create(extensionId, id, alignment, itemPriority, (value) =>
      colors.cssColor(extensionId, value, "ComposerItem.color"),
    );
    const dispose = item.dispose;
    item.dispose = () => {
      resources.delete(item);
      dispose();
    };
    return track(item);
  }

  const colors = services.colorThemes ?? windowColorThemes;
  const onDidChangeActiveColorTheme = guard<omnigent.ColorTheme>(
    (listener, thisArgs, disposables) => {
      const remove = colors.onDidChange((theme) =>
        listener.call(thisArgs, theme as omnigent.ColorTheme),
      );
      const subscription = new Disposable(remove);
      if (Array.isArray(disposables)) disposables.push(subscription);
      return subscription;
    },
    "onDidChangeActiveColorTheme",
  );

  const onDidChangeActiveSession = guard(
    services.sessions.onDidChangeActiveSession,
    "onDidChangeActiveSession",
  );
  const onDidChangeUsage = guard(services.sessions.onDidChangeUsage, "onDidChangeUsage");
  const onDidChangeChangedFiles = guard(
    services.workspace.onDidChangeChangedFiles,
    "onDidChangeChangedFiles",
  );
  const onDidChangeActiveSessionId = guard(
    services.workspace.onDidChangeActiveSessionId,
    "onDidChangeActiveSessionId",
  );
  const onDidChangeConfiguration = guard(
    services.workspace.onDidChangeConfiguration,
    "onDidChangeConfiguration",
  );
  const onDidChangeFiles = guard(services.workspace.onDidChangeFiles, "onDidChangeFiles");
  const onDidChangeViewRoot = guard(services.workspace.onDidChangeViewRoot, "onDidChangeViewRoot");
  const onDidChangeActiveSessionTree = guard(
    services.sessionTree.onDidChangeActiveSessionTree,
    "onDidChangeActiveSessionTree",
  );
  const onDidChangeChildSessions = guard(
    services.sessionTree.onDidChangeChildSessions,
    "onDidChangeChildSessions",
  );
  const onDidChangeActiveSessionTasks = guard(
    services.tasks.onDidChangeActiveSessionTasks,
    "onDidChangeActiveSessionTasks",
  );

  function watchActiveSessionTasks(): omnigent.Disposable {
    if (disposed) {
      refuse("watchActiveSessionTasks");
      return new Disposable(() => {});
    }
    const watch = services.tasks.watch();
    const tracked = track(
      new Disposable(() => {
        resources.delete(tracked);
        watch.dispose();
      }),
    );
    return tracked;
  }

  function createPlanView(viewId: string): omnigent.PlanView {
    if (disposed) {
      refuse("createPlanView");
      return {
        content: { kind: "loading", label: "" },
        visible: false,
        onDidChangeVisibility: () => new Disposable(() => {}),
        dispose: () => {},
      };
    }
    const view = services.views.createPlanView(extensionId, viewId, logError);
    const dispose = view.dispose;
    view.dispose = () => {
      resources.delete(view);
      dispose();
    };
    return track(view);
  }

  const onDidChangeActiveSessionPullRequests = guard(
    services.pullRequests.onDidChangeActiveSessionPullRequests,
    "onDidChangeActiveSessionPullRequests",
  );

  function watchActiveSessionPullRequests(): omnigent.PullRequestsWatch {
    if (disposed) {
      refuse("watchActiveSessionPullRequests");
      return { focus: undefined, dispose: () => {} };
    }
    const watch = services.pullRequests.watch();
    const dispose = watch.dispose;
    watch.dispose = () => {
      resources.delete(watch);
      dispose();
    };
    return track(watch);
  }

  function createPullRequestView(viewId: string): omnigent.PullRequestView {
    if (disposed) {
      refuse("createPullRequestView");
      return {
        content: { kind: "loading" },
        visible: false,
        onDidChangeVisibility: () => new Disposable(() => {}),
        dispose: () => {},
      };
    }
    const view = services.views.createPullRequestView(extensionId, viewId, logError);
    const dispose = view.dispose;
    view.dispose = () => {
      resources.delete(view);
      dispose();
    };
    return track(view);
  }

  function createMarkdownView(viewId: string): omnigent.MarkdownView {
    if (disposed) {
      refuse("createMarkdownView");
      return {
        content: { kind: "loading" },
        visible: false,
        onDidChangeVisibility: () => new Disposable(() => {}),
        dispose: () => {},
      };
    }
    const view = services.views.createMarkdownView(extensionId, viewId, logError);
    const dispose = view.dispose;
    view.dispose = () => {
      resources.delete(view);
      dispose();
    };
    return track(view);
  }

  function registerHostProvider(provider: omnigent.GitHostProvider): omnigent.Disposable {
    if (disposed) {
      refuse("registerHostProvider");
      return new Disposable(() => {});
    }
    if (
      typeof provider !== "object" ||
      provider === null ||
      typeof provider.id !== "string" ||
      provider.id === "" ||
      typeof provider.matchUrl !== "function"
    ) {
      throw new TypeError("a git host provider needs an id and a matchUrl function");
    }
    const id = provider.id;
    const matchUrl = provider.matchUrl.bind(provider);
    const unregister = services.gitHosts.register({
      id,
      matchUrl: (url) => {
        const result = matchUrl(url);
        if (isThenable(result)) {
          logError(`git host provider ${id} returned a promise; matchUrl must answer at once`);
          return undefined;
        }
        return result;
      },
    });
    const tracked = track(
      new Disposable(() => {
        resources.delete(tracked);
        unregister();
      }),
    );
    return tracked;
  }

  function createTreeView<T>(
    viewId: string,
    options: omnigent.TreeViewOptions<T>,
  ): omnigent.TreeView<T> {
    if (disposed) {
      refuse("createTreeView");
      return {
        title: undefined,
        description: undefined,
        message: undefined,
        messageSeverity: undefined,
        notice: undefined,
        tag: undefined,
        badge: undefined,
        visible: false,
        onDidChangeVisibility: () => new Disposable(() => {}),
        filter: "",
        onDidChangeFilter: () => new Disposable(() => {}),
        setFilter: () => {},
        filterFields: Object.freeze({}),
        selection: Object.freeze([]),
        onDidChangeSelection: () => new Disposable(() => {}),
        reveal: () => Promise.reject(new Error("the extension was deactivated")),
        location: undefined,
        onDidChangeLocation: () => new Disposable(() => {}),
        searchInput: undefined,
        presentation: "tree",
        dispose: () => {},
      };
    }
    const view = services.views.createTreeView(extensionId, viewId, options, logError);
    const dispose = view.dispose;
    view.dispose = () => {
      resources.delete(view);
      dispose();
    };
    return track(view);
  }
  const reportEmitterError = (error: unknown) => logError("EventEmitter listener threw", error);

  // The layout's read side: plain data, and events that report only changes (layout plan L10).
  // Their listeners are made on an extension's first subscription, so an extension that never
  // listens to the layout costs nothing.
  const layout = services.layout ?? layoutService;
  let layoutEvents: ExtensionLayoutEvents | undefined;
  const layoutEventsOf = (): ExtensionLayoutEvents =>
    (layoutEvents ??= new ExtensionLayoutEvents(layout, reportEmitterError));
  const onDidChangePartVisibility = guard<PartVisibilityChange>(
    (listener, thisArgs, disposables) =>
      layoutEventsOf().visibility.event(listener, thisArgs, disposables),
    "onDidChangePartVisibility",
  );
  const onDidChangeActiveViewContainer = guard<string | undefined>(
    (listener, thisArgs, disposables) =>
      layoutEventsOf().activeViewContainer.event(listener, thisArgs, disposables),
    "onDidChangeActiveViewContainer",
  );
  const onDidChangeLayout = guard<void>(
    (listener, thisArgs, disposables) =>
      layoutEventsOf().layout.event(listener, thisArgs, disposables),
    "onDidChangeLayout",
  );

  // At most MAX_TOASTS_IN_FLIGHT of this extension's toasts (messages and progress) are up at
  // once; past that one is not shown (logged once per burst).
  let toastsInFlight = 0;
  let toastCapWarned = false;
  function takeToastSlot(name: string): (() => void) | undefined {
    if (toastsInFlight >= MAX_TOASTS_IN_FLIGHT) {
      if (!toastCapWarned) {
        toastCapWarned = true;
        console.warn(
          `[omnigent-extensions] ${extensionId}: ${name} not shown, ${MAX_TOASTS_IN_FLIGHT} of its toasts are already up`,
        );
      }
      return undefined;
    }
    toastsInFlight += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      toastsInFlight -= 1;
      if (toastsInFlight === 0) toastCapWarned = false;
    };
  }
  /** A progress notification counted in the cap; past it, the task runs with none shown. */
  function openCountedProgress(title: string, name: string): ProgressNotification {
    const release = takeToastSlot(name);
    if (release === undefined) return { report: () => {}, close: () => {} };
    const notification = services.notifications.openProgress(title);
    return {
      report: (message) => notification.report(message),
      close: (error) => {
        notification.close(error);
        release();
      },
    };
  }
  const countedNotifications: Notifications = {
    openProgress: (title) => openCountedProgress(title, "withProgress"),
    info: (message, onClose) => services.notifications.info(message, onClose),
    warning: (message, onClose) => services.notifications.warning(message, onClose),
    error: (message, onClose) => services.notifications.error(message, onClose),
    choose: (kind, message, items) => services.notifications.choose(kind, message, items),
  };

  // Progress this extension shows; a Node command's progress joins the latest one.
  const openProgress: ProgressReporter[] = [];
  const trackProgress = (progress: ProgressReporter) => {
    openProgress.push(progress);
    return () => {
      const index = openProgress.lastIndexOf(progress);
      if (index >= 0) openProgress.splice(index, 1);
    };
  };

  function withProgress<R>(
    options: omnigent.ProgressOptions,
    task: (progress: omnigent.Progress<omnigent.ProgressReport>) => R | Promise<R>,
  ): Promise<R> {
    if (disposed) {
      refuse("withProgress");
      return Promise.reject(new Error("the extension was deactivated"));
    }
    const title = typeof options?.title === "string" && options.title ? options.title : extensionId;
    const location = options?.location as { viewId?: unknown; hostId?: unknown } | undefined;
    const hostId = location?.hostId;
    if (hostId !== undefined) {
      if (typeof hostId !== "string" || !hostId) {
        return Promise.reject(new Error("withProgress: location.hostId must be a host id"));
      }
      // Inline at the host, as VS Code's window progress; a failure is not shown there.
      const handle = services.hostProgress.begin(hostId, title);
      const progress: omnigent.Progress<omnigent.ProgressReport> = Object.freeze({
        report(value: omnigent.ProgressReport) {
          if (typeof value?.message === "string") handle.report(value.message);
        },
      });
      const untrack = trackProgress(progress);
      let result: R | Promise<R>;
      try {
        result = task(progress);
      } catch (error) {
        untrack();
        handle.end();
        return Promise.reject(error);
      }
      return Promise.resolve(result).finally(() => {
        untrack();
        handle.end();
      });
    }
    const viewId = location?.viewId;
    if (typeof viewId === "string") {
      let end: () => void;
      try {
        end = services.views.beginProgress(extensionId, viewId, title);
      } catch (error) {
        return Promise.reject(error);
      }
      const report: omnigent.Progress<omnigent.ProgressReport> = { report: () => {} };
      let result: R | Promise<R>;
      try {
        result = task(report);
      } catch (error) {
        end();
        return Promise.reject(error);
      }
      return Promise.resolve(result).finally(end);
    }
    return runWithProgress(countedNotifications, title, task, trackProgress);
  }

  function registerCommand(
    id: string,
    handler: (...args: never[]) => unknown,
  ): omnigent.Disposable {
    if (disposed) {
      refuse("registerCommand");
      return new Disposable(() => {});
    }
    const registration = services.commands.register(extensionId, id, handler as CommandHandler, {
      builtIn,
    });
    const tracked = track(
      new Disposable(() => {
        resources.delete(tracked);
        registration.dispose();
      }),
    );
    return tracked;
  }

  /** Shows a Node command's progress in this extension's latest progress, or its own. */
  const nodeProgressSink = () => {
    const notifications = new Map<number, ProgressNotification>();
    const onProgress = (event: NodeProgressEvent) => {
      const joined = openProgress.at(-1);
      if (joined) {
        if (event.kind === "report") {
          joined.report({ message: event.message, increment: event.increment });
        }
        return;
      }
      if (event.kind === "start") {
        notifications.set(
          event.scope,
          openCountedProgress(event.title || extensionId, "Node progress"),
        );
      } else if (event.kind === "report") {
        notifications.get(event.scope)?.report(event.message);
      } else {
        notifications.get(event.scope)?.close(event.error);
        notifications.delete(event.scope);
      }
    };
    const closeAll = () => {
      for (const notification of notifications.values()) notification.close();
      notifications.clear();
    };
    return { onProgress, closeAll };
  };

  async function executeCommand<T = unknown>(id: string, ...args: unknown[]): Promise<T> {
    if (disposed) {
      refuse("executeCommand");
      throw new Error("the extension was deactivated");
    }
    const sink = nodeProgressSink();
    try {
      return (await services.commands.execute(id, args, sink.onProgress, { extensionId })) as T;
    } finally {
      sink.closeAll();
    }
  }

  let reconnectProviders = 0;
  function registerReconnectProvider(
    provider: omnigent.HostReconnectProvider,
  ): omnigent.Disposable {
    if (disposed) {
      refuse("registerReconnectProvider");
      return new Disposable(() => {});
    }
    reconnectProviders += 1;
    const providerId = `${extensionId}.hostReconnect#${reconnectProviders}`;
    const plainHost = (host: ReconnectHost): omnigent.ReconnectHost =>
      Object.freeze({
        hostId: host.hostId,
        name: host.name,
        status: host.status,
        sandboxProvider: host.sandboxProvider,
        resumable: host.resumable,
      });
    // One reconnect per host at a time; a second click joins it, and its progress
    // goes to every caller's reporter (the host shows it inline at the host).
    const running = new Map<
      string,
      { result: Promise<void | ReconnectOutcome>; reporters: Set<ProgressReporter>; last?: string }
    >();
    const unregister = services.hostReconnect.registry.register(providerId, {
      canReconnect: (host) => !disposed && provider.canReconnect(plainHost(host)),
      reconnect: (host, session) => {
        const existing = running.get(host.hostId);
        if (existing) {
          existing.reporters.add(session.progress);
          if (existing.last !== undefined) session.progress.report({ message: existing.last });
          return existing.result;
        }
        const entry: {
          result: Promise<void | ReconnectOutcome>;
          reporters: Set<ProgressReporter>;
          last?: string;
        } = { result: Promise.resolve(), reporters: new Set([session.progress]) };
        // Shown at the host while it runs, also to a session opened after the one that started it.
        const shown = services.hostProgress.begin(host.hostId, RECONNECT_STEP.starting);
        const progress: ProgressReporter = Object.freeze({
          report(value: ProgressReport) {
            if (typeof value?.message !== "string") return;
            entry.last = value.message;
            shown.report(value.message);
            for (const reporter of entry.reporters) reporter.report({ message: value.message });
          },
        });
        // A Node command's progress joins this reconnect's.
        const untrack = trackProgress(progress);
        entry.result = (async () => {
          const outcome = await provider.reconnect(plainHost(host), progress);
          services.hostReconnect.onReconnected?.();
          const detail = (outcome as { detail?: unknown } | undefined)?.detail;
          return typeof detail === "string" && detail ? { detail: detail.slice(0, 2000) } : {};
        })().finally(() => {
          untrack();
          shown.end();
          running.delete(host.hostId);
        });
        running.set(host.hostId, entry);
        return entry.result;
      },
    });
    const tracked = track(
      new Disposable(() => {
        resources.delete(tracked);
        unregister();
      }),
    );
    return tracked;
  }

  /**
   * A toast of `kind`. Without items it is a plain toast (as before); with items it resolves to
   * the chosen item, or undefined when it is dismissed (menus plan, decision 16).
   */
  function showMessage(
    kind: ToastKind,
    name: string,
    message: unknown,
    items: readonly unknown[],
  ): Promise<string | undefined> {
    if (disposed) {
      refuse(name);
      return Promise.resolve(undefined);
    }
    let choices: string[];
    try {
      choices = toastItems(name, items);
    } catch (error) {
      return Promise.reject(error);
    }
    // Past the cap a toast is not shown, and resolves as a dismissed one would.
    const release = takeToastSlot(name);
    if (release === undefined) return Promise.resolve(undefined);
    // Plain text, as menus plan rule 11: format characters and bidi controls dropped, capped.
    const text = plainText(String(message), MAX_TOAST_TEXT) ?? "";
    if (choices.length === 0) {
      services.notifications[kind](text, release);
      return Promise.resolve(undefined);
    }
    return services.notifications.choose(kind, text, choices).finally(release);
  }

  const api: OmnigentApi = {
    version: OMNIGENT_API_VERSION,
    Disposable,
    // Extension-created emitters report listener errors against this extension.
    EventEmitter: class<T> extends EventEmitter<T> {
      constructor() {
        super(reportEmitterError);
      }
    },
    SessionHeaderItemAlignment,
    ComposerItemAlignment:
      ComposerItemAlignment as unknown as typeof omnigent.ComposerItemAlignment,
    TreeItemCollapsibleState:
      TreeItemCollapsibleState as unknown as typeof omnigent.TreeItemCollapsibleState,
    QuickPickItemKind: QuickPickItemKind as unknown as typeof omnigent.QuickPickItemKind,
    ThemeColor: ThemeColor as unknown as typeof omnigent.ThemeColor,
    ColorThemeKind: ColorThemeKind as unknown as typeof omnigent.ColorThemeKind,
    window: Object.freeze({
      get activeColorTheme() {
        return colors.active as omnigent.ColorTheme;
      },
      onDidChangeActiveColorTheme,
      getThemeToken: (id: string) => colors.getToken(extensionId, id),
      createSessionHeaderItem,
      createTitleBarItem,
      createComposerItem,
      showQuickPick: showQuickPick as unknown as typeof omnigent.window.showQuickPick,
      showOpenDialog: showOpenDialog as unknown as typeof omnigent.window.showOpenDialog,
      showInputBox: showInputBox as unknown as typeof omnigent.window.showInputBox,
      createTreeView,
      createPlanView,
      createPullRequestView,
      createMarkdownView,
      withProgress,
      showInformationMessage: (message: string, ...items: string[]) =>
        showMessage("info", "showInformationMessage", message, items),
      showWarningMessage: (message: string, ...items: string[]) =>
        showMessage("warning", "showWarningMessage", message, items),
      showErrorMessage: (message: string, ...items: string[]) =>
        showMessage("error", "showErrorMessage", message, items),
      layout: Object.freeze({
        isPartVisible: (part: omnigent.WorkbenchPart) => isPart(part) && layout.isVisible(part),
        getPartSize: (part: omnigent.WorkbenchPart): omnigent.PartSize | undefined => {
          if (!isPart(part)) return undefined;
          const size = layout.getSize(part);
          return size ? Object.freeze({ width: size.width, height: size.height }) : undefined;
        },
        get sideBarLocation(): "left" | "right" {
          return layout.getLocation(Parts.SIDEBAR_PART) === "right" ? "right" : "left";
        },
        get activeViewContainer(): string | undefined {
          return visibleViewContainer(layout);
        },
        get width(): omnigent.LayoutWidth {
          return layoutWidthOf(layout.getViewport());
        },
        onDidChangePartVisibility,
        onDidChangeActiveViewContainer,
        onDidChangeLayout,
      }),
    }),
    commands: Object.freeze({ registerCommand, executeCommand }),
    hosts: Object.freeze({ registerReconnectProvider }),
    git: Object.freeze({
      registerHostProvider,
      matchPullRequestUrl: (url: string) => {
        const match = services.gitHosts.match(String(url));
        return match ? Object.freeze({ ...match }) : undefined;
      },
    }),
    pullRequests: Object.freeze({
      get activeSessionPullRequests() {
        return services.pullRequests.activeSessionPullRequests;
      },
      onDidChangeActiveSessionPullRequests,
      watchActiveSessionPullRequests,
    }),
    workspace: Object.freeze({
      get activeSessionId() {
        return services.workspace.activeSessionId;
      },
      get viewRoot() {
        return services.workspace.viewRoot;
      },
      onDidChangeViewRoot,
      setViewRoot: (path: string | undefined): Promise<boolean> => {
        if (disposed) {
          refuse("setViewRoot");
          return Promise.resolve(false);
        }
        return services.workspace.setViewRoot(path, (message) => logError(message));
      },
      getChangedFiles: () => services.workspace.getChangedFiles(),
      get changedFilesError() {
        return services.workspace.changedFilesError;
      },
      get availability() {
        return services.workspace.availability;
      },
      get servedFromHost() {
        return services.workspace.servedFromHost;
      },
      onDidChangeChangedFiles,
      onDidChangeActiveSessionId,
      getConfiguration: (section?: string) =>
        services.workspace.getConfiguration(section, { extensionId, builtIn }),
      onDidChangeConfiguration,
      findTextInFiles: (
        query: omnigent.TextSearchQuery,
        options?: omnigent.FindTextInFilesOptions,
        token?: omnigent.CancellationToken,
      ) => {
        if (disposed) {
          refuse("findTextInFiles");
          return Promise.reject(new Error("the extension was deactivated"));
        }
        return services.workspace.findTextInFiles(query, options, token);
      },
      validateTextSearchQuery: (query: omnigent.TextSearchQuery) => textSearchQueryProblem(query),
      get rootPath() {
        return services.workspace.rootPath;
      },
      fs: Object.freeze({
        readDirectory: (path: string) => {
          if (disposed) {
            refuse("readDirectory");
            return Promise.reject(new Error("the extension was deactivated"));
          }
          return services.workspace.readDirectory(path);
        },
        readFile: (sessionId: string, path: string) => {
          if (disposed) {
            refuse("readFile");
            return Promise.reject(new Error("the extension was deactivated"));
          }
          return services.workspace.readFile(sessionId, path);
        },
      }),
      findFiles: (query: omnigent.FileSearchQuery, token?: omnigent.CancellationToken) => {
        if (disposed) {
          refuse("findFiles");
          return Promise.reject(new Error("the extension was deactivated"));
        }
        return services.workspace.findFiles(query, token);
      },
      onDidChangeFiles,
    }),
    sessions: Object.freeze({
      get activeSession() {
        return services.sessions.activeSession;
      },
      get activeSessionUsage() {
        return services.sessions.activeSessionUsage;
      },
      onDidChangeActiveSession,
      onDidChangeUsage,
      get activeSessionTreeRoot() {
        return services.sessionTree.activeSessionTreeRoot;
      },
      onDidChangeActiveSessionTree,
      getChildSessions: (sessionId: string) => services.sessionTree.getChildSessions(sessionId),
      getSession: (sessionId: string) => services.sessionTree.getSession(sessionId),
      onDidChangeChildSessions,
      get activeSessionTasks() {
        return services.tasks.activeSessionTasks;
      },
      onDidChangeActiveSessionTasks,
      watchActiveSessionTasks,
    }),
    CancellationTokenSource,
    env: createEnvApi(
      extensionId,
      { ...services.env, activeSessionId: () => services.workspace.activeSessionId },
      () => disposed,
    ),
  };

  return {
    api: Object.freeze(api),
    dispose: () => {
      disposed = true;
      layoutEvents?.dispose();
      const owned = [...resources];
      resources.clear();
      disposeAll(owned, (error) => logError("dispose failed", error));
    },
  };
}
