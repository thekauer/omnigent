// Commands the host itself provides, as VS Code's built-in commands: `setContext`
// for `when` clauses, the workspace's file opener and changed-files refresh, and
// opening a session or sub-agent.
import type { WorkspaceBridge, WorkspaceTaskAction } from "@/shell/workspaceBridge";
import { Disposable } from "./base";
import type { CommandCaller, CommandHandler, CommandRegistry } from "./commands";
import type { ContextKeyService } from "./contextKeys";
import type { ThemeService } from "@/theme/themeService";
import { palettePageOf, showPalettePage } from "@/shell/palettePages";
import { useThemePickerStore } from "@/store/themePicker";
import { requestMountAction } from "@/workbench/mountRequests";
import { activeWorkbenchScope } from "@/workbench/workbenchScope";
import { openSettingsJsonEditor } from "@/store/settingsJsonEditor";

export const BUILT_IN_COMMAND_OWNER = "omnigent";
export const SET_CONTEXT_COMMAND = "setContext";
export const OPEN_FILE_COMMAND = "omnigent.openFile";
export const REFRESH_CHANGED_FILES_COMMAND = "omnigent.refreshChangedFiles";
/** Reloads the listings, searches and changed files of the workspace on screen. */
export const REFRESH_FILES_COMMAND = "omnigent.refreshFiles";
export const OPEN_SESSION_COMMAND = "omnigent.openSession";
export const OPEN_SUBAGENT_COMMAND = "omnigent.openSubagent";
export const SHOW_IN_CHAT_COMMAND = "omnigent.showInChat";
export const OPEN_WORKFLOW_COMMAND = "omnigent.openWorkflow";
export const TASKS_RUN_ACTION_COMMAND = "omnigent.tasks.runTaskAction";
export const TASKS_STOP_COMMAND = "omnigent.tasks.stop";
export const TASKS_CONTINUE_PLAN_COMMAND = "omnigent.tasks.continuePlan";
export const TASKS_SAVE_AS_WORKFLOW_COMMAND = "omnigent.tasks.saveAsWorkflow";
export const TASKS_START_WORKFLOW_COMMAND = "omnigent.tasks.startWorkflow";
export const TASKS_RELOAD_COMMAND = "omnigent.tasks.reload";
export const PULL_REQUESTS_LINK_COMMAND = "omnigent.pullRequests.link";
export const PULL_REQUESTS_UNLINK_COMMAND = "omnigent.pullRequests.unlink";
export const PULL_REQUESTS_REFRESH_COMMAND = "omnigent.pullRequests.refresh";
export const PULL_REQUESTS_MERGE_COMMAND = "omnigent.pullRequests.merge";
export const PULL_REQUESTS_UPDATE_LABELS_COMMAND = "omnigent.pullRequests.updateLabels";
export const PULL_REQUESTS_UPDATE_REVIEWERS_COMMAND = "omnigent.pullRequests.updateReviewers";
export const PULL_REQUESTS_POST_COMMENT_COMMAND = "omnigent.pullRequests.postComment";
/**
 * Chooses a colour theme: a contributed theme's id, a built-in palette's id, or none for
 * the default. Returns the chosen theme as `getActive()` reports it. The picker comes in
 * theming M7; until then extensions, the palette and the theming harness use this.
 */
export const SELECT_COLOR_THEME_COMMAND = "omnigent.selectColorTheme";
/**
 * VS Code's "Preferences: Color Theme": the host's theme list (live preview, Escape reverts,
 * Enter keeps) as a page of ⌘K in the active mount, in place of the open palette's list or in a
 * palette it opens. Registered without a title, so it has no palette row of its own; a product
 * that hides the picker refuses it, and a call while a theme picker is open does nothing.
 */
export const SELECT_THEME_PICKER_COMMAND = "workbench.action.selectTheme";
/** VS Code's Quick Open: opens ⌘K in the active mount, with an optional query (a prefix). */
export const QUICK_OPEN_COMMAND = "workbench.action.quickOpen";
/** The longest query Quick Open takes. */
const MAX_QUICK_OPEN_QUERY = 256;
/**
 * VS Code's Open User Settings (JSON): the settings JSON editor, whether or not the UI offers
 * it (`workbench.settings.showSettingsJsonEntry`).
 */
export const OPEN_SETTINGS_JSON_COMMAND = "workbench.action.openSettingsJson";

const MERGE_METHODS = new Set(["merge", "squash", "rebase"]);
const MAX_LIST = 100;

