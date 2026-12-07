// The Changes tab: the changed files of the workspace on screen, as a flat list
// with folder subtitles or as a folder tree ("View as List" / "View as Tree", shown with
// `omnigent.changes.showViewMode` and remembered per chat session with
// `omnigent.workbench.persistViewState`), grouped by repository, with the search field,
// sort order and hidden-files toggle of the Files views.
import type * as Omnigent from "omnigent";
import {
  buildChangesModel,
  type ChangeNode,
  filesUnderViewRoot,
  isHiddenPath,
  normalizeMode,
  normalizeSortOrder,
  type SortOrder,
  treeItemFor,
  type ViewMode,
  viewMessage,
} from "./changesModel";
import { omnigent } from "./omnigent";

export const VIEW_ID = "omnigent.changes.view";
export const VIEW_AS_TREE_COMMAND = "omnigent.changes.viewAsTree";
export const VIEW_AS_LIST_COMMAND = "omnigent.changes.viewAsList";
export const REFRESH_COMMAND = "omnigent.changes.refresh";
export const SHOW_HIDDEN_COMMAND = "omnigent.changes.showHiddenFiles";
export const HIDE_HIDDEN_COMMAND = "omnigent.changes.hideHiddenFiles";
export const SORT_COMMANDS: Readonly<Record<string, SortOrder>> = Object.freeze({
  "omnigent.changes.sortByName": "alpha",
  "omnigent.changes.sortByRecent": "recent",
  "omnigent.changes.sortBySize": "size",
  "omnigent.changes.sortByType": "type",
});
/** Context keys the view/title `when` clauses read. */
export const VIEW_MODE_CONTEXT_KEY = "omnigent.changes.viewMode";
export const HAS_HIDDEN_CONTEXT_KEY = "omnigent.changes.hasHiddenFiles";
/** Set while the list could not be loaded: there is nothing to sort. */
export const LOAD_FAILED_CONTEXT_KEY = "omnigent.changes.loadFailed";
/** The hidden-files toggle's warning tooltip, naming the count. */
export const HIDDEN_TOOLTIP_CONTEXT_KEY = "omnigent.changes.hiddenFilesTooltip";
/** The workspaceState key of the mode, per chat session. */
export const VIEW_MODE_STATE_KEY = "viewMode";
const FILES_SECTION = "omnigent.files";
/** Shows the tree toggle; off, the list is flat. */
export const SHOW_VIEW_MODE_SETTING = "omnigent.changes.showViewMode";
/** Remembers the mode per chat session; off, a session switch goes back to the list. */
export const PERSIST_VIEW_STATE_SETTING = "omnigent.workbench.persistViewState";

