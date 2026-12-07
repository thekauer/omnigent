// Host services for tests: real registries, recorded notifications.
import { ComposerItemRegistry } from "./composerItems";
import { TitleBarItemRegistry } from "@/workbench/titleBar";
import { HostProgressLocations } from "@/lib/hostProgress";
import { HostReconnectProviderRegistry } from "@/lib/hostReconnectProviders";
import type { HostServices } from "./api";
import { CommandRegistry } from "./commands";
import type { Notifications } from "./progress";
import { SessionHeaderItemRegistry } from "./sessionHeaderItems";
import { SessionsService } from "./sessionsService";
import { SessionTreeService } from "./sessionTreeService";
import { GitHostProviderRegistry } from "@/lib/gitHostProviders";
import { PullRequestsService } from "./pullRequestsService";
import { TasksService } from "./tasksService";
import { RailViewRegistry } from "@/shell/railViews";
import { WorkspaceBridge } from "@/shell/workspaceBridge";
import { ContextKeyService } from "./contextKeys";
import { ViewsService } from "./viewsService";
import { LayoutService } from "@/workbench/layoutService";
import { ViewContainerRegistry } from "@/workbench/viewContainers";
import { WorkspaceService } from "./workspaceService";

export interface RecordedNotification {
  kind: "progress" | "info" | "warning" | "error" | "choose";
  /** The buttons a toast with items drew (the chosen one is the answer, not recorded here). */
  items?: readonly string[];
  /** The kind of a toast with items. */
  toast?: "info" | "warning" | "error";
  title: string;
  messages: (string | undefined)[];
  closed: boolean;
  error?: string;
}

/** Notifications that record what an extension showed. */
export function recordingNotifications(): Notifications & {
  shown: RecordedNotification[];
  /** Queues the answers the next toasts with items resolve to, in order. */
  answer: (...chosen: (string | undefined)[]) => void;
} {
  const shown: RecordedNotification[] = [];
  const answers: (string | undefined)[] = [];
  return {
    shown,
    answer(...chosen) {
      answers.push(...chosen);
    },
    openProgress(title) {
      const entry: RecordedNotification = { kind: "progress", title, messages: [], closed: false };
      shown.push(entry);
      return {
        report(message) {
          if (!entry.closed) entry.messages.push(message);
        },
        close(error) {
          if (entry.closed) return;
          entry.closed = true;
          if (error !== undefined) entry.error = error;
        },
      };
    },
    info(message, onClose) {
      shown.push({ kind: "info", title: message, messages: [], closed: true });
      onClose?.();
    },
    warning(message, onClose) {
      shown.push({ kind: "warning", title: message, messages: [], closed: true });
      onClose?.();
    },
    error(message, onClose) {
      shown.push({ kind: "error", title: message, messages: [], closed: true });
      onClose?.();
    },
    // The next queued answer (none queued: a dismissal).
    choose(kind, message, items) {
      shown.push({
        kind: "choose",
        title: message,
        messages: [],
        closed: true,
        items,
        toast: kind,
      });
      return Promise.resolve(answers.shift());
    },
  };
}

const emptySessions = () =>
  new SessionsService({
    getState: () => ({
      sessionId: null,
      totalCostUsd: null,
      costHidden: false,
      usageByModel: null,
    }),
    subscribe: () => () => {},
  });

/** Views over their own registry and context keys, running commands through `commands`. */
export function testViewsService(
  commands: CommandRegistry,
  options: {
    registry?: RailViewRegistry;
    contextKeys?: ContextKeyService;
    showError?: (message: string) => void;
    containers?: ViewContainerRegistry;
  } = {},
): ViewsService {
  return new ViewsService({
    registry: options.registry ?? new RailViewRegistry(),
    containers: options.containers ?? new ViewContainerRegistry(),
    composerItems: new ComposerItemRegistry(),
    contextKeys: options.contextKeys ?? new ContextKeyService(),
    executeCommand: (command, args) => commands.execute(command, args, () => {}),
    showError: options.showError ?? (() => {}),
  });
}

export function hostServices(overrides: Partial<HostServices> = {}): HostServices {
  const commands = overrides.commands ?? new CommandRegistry();
  return {
    headerItems: overrides.headerItems ?? new SessionHeaderItemRegistry(),
    sessions: overrides.sessions ?? emptySessions(),
    commands,
    notifications: overrides.notifications ?? recordingNotifications(),
    hostReconnect: overrides.hostReconnect ?? { registry: new HostReconnectProviderRegistry() },
    hostProgress: overrides.hostProgress ?? new HostProgressLocations(),
    views: overrides.views ?? testViewsService(commands),
    workspace: overrides.workspace ?? new WorkspaceService(new WorkspaceBridge()),
    sessionTree: overrides.sessionTree ?? new SessionTreeService(new WorkspaceBridge()),
    tasks: overrides.tasks ?? new TasksService(new WorkspaceBridge()),
    pullRequests: overrides.pullRequests ?? new PullRequestsService(new WorkspaceBridge()),
    gitHosts: overrides.gitHosts ?? new GitHostProviderRegistry(),
    ...(overrides.keybindings ? { keybindings: overrides.keybindings } : {}),
    ...(overrides.themes ? { themes: overrides.themes } : {}),
    ...(overrides.colorThemes ? { colorThemes: overrides.colorThemes } : {}),
    ...(overrides.configuration ? { configuration: overrides.configuration } : {}),
    layout: overrides.layout ?? new LayoutService(),
    titleBarItems: overrides.titleBarItems ?? new TitleBarItemRegistry(),
    composerItems: overrides.composerItems ?? new ComposerItemRegistry(),
  };
}