function urlOf(command: string, value: unknown): string {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value) || value.length > 4096) {
    throw new TypeError(`${command} needs a pull request link`);
  }
  return value;
}

function namesOf(command: string, name: string, value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_LIST) {
    throw new TypeError(`${command} needs ${name} as a list of names`);
  }
  return value.map((item) => textOf(command, name, item));
}

function reviewersOf(
  command: string,
  name: string,
  value: unknown,
): { login: string; kind: "user" | "team" }[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_LIST) {
    throw new TypeError(`${command} needs ${name} as a list of reviewers`);
  }
  return value.map((item) => {
    const record =
      typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};
    const login = textOf(command, `${name} logins`, record.login);
    const kind = record.kind === "team" ? "team" : record.kind === "user" ? "user" : undefined;
    if (!login || !kind) throw new TypeError(`${command} needs each reviewer's login and kind`);
    return { login, kind };
  });
}

const TASK_ACTIONS: readonly WorkspaceTaskAction[] = ["run", "continue", "proceed", "retry"];
const MAX_TEXT = 4096;

const MAX_PATH = 4096;
const MAX_SESSION_ID = 500;

function positionOf(value: unknown): { line?: number; column?: number } | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { line, column } = value as { line?: unknown; column?: unknown };
  const valid = (number: unknown) => Number.isInteger(number) && (number as number) > 0;
  const position = {
    ...(valid(line) ? { line: line as number } : {}),
    ...(valid(column) ? { column: column as number } : {}),
  };
  return position.line === undefined && position.column === undefined ? undefined : position;
}

function sessionIdOf(command: string, value: unknown): string {
  if (typeof value !== "string" || value === "" || value.length > MAX_SESSION_ID) {
    throw new TypeError(`${command} needs a session id`);
  }
  return value;
}

function textOf(command: string, name: string, value: unknown): string {
  if (typeof value !== "string" || value.length > MAX_TEXT) {
    throw new TypeError(`${command} needs ${name}`);
  }
  return value;
}

function optionalText(command: string, name: string, value: unknown): string | undefined {
  return value === undefined || value === null ? undefined : textOf(command, name, value);
}