export function activate(context: Omnigent.ExtensionContext): void {
  let mode: ViewMode = "list";
  let roots: ChangeNode[] = [];
  let session: string | undefined;
  const changed = new omnigent.EventEmitter<void>();
  const settings = () => omnigent.workspace.getConfiguration(FILES_SECTION);
  const setContext = (key: string, value: unknown) =>
    void omnigent.commands.executeCommand("setContext", key, value);

  const provider: Omnigent.TreeDataProvider<ChangeNode> = {
    onDidChangeTreeData: changed.event,
    getChildren: (element) => (element ? (element.kind === "file" ? [] : element.children) : roots),
    getTreeItem: (element) =>
      treeItemFor(element, omnigent.TreeItemCollapsibleState, "omnigent.openFile"),
  };
  const view = omnigent.window.createTreeView(VIEW_ID, { treeDataProvider: provider });

  const rebuild = () => {
    // The session's view root (`workspace.viewRoot`) scopes the list, the badge and the counts.
    const viewRoot = omnigent.workspace.viewRoot;
    const all = omnigent.workspace.getChangedFiles();
    const files = all === undefined ? undefined : filesUnderViewRoot(all, viewRoot);
    const error = omnigent.workspace.changedFilesError;
    const availability = omnigent.workspace.availability;
    const showHidden = settings().get<boolean>("showHidden", true);
    const model = buildChangesModel({
      files: all ?? [],
      mode,
      sort: normalizeSortOrder(settings().get("sortOrder")),
      showHidden,
      query: view.filter,
      viewRoot,
    });
    roots = model.roots;
    view.notice = availability === "available" ? undefined : availability;
    const { message, severity } = viewMessage(
      { files, error, query: view.filter, viewRoot },
      model,
      SHOW_HIDDEN_COMMAND,
    );
    view.message = message;
    view.messageSeverity = severity;
    view.tag = omnigent.workspace.servedFromHost
      ? {
          text: "Asleep",
          icon: "moon",
          tooltip:
            "Agent is asleep \u2014 files shown live from the host. Send a message to wake it.",
        }
      : undefined;
    view.badge = files?.length
      ? { value: files.length, tooltip: `${files.length} changed` }
      : undefined;
    const hiddenCount = (files ?? []).filter((file) => isHiddenPath(file.path)).length;
    setContext(HAS_HIDDEN_CONTEXT_KEY, hiddenCount > 0);
    setContext(LOAD_FAILED_CONTEXT_KEY, error !== undefined);
    setContext(
      HIDDEN_TOOLTIP_CONTEXT_KEY,
      `${hiddenCount} file${hiddenCount === 1 ? "" : "s"} in hidden directories. Click to show.`,
    );
    changed.fire();
  };
  const applyMode = (next: ViewMode) => {
    mode = next;
    setContext(VIEW_MODE_CONTEXT_KEY, mode);
    rebuild();
  };
  const enabled = (key: string) => omnigent.workspace.getConfiguration().get(key) === true;
  const showsViewMode = () => enabled(SHOW_VIEW_MODE_SETTING);
  const persists = () => enabled(PERSIST_VIEW_STATE_SETTING);
  // The mode the next session starts in: its remembered one when that is on, else the list.
  const readMode = (): ViewMode => {
    if (!showsViewMode() || !persists()) return "list";
    return normalizeMode(context.workspaceState.get(VIEW_MODE_STATE_KEY));
  };
  const setMode = async (next: ViewMode) => {
    applyMode(next);
    // Without a chat session there is nothing to remember it for.
    if (omnigent.workspace.activeSessionId !== undefined && persists()) {
      await context.workspaceState.update(VIEW_MODE_STATE_KEY, next);
    }
  };
  const onWorkspace = () => {
    const next = omnigent.workspace.activeSessionId;
    if (next !== session) {
      session = next;
      applyMode(readMode());
    } else {
      rebuild();
    }
  };

  context.subscriptions.push(
    view,
    changed,
    omnigent.commands.registerCommand(VIEW_AS_TREE_COMMAND, () => setMode("tree")),
    omnigent.commands.registerCommand(VIEW_AS_LIST_COMMAND, () => setMode("list")),
    omnigent.commands.registerCommand(REFRESH_COMMAND, () =>
      omnigent.commands.executeCommand("omnigent.refreshChangedFiles"),
    ),
    omnigent.commands.registerCommand(SHOW_HIDDEN_COMMAND, () =>
      settings().update("showHidden", true),
    ),
    omnigent.commands.registerCommand(HIDE_HIDDEN_COMMAND, () =>
      settings().update("showHidden", false),
    ),
    ...Object.entries(SORT_COMMANDS).map(([command, sort]) =>
      omnigent.commands.registerCommand(command, () => settings().update("sortOrder", sort)),
    ),
    omnigent.workspace.onDidChangeChangedFiles(onWorkspace),
    omnigent.workspace.onDidChangeViewRoot(rebuild),
    omnigent.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(FILES_SECTION)) rebuild();
      // The toggle went away: back to the list. The settings turning on (an extension's
      // defaults arriving) brings back the session's remembered mode.
      if (
        event.affectsConfiguration(SHOW_VIEW_MODE_SETTING) ||
        event.affectsConfiguration(PERSIST_VIEW_STATE_SETTING)
      ) {
        if (!showsViewMode()) applyMode("list");
        else if (persists()) applyMode(readMode());
      }
    }),
    view.onDidChangeFilter(rebuild),
    // A list that failed to load (a 502 on the first fetch, say) retries when shown.
    view.onDidChangeVisibility(({ visible }) => {
      if (visible && omnigent.workspace.changedFilesError !== undefined) {
        void omnigent.commands.executeCommand("omnigent.refreshChangedFiles");
      }
    }),
  );
  session = omnigent.workspace.activeSessionId;
  applyMode(readMode());
}