export function registerBuiltInCommands(
  commands: CommandRegistry,
  services: {
    contextKeys: ContextKeyService;
    workspace: WorkspaceBridge;
    themes?: Pick<ThemeService, "select" | "getActive" | "getProductPolicy">;
  },
): Disposable {
  const register = (id: string, handler: CommandHandler) =>
    commands.register(BUILT_IN_COMMAND_OWNER, id, handler, { builtIn: true });
  return Disposable.from(
    // An extension's call, or one run for an extension (its menu entry, tree item, title bar
    // item or welcome link): only its own keys (menus plan rule 9). No caller is the host.
    commands.register(
      BUILT_IN_COMMAND_OWNER,
      SET_CONTEXT_COMMAND,
      (caller, key, value) => {
        if (caller === undefined) {
          services.contextKeys.set(key, value);
          return;
        }
        const extensionId = (caller as Partial<CommandCaller> | null)?.extensionId;
        if (typeof extensionId !== "string" || extensionId === "") {
          throw new Error(`${SET_CONTEXT_COMMAND}: unknown caller`);
        }
        services.contextKeys.setForExtension(extensionId, key, value);
      },
      { builtIn: true, receivesCaller: true },
    ),
    register(SELECT_COLOR_THEME_COMMAND, (id) => {
      if (!services.themes) throw new Error(`${SELECT_COLOR_THEME_COMMAND}: no theme service`);
      if (id !== undefined && id !== null && typeof id !== "string") {
        throw new TypeError(`${SELECT_COLOR_THEME_COMMAND} needs a theme id`);
      }
      services.themes.select(id ?? null);
      return services.themes.getActive();
    }),
    register(SELECT_THEME_PICKER_COMMAND, () => {
      if (!services.themes) throw new Error(`${SELECT_THEME_PICKER_COMMAND}: no theme service`);
      if (services.themes.getProductPolicy?.()?.hidePicker === true) {
        throw new Error(`${SELECT_THEME_PICKER_COMMAND}: this product hides the theme picker`);
      }
      // A call while a theme picker is open (the dialog in any mount, or this mount's palette
      // page) is ignored, so it can't be re-opened in a loop.
      if (useThemePickerStore.getState().open) return;
      const mount = activeWorkbenchScope().id;
      if (palettePageOf(mount)?.page === "colorTheme") return;
      // ⌘K turns into the theme list in place, or opens on it.
      showPalettePage(mount, "colorTheme");
    }),
    register(QUICK_OPEN_COMMAND, (query) => {
      if (query !== undefined && query !== null) {
        // Plain text only: no line breaks or other control characters in the field.
        if (
          typeof query !== "string" ||
          query.length > MAX_QUICK_OPEN_QUERY ||
          /[\p{Cc}\p{Cf}]/u.test(query)
        ) {
          throw new TypeError(`${QUICK_OPEN_COMMAND} needs a short line of text`);
        }
      }
      requestMountAction(
        activeWorkbenchScope().id,
        "quickOpen",
        typeof query === "string" ? query : "",
      );
    }),
    register(OPEN_SETTINGS_JSON_COMMAND, () => {
      openSettingsJsonEditor();
    }),
    register(OPEN_FILE_COMMAND, (path, position) => {
      if (typeof path !== "string" || path === "" || path.length > MAX_PATH) {
        throw new TypeError(`${OPEN_FILE_COMMAND} needs a workspace path`);
      }
      const at = positionOf(position);
      if (at) services.workspace.openFile(path, at);
      else services.workspace.openFile(path);
    }),
    register(OPEN_SESSION_COMMAND, (sessionId) => {
      services.workspace.openSession(sessionIdOf(OPEN_SESSION_COMMAND, sessionId), {
        asSubagent: false,
      });
    }),
    register(OPEN_SUBAGENT_COMMAND, (sessionId) => {
      services.workspace.openSession(sessionIdOf(OPEN_SUBAGENT_COMMAND, sessionId), {
        asSubagent: true,
      });
    }),
    register(REFRESH_CHANGED_FILES_COMMAND, () => services.workspace.refreshChangedFiles()),
    register(REFRESH_FILES_COMMAND, () => services.workspace.refreshFiles()),
    register(SHOW_IN_CHAT_COMMAND, (sessionId, markerId) => {
      const id = sessionIdOf(SHOW_IN_CHAT_COMMAND, sessionId);
      const marker = textOf(SHOW_IN_CHAT_COMMAND, "a marker id", markerId);
      if (marker === "") throw new TypeError(`${SHOW_IN_CHAT_COMMAND} needs a marker id`);
      services.workspace.tasksActions(id).showInChat(marker);
    }),
    register(OPEN_WORKFLOW_COMMAND, (workflowId) => {
      const id = textOf(OPEN_WORKFLOW_COMMAND, "a workflow id", workflowId);
      if (id === "") throw new TypeError(`${OPEN_WORKFLOW_COMMAND} needs a workflow id`);
      services.workspace.tasksActions().openWorkflow(id);
    }),
    register(TASKS_RUN_ACTION_COMMAND, (sessionId, action, taskName) => {
      const id = sessionIdOf(TASKS_RUN_ACTION_COMMAND, sessionId);
      if (!TASK_ACTIONS.includes(action as WorkspaceTaskAction)) {
        throw new TypeError(`${TASKS_RUN_ACTION_COMMAND} needs one of ${TASK_ACTIONS.join(", ")}`);
      }
      services.workspace
        .tasksActions(id)
        .taskAction(
          action as WorkspaceTaskAction,
          textOf(TASKS_RUN_ACTION_COMMAND, "a task name", taskName),
        );
    }),
    register(TASKS_STOP_COMMAND, (sessionId) => {
      services.workspace.tasksActions(sessionIdOf(TASKS_STOP_COMMAND, sessionId)).stopWork();
    }),
    register(TASKS_CONTINUE_PLAN_COMMAND, (sessionId, name) => {
      services.workspace
        .tasksActions(sessionIdOf(TASKS_CONTINUE_PLAN_COMMAND, sessionId))
        .continuePlan(optionalText(TASKS_CONTINUE_PLAN_COMMAND, "a plan name", name) ?? null);
    }),
    register(TASKS_SAVE_AS_WORKFLOW_COMMAND, (sessionId, name) => {
      services.workspace
        .tasksActions(sessionIdOf(TASKS_SAVE_AS_WORKFLOW_COMMAND, sessionId))
        .saveWorkflow(optionalText(TASKS_SAVE_AS_WORKFLOW_COMMAND, "a plan name", name) ?? "");
    }),
    register(TASKS_START_WORKFLOW_COMMAND, (sessionId, choice) => {
      const id = sessionIdOf(TASKS_START_WORKFLOW_COMMAND, sessionId);
      const record = (typeof choice === "object" && choice !== null ? choice : {}) as {
        description?: unknown;
        workflowId?: unknown;
      };
      const description = optionalText(
        TASKS_START_WORKFLOW_COMMAND,
        "a description",
        record.description,
      );
      const workflowId = optionalText(
        TASKS_START_WORKFLOW_COMMAND,
        "a workflow id",
        record.workflowId,
      );
      services.workspace.tasksActions(id).startWorkflow({
        ...(description === undefined ? {} : { description }),
        ...(workflowId === undefined ? {} : { workflowId }),
      });
    }),
    register(TASKS_RELOAD_COMMAND, (sessionId) => {
      services.workspace.tasksActions(sessionIdOf(TASKS_RELOAD_COMMAND, sessionId)).reload();
    }),
    // The pull requests of the workspace on screen; each refuses another session.
    register(PULL_REQUESTS_LINK_COMMAND, (sessionId, url) => {
      const id = sessionIdOf(PULL_REQUESTS_LINK_COMMAND, sessionId);
      const link = textOf(PULL_REQUESTS_LINK_COMMAND, "a pull request link", url).trim();
      if (!link) throw new TypeError(`${PULL_REQUESTS_LINK_COMMAND} needs a pull request link`);
      return services.workspace.pullRequestsActions(id).link(link);
    }),
    register(PULL_REQUESTS_UNLINK_COMMAND, (sessionId, url) =>
      services.workspace
        .pullRequestsActions(sessionIdOf(PULL_REQUESTS_UNLINK_COMMAND, sessionId))
        .unlink(urlOf(PULL_REQUESTS_UNLINK_COMMAND, url)),
    ),
    register(PULL_REQUESTS_REFRESH_COMMAND, (sessionId) =>
      services.workspace
        .pullRequestsActions(sessionIdOf(PULL_REQUESTS_REFRESH_COMMAND, sessionId))
        .refresh(),
    ),
    register(PULL_REQUESTS_MERGE_COMMAND, (sessionId, url, options) => {
      const command = PULL_REQUESTS_MERGE_COMMAND;
      const id = sessionIdOf(command, sessionId);
      const record =
        typeof options === "object" && options !== null ? (options as Record<string, unknown>) : {};
      const method = record.method;
      if (typeof method !== "string" || !MERGE_METHODS.has(method)) {
        throw new TypeError(`${command} needs a method: merge, squash or rebase`);
      }
      const expectedHead = textOf(command, "the expected head commit", record.expectedHead);
      if (!expectedHead) throw new TypeError(`${command} needs the expected head commit`);
      const account = optionalText(command, "an account", record.account);
      return services.workspace.pullRequestsActions(id).merge(urlOf(command, url), {
        method: method as "merge" | "squash" | "rebase",
        expectedHead,
        ...(account === undefined ? {} : { account }),
      });
    }),
    register(PULL_REQUESTS_UPDATE_LABELS_COMMAND, (sessionId, url, change) => {
      const command = PULL_REQUESTS_UPDATE_LABELS_COMMAND;
      const record =
        typeof change === "object" && change !== null ? (change as Record<string, unknown>) : {};
      return services.workspace
        .pullRequestsActions(sessionIdOf(command, sessionId))
        .updateLabels(urlOf(command, url), {
          add: namesOf(command, "labels to add", record.add),
          remove: namesOf(command, "labels to remove", record.remove),
        });
    }),
    register(PULL_REQUESTS_UPDATE_REVIEWERS_COMMAND, (sessionId, url, change) => {
      const command = PULL_REQUESTS_UPDATE_REVIEWERS_COMMAND;
      const record =
        typeof change === "object" && change !== null ? (change as Record<string, unknown>) : {};
      return services.workspace
        .pullRequestsActions(sessionIdOf(command, sessionId))
        .updateReviewers(urlOf(command, url), {
          add: reviewersOf(command, "reviewers to add", record.add),
          remove: reviewersOf(command, "reviewers to remove", record.remove),
        });
    }),
    register(PULL_REQUESTS_POST_COMMENT_COMMAND, (sessionId, url, body) => {
      const command = PULL_REQUESTS_POST_COMMENT_COMMAND;
      // The host refuses comments past its limit with the reason; this only bounds the copy.
      if (typeof body !== "string" || !body.trim() || body.length > 262_144) {
        throw new TypeError(`${command} needs a comment`);
      }
      const text = body;
      return services.workspace
        .pullRequestsActions(sessionIdOf(command, sessionId))
        .postComment(urlOf(command, url), text);
    }),
  );
}
