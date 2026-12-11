// The menus' plain data (VS Code's `MenuRegistry` data side, menus plan MN1): the menu ids the
// host registers, and the generic parse of `contributes.menus` and `contributes.submenus` into
// checked entries. Only the host registers menu ids; an extension adds entries to them.
import { isRailViewIconName } from "@/shell/railViewIcons";
import { parseWhen, type WhenClause } from "@/vscodeExtensions/when";
import { plainText, plainTitle } from "./plainText";

/** How a menu draws: a toolbar (inline `navigation`, the rest in "..."), or a list. */
export type MenuKind = "toolbar" | "list";

export interface MenuDescriptor {
  readonly id: string;
  readonly kind: MenuKind;
  /** The context keys the surface sets for its entries' `when` (documented per menu). */
  readonly contextKeys: readonly string[];
  /** Whether entries may open a `contributes.submenus` submenu. */
  readonly submenus: boolean;
  /** Built-in extensions may put host-drawn items (`builtInItem`) here. */
  readonly builtInItems?: boolean;
  /** The host-drawn item kinds allowed here (default: the title bar's). */
  readonly builtInItemKinds?: readonly string[];
  /** Built-in extensions may put host-drawn dynamic submenus (`builtInSubmenu`) here. */
  readonly builtInSubmenus?: readonly string[];
  /**
   * The labels and aria-labels the host draws on this surface for its own controls: a third
   * party's title reading like one of them is refused in this menu (rule 5).
   */
  readonly hostLabels?: readonly string[];
  /**
   * The icon names (`railViewIcon`) the host draws on this toolbar's own controls: a third party's
   * entry whose icon is one of them is refused in this menu, as a look-alike title is. Built-in
   * entries and a product's replacements keep theirs.
   */
  readonly hostIcons?: readonly string[];
  /** What the menu is, for the settings JSON's hover (markdown). */
  readonly description?: string;
}

/** The title bar's menus, one per region (layout plan L7). */
export const TITLE_BAR_MENUS = Object.freeze({
  "titleBar/left": "left",
  "titleBar/center": "center",
  "titleBar/right": "right",
} as const);

export type TitleBarRegion = (typeof TITLE_BAR_MENUS)[keyof typeof TITLE_BAR_MENUS];

/** The title bar items the host draws for built-in extensions' `builtInItem` entries. */
export const TITLE_BAR_ITEM_KINDS = Object.freeze([
  /** The theme's brand logo and the app's name. */
  "brand",
  /** VS Code's command center: opens the command palette. */
  "commandCenter",
  /** VS Code's layout controls: toggle the side bars. */
  "layoutControls",
  /** The profile (Accounts) and Settings (Manage). */
  "account",
] as const);

export type TitleBarItemKind = (typeof TITLE_BAR_ITEM_KINDS)[number];

/** The host-drawn items of the session menu: the Chat / Terminal modes and the workspace items. */
export const SESSION_MENU_ITEM_KINDS = Object.freeze(["viewModes", "workspace"] as const);

/** The host-drawn controls of the chat header's actions (`chat/title`). */
export const CHAT_TITLE_ITEM_KINDS = Object.freeze([
  /** The session's header items from extensions (`sessionHeaderItems`). */
  "sessionHeaderItems",
  /** The bound agent's info popover. */
  "agentInfo",
  /** The Terminal's split controls. */
  "terminalSplit",
  /** The desktop Chat / Terminal switch. */
  "viewModes",
] as const);

/** The session menu's host-drawn dynamic submenus (their lists are the host's). */
export const SESSION_BUILT_IN_SUBMENU_KINDS = Object.freeze([
  "openInGrid",
  "moveToProject",
] as const);

/** The project row's host-drawn dynamic submenu: Move (the project's place in the custom order). */
export const PROJECT_MOVE_SUBMENU = "projectMove";

/** The composer's host-drawn "+" control, in the composer toolbar (`chat/input`). */
export const CHAT_INPUT_ITEM_KINDS = Object.freeze(["addMenu"] as const);

/** The composer "+" menu's host-drawn dynamic submenu: the saved workflows to run. */
export const RUN_WORKFLOW_SUBMENU = "runWorkflow";

/** The file viewer's and file rows' dynamic submenu: the code editors and the file manager. */
export const OPEN_IN_BUILT_IN_SUBMENU = "openIn";

/** The account menu's host-drawn dynamic submenu: the servers it lists (managed, recent, current). */
export const SERVERS_SUBMENU = "servers";

/**
 * The settings sidebar's sections: a built-in data list, not a menu (decision 15). A product hides
 * a section with `hidden` (`settings/sections:<id>`), and the sections no third party contributes.
 */
export const SETTINGS_SECTIONS_LIST = "settings/sections";

/** The file viewer's own labels (its toolbar, its close, navigation and copy controls). */
export const VIEWER_MENU_LABELS: readonly string[] = Object.freeze([
  "More actions",
  "More file actions",
  "Close file viewer",
  "Previous file",
  "Next file",
  "Copy file path",
  "Open in…",
]);

/** The workspace tab menu's stock rows (their closing and pinning labels vary by the tab). */
export const WORKSPACE_TAB_MENU_LABELS: readonly string[] = Object.freeze([
  "Close other workspace tabs",
  "Close other tabs",
  "Move left",
  "Move right",
  "Pin tab",
  "Unpin tab",
  "Reopen closed tab",
]);

/** The labels the "+" new tab control's menu draws (the New tab page's rows are not menu items). */
export const NEW_TAB_MENU_LABELS: readonly string[] = Object.freeze(["New tab"]);

/** The labels the diff review's file and folder menus draw (their actions' titles). */
export const REVIEW_FILE_MENU_LABELS: readonly string[] = Object.freeze([
  "View File",
  "Open in new tab",
  "Show source diff",
  "Show rich diff",
  "Open on code host",
  "Open in code host",
  "Copy path",
  "Copy relative path",
  "Copy previous path",
  "Copy link to file",
  "Show in Finder",
  "Open in Finder",
  "Show in File Explorer",
  "Open in File Explorer",
  "Show in file manager",
  "Open in file manager",
  "Open in VS Code",
  "Open in Cursor",
  "Collapse folder",
  "Expand folder",
]);

/** The labels the diff review's toolbar draws on its own controls. */
export const REVIEW_TOOLBAR_LABELS: readonly string[] = Object.freeze([
  "More view options",
  "Compare changes with",
  "Search changed files",
  "Filter changed files",
  "Show changed files",
  "Hide changed files",
  "Show all files",
  "Show changes by language",
  "Show one language",
  "All languages",
  "Show hidden matches",
  "By path",
  "By size, largest first",
  "Inline",
  "Side by side",
]);

/** The labels a terminal's right-click menu's own items draw (held back in JSX, so reserved here). */
export const TERMINAL_MENU_LABELS: readonly string[] = Object.freeze([
  "Copy",
  "Paste",
  "Clear Scrollback",
]);

/** The labels a pane strip's own items draw (the strip's markup, shared with ⌘K). */
export const PANE_MENU_LABELS: readonly string[] = Object.freeze([
  "Split Right",
  "Split Down",
  "Maximize Pane",
  "Restore Panes",
  "Close Pane",
  "Move Pane…",
  "Move to Sidebar",
  "Swap with Pane Above",
  "Swap with Pane Below",
  "Swap with Pane Left",
  "Swap with Pane Right",
]);

/**
 * The labels the Files row menu draws (the file commands' titles, by the model). A third party's
 * title reading like one is refused in `explorer/context` (rule 5). The file manager's label
 * depends on the platform, so its variants are listed too.
 */
export const FILES_MENU_LABELS: readonly string[] = Object.freeze([
  "Open in new tab",
  "Open folder as root",
  "Copy path",
  "Copy relative path",
  "Copy link to file",
  "Show in Finder",
  "Open in Finder",
  "Show in File Explorer",
  "Open in File Explorer",
  "Show in file manager",
  "Open in file manager",
  "Open in VS Code",
  "Open in Cursor",
]);

/**
 * The composer's labels as the "+" control and menu draw them. The menus refuse a third party's
 * title that reads like one (rule 5), so the menus' `hostLabels` and the markup share this list.
 */
export const COMPOSER_LABELS = Object.freeze({
  add: "Add",
  moreActions: "More composer actions",
  attach: "Files and images",
  sideChat: "Start a new side chat",
  runWorkflow: "Run a workflow",
  goal: "Goal",
  goalUnavailable: "Available after starting a session",
  plan: "Plan",
  enterPlan: "Enter Plan mode",
  exitPlan: "Exit Plan mode",
  workInProject: "Work in a project",
  chooseProject: "Choose a project",
  noProjects: "No projects yet",
  session: "Session",
});

/** The labels the composer's menus draw on the host's own controls and headings. */
export const COMPOSER_HOST_LABELS: readonly string[] = Object.freeze(
  Object.values(COMPOSER_LABELS),
);

/** The chat message's labels as the message toolbar and the error notice draw them. */
export const CHAT_MESSAGE_LABELS = Object.freeze({
  copy: "Copy",
  copied: "Copied!",
  editAndResend: "Edit and resend",
  copyLink: "Copy link",
  forkFromHere: "Fork from here",
  moreActions: "More message actions",
  /** The error notice: its retry (or resume) button, its dismiss control and its copy controls. */
  retry: "Retry",
  resumeSession: "Resume session",
  dismissError: "Dismiss error message",
  dismissNotice: "Dismiss notice",
  copyError: "Copy error",
  errorCopied: "Error copied",
  copyErrorMessage: "Copy error message",
  errorMessageCopied: "Error message copied",
});

/** The code block strip's labels as the code block draws them. */
export const CODE_BLOCK_LABELS = Object.freeze({
  copyCode: "Copy Code",
  toggleWrap: "Toggle word wrap",
  enableWrap: "Enable word wrap",
  disableWrap: "Disable word wrap",
  openInShell: "Open in a new shell",
  moreActions: "More code actions",
});

/** The selection popup's labels as the popup draws them. */
export const SELECTION_LABELS = Object.freeze({
  reply: "Reply",
  askInSideChat: "Ask in side chat",
  moreActions: "More selection actions",
});

/** The chat header's labels as the header draws them (its controls and its "More" menu). */
export const CHAT_TITLE_LABELS = Object.freeze({
  shareSession: "Share session",
  sessionActions: "Session actions",
  conversationActions: "Conversation actions",
  agentTools: "Agent tools and policies",
  switchChatTerminal: "Switch between chat and terminal",
  chatView: "Chat view",
  terminalView: "Terminal view",
  moreSessionActions: "More session actions",
  addToProject: "Add to project",
  collapseRightPanel: "Collapse right panel",
  expandRightPanel: "Expand right panel",
});

/** The composer's context keys: each "+" action's shown and available state, and what the menus read. */
export const CHAT_INPUT_CONTEXT_KEYS: readonly string[] = Object.freeze([
  ...["attach", "sideChat", "goal", "plan"].flatMap((name) => [
    `omnigent.chatInput.${name}Shown`,
    `omnigent.chatInput.${name}Available`,
  ]),
  "omnigent.chatInput.planActive",
  "omnigent.chatInput.goalActive",
  "omnigent.chatInput.workflow",
  "omnigent.chatInput.workflowList",
  "omnigent.chatInput.projects",
  /** Whether the composer is disabled: the third-party buttons beside the "+" are disabled too. */
  "omnigent.chatInput.disabled",
]);

/** Every host-drawn dynamic submenu; a menu takes only the kinds its descriptor names. */
export const BUILT_IN_SUBMENU_KINDS = Object.freeze([
  ...SESSION_BUILT_IN_SUBMENU_KINDS,
  PROJECT_MOVE_SUBMENU,
  RUN_WORKFLOW_SUBMENU,
  OPEN_IN_BUILT_IN_SUBMENU,
  SERVERS_SUBMENU,
] as const);

export type BuiltInSubmenuKind = (typeof BUILT_IN_SUBMENU_KINDS)[number];

/** A host-drawn item of any menu: the title bar's or the session menu's. */
export type HostItemKind =
  | TitleBarItemKind
  | (typeof SESSION_MENU_ITEM_KINDS)[number]
  | (typeof CHAT_TITLE_ITEM_KINDS)[number]
  | (typeof CHAT_INPUT_ITEM_KINDS)[number];

/** The title a host-drawn submenu's entry carries (its label is the host's, by state). */
export const BUILT_IN_SUBMENU_TITLES: Readonly<Record<BuiltInSubmenuKind, string>> = Object.freeze({
  openInGrid: "Open in grid",
  moveToProject: "Move to project",
  [PROJECT_MOVE_SUBMENU]: "Move",
  [RUN_WORKFLOW_SUBMENU]: "Run a workflow",
  [OPEN_IN_BUILT_IN_SUBMENU]: "Open in",
  [SERVERS_SUBMENU]: "Servers",
});

export const MenuIds = Object.freeze({
  commandPalette: "commandPalette",
  viewTitle: "view/title",
  viewContainerTitle: "viewContainer/title",
  sidebarNavigation: "sidebar/navigation",
  titleBarLeft: "titleBar/left",
  titleBarCenter: "titleBar/center",
  titleBarRight: "titleBar/right",
  /** The session row's right-click and "...", the chat header's session menu, the kanban card. */
  sessionContext: "session/context",
  /** A project row's right-click and "...". */
  projectContext: "project/context",
  /** The Sessions and Projects section headers. */
  conversationSectionTitle: "conversations/section/title",
  /** The Sessions "+" (a plain button while it has no entries). */
  sessionNew: "session/new",
  /** A message's hover toolbar, and the error notice's actions (role `error`). */
  chatMessageTitle: "chat/message/title",
  /** A code block's strip in a chat message (its wrap, shell and copy controls). */
  chatCodeBlockTitle: "chat/codeBlock/title",
  /** The floating popup over selected message text (Reply, Ask in side chat). */
  chatSelection: "chat/selection",
  /** The chat header's actions (desktop cluster, and the phone menu's fold). */
  chatTitle: "chat/title",
  /** The composer toolbar: the "+" control, and third parties' buttons beside it. */
  chatInput: "chat/input",
  /** The composer's "+" menu. */
  chatInputAdd: "chat/input/add",
  /** A Files row's right-click menu (the Files tree, under the flag, the Files tab). */
  explorerContext: "explorer/context",
  /** The file viewer's toolbar (the file's Open in and third parties' buttons). */
  editorTitle: "editor/title",
  /** The file viewer's right-click menu: none in stock, drawn only for third parties. */
  editorContext: "editor/context",
  /** An extension tree view's row right-click; `inline` entries draw on the row. */
  viewItemContext: "view/item/context",
  /** A workspace tab's right-click menu (close, pin, move, reopen). */
  editorTitleContext: "editor/title/context",
  /** The "+" new tab control's right-click menu (none in stock: drawn only for third parties). */
  workspaceNewTab: "workspace/newTab",
  /** A diff review file's menu: the file header's "..." and a changed-files tree row. */
  scmResourceStateContext: "scm/resourceState/context",
  /** A diff review folder row's menu. */
  scmResourceFolderContext: "scm/resourceFolder/context",
  /** The diff review's toolbar (third parties' controls; the built-in toolbar is drawn in JSX). */
  scmTitle: "scm/title",
  /** A terminal's right-click menu (none in stock: drawn only for third parties). */
  terminalContext: "terminal/context",
  /** A pane strip's right-click menu (the pane's split, maximize, move, swap and close). */
  terminalTitleContext: "terminal/title/context",
  /** The account menu of the side bar's footer and the title bar (Settings, servers, sign out). */
  accountsContext: "accounts/context",
  /** An automation row's right-click and "..." (the automations list and page). */
  automationContext: "automation/context",
  /** A saved workflow row's right-click and "...". */
  workflowContext: "workflow/context",
  /** A saved grid's row right-click and "...". */
  gridContext: "grid/context",
  /** An inbox suggestion's dismiss menu. */
  inboxItemContext: "inbox/item/context",
});

const descriptors = new Map<string, MenuDescriptor>();

/** Registers a menu id (host only); returns its removal. */
export function registerMenu(descriptor: MenuDescriptor): () => void {
  if (descriptors.has(descriptor.id)) throw new Error(`menu '${descriptor.id}' already exists`);
  const frozen = Object.freeze({
    ...descriptor,
    contextKeys: Object.freeze([...descriptor.contextKeys]),
  });
  descriptors.set(descriptor.id, frozen);
  return () => {
    if (descriptors.get(descriptor.id) === frozen) descriptors.delete(descriptor.id);
  };
}

/** Every registered menu, in registration order. */
export function registeredMenus(): readonly MenuDescriptor[] {
  return [...descriptors.values()];
}

/** The descriptor of a registered menu id, if the host registered it. */
export function menuDescriptor(id: string): MenuDescriptor | undefined {
  return descriptors.get(id);
}

registerMenu({
  id: MenuIds.viewTitle,
  kind: "toolbar",
  contextKeys: ["view"],
  submenus: true,
  description:
    'The title bars of views (Files, Changes, Agents, extension views): `navigation` buttons, the rest in the "..." menu. Context key `view`.',
});
registerMenu({
  id: MenuIds.viewContainerTitle,
  kind: "toolbar",
  contextKeys: ["viewContainer"],
  submenus: false,
  description:
    "The title bars of view containers (the side bar's header, the right panel's controls). Context key `viewContainer`.",
});
registerMenu({
  id: MenuIds.commandPalette,
  kind: "list",
  contextKeys: [],
  submenus: false,
  description:
    "The Command Palette's rows of extensions' commands: an entry's `when` gates its command there (`\"false\"` hides it).",
});
registerMenu({
  id: MenuIds.sidebarNavigation,
  kind: "list",
  contextKeys: [],
  submenus: false,
  description: "The side bar's navigation rows.",
});
registerMenu({
  id: MenuIds.sessionContext,
  kind: "list",
  contextKeys: [
    "omnigent.sessionMenu",
    "omnigent.session.archived",
    "omnigent.session.pinned",
    "omnigent.session.owner",
    "omnigent.session.running",
  ],
  submenus: true,
  builtInItems: true,
  builtInItemKinds: SESSION_MENU_ITEM_KINDS,
  builtInSubmenus: SESSION_BUILT_IN_SUBMENU_KINDS,
  description:
    "A session's menu: the sidebar row's right-click and \"...\", the chat header's session menu, the kanban card. Context keys `omnigent.sessionMenu` (`sidebar`, `header`, `kanban`) and the `omnigent.session.*` keys documented in vscode_style_extensions.md. Args `{ sessionId }`.",
});
registerMenu({
  id: MenuIds.projectContext,
  kind: "list",
  contextKeys: ["omnigent.project.custom"],
  submenus: true,
  builtInSubmenus: [PROJECT_MOVE_SUBMENU],
  description:
    'A project row\'s right-click and "...". Context key `omnigent.project.custom`. Args `{ projectId }`.',
});
registerMenu({
  id: MenuIds.conversationSectionTitle,
  kind: "toolbar",
  contextKeys: [
    "omnigent.conversationSection",
    "omnigent.projects.menu",
    "omnigent.projects.canSort",
    "omnigent.projects.canExpandAll",
    "omnigent.projects.canCollapseAll",
    "omnigent.projects.canSelect",
  ],
  submenus: true,
  description:
    "The Sessions and Projects section headers' buttons. Context keys `omnigent.conversationSection` (`sessions`, `projects`) and the `omnigent.projects.*` keys documented in vscode_style_extensions.md. Args none.",
});
registerMenu({
  id: MenuIds.sessionNew,
  kind: "list",
  contextKeys: [],
  submenus: true,
  description:
    'The Sessions "+": a plain button while no extension adds entries. Args `{ projectId? }`.',
});
registerMenu({
  id: MenuIds.chatMessageTitle,
  kind: "toolbar",
  contextKeys: ["chatMessageRole", "chatMessagePending"],
  submenus: false,
  hostLabels: Object.values(CHAT_MESSAGE_LABELS),
  // The copy control's check mark, drawn once a message is copied.
  hostIcons: ["check"],
  description:
    "A message's hover toolbar and the error notice's actions. Context keys `chatMessageRole` (`user`, `assistant`, `error`) and `chatMessagePending`. Args `{ sessionId, messageId, role }`.",
});
registerMenu({
  id: MenuIds.chatCodeBlockTitle,
  kind: "toolbar",
  contextKeys: ["chatCodeBlockLanguage", "omnigent.chat.canRunInShell", "omnigent.chat.codeWrap"],
  submenus: false,
  hostLabels: Object.values(CODE_BLOCK_LABELS),
  // The strip's controls draw no icon a third party can name (the allowlist's).
  hostIcons: [],
  description:
    "A code block's strip in a chat message. Context keys `chatCodeBlockLanguage` (the fence's language), `omnigent.chat.canRunInShell` and `omnigent.chat.codeWrap`. Args `{ sessionId, messageId, language, code }`.",
});
registerMenu({
  id: MenuIds.chatSelection,
  kind: "toolbar",
  contextKeys: ["omnigent.chat.canAskInSideChat"],
  submenus: false,
  hostLabels: Object.values(SELECTION_LABELS),
  // "Ask in side chat" draws the messages icon.
  hostIcons: ["messages-square"],
  description:
    "The popup over selected message text. Context key `omnigent.chat.canAskInSideChat`. Args `{ sessionId, text }`.",
});
registerMenu({
  id: MenuIds.chatInput,
  kind: "toolbar",
  contextKeys: CHAT_INPUT_CONTEXT_KEYS,
  submenus: false,
  builtInItems: true,
  builtInItemKinds: CHAT_INPUT_ITEM_KINDS,
  hostLabels: COMPOSER_HOST_LABELS,
  // The "+" control's icon.
  hostIcons: ["plus"],
  description:
    'The composer toolbar: the "+" control and third parties\' buttons beside it. Context keys: the `omnigent.chatInput.*` keys documented in vscode_style_extensions.md. Args `{ sessionId? }`.',
});
registerMenu({
  id: MenuIds.chatInputAdd,
  kind: "list",
  contextKeys: CHAT_INPUT_CONTEXT_KEYS,
  submenus: false,
  builtInSubmenus: [RUN_WORKFLOW_SUBMENU],
  hostLabels: COMPOSER_HOST_LABELS,
  description:
    'The composer\'s "+" menu. Context keys: the `omnigent.chatInput.*` keys documented in vscode_style_extensions.md. Args `{ sessionId? }`.',
});
registerMenu({
  id: MenuIds.chatTitle,
  kind: "toolbar",
  contextKeys: [
    "omnigent.sessionMenu",
    "omnigent.session.owner",
    "omnigent.session.archived",
    "omnigent.session.canShare",
    "omnigent.session.canFork",
    "omnigent.layoutWidth",
  ],
  submenus: false,
  builtInItems: true,
  builtInItemKinds: CHAT_TITLE_ITEM_KINDS,
  hostLabels: Object.values(CHAT_TITLE_LABELS),
  // The "Chat view" button draws the messages icon.
  hostIcons: ["messages-square"],
  description:
    "The chat header's actions. Context keys `omnigent.sessionMenu` (`header`), `omnigent.session.owner`, `.archived`, `.canShare`, `.canFork` and the host's `omnigent.layoutWidth`. Args `{ sessionId }`. On a phone the third-party entries fold into the session menu.",
});
registerMenu({
  id: MenuIds.explorerContext,
  kind: "list",
  contextKeys: [
    "explorerResourceIsFolder",
    "resourceFilename",
    "resourceExtname",
    "resourcePath",
    "omnigent.files.canOpenInNewTab",
    "omnigent.files.canOpenAsRoot",
    "omnigent.files.canCopyPath",
    "omnigent.files.canCopyRelativePath",
    "omnigent.files.canCopyLink",
    "omnigent.files.canReveal",
    "omnigent.files.canOpenInVSCode",
    "omnigent.files.canOpenInCursor",
  ],
  submenus: true,
  hostLabels: FILES_MENU_LABELS,
  description:
    "A Files row's right-click menu. Context keys `explorerResourceIsFolder`, `resourceFilename`, `resourceExtname`, `resourcePath` and the `omnigent.files.can*` keys documented in vscode_style_extensions.md. Args `{ path, isDirectory, relativePath }`.",
});
registerMenu({
  id: MenuIds.editorTitle,
  kind: "toolbar",
  contextKeys: ["resourceFilename", "resourceExtname"],
  submenus: false,
  builtInSubmenus: [OPEN_IN_BUILT_IN_SUBMENU],
  hostLabels: [...FILES_MENU_LABELS, ...VIEWER_MENU_LABELS],
  // The viewer's own toolbar controls: preview and source, outline, diff, find and reveal.
  hostIcons: ["eye", "eye-off", "code", "list", "file-diff", "search", "folder-tree"],
  description:
    "The file viewer's toolbar. Context keys `resourceFilename` and `resourceExtname`. Args `{ path }`.",
});
registerMenu({
  id: MenuIds.editorContext,
  kind: "list",
  contextKeys: ["resourceFilename", "resourceExtname"],
  submenus: true,
  builtInSubmenus: [OPEN_IN_BUILT_IN_SUBMENU],
  hostLabels: [...FILES_MENU_LABELS, ...VIEWER_MENU_LABELS],
  description:
    "The file viewer's right-click menu (drawn only when a third party contributes). Context keys `resourceFilename` and `resourceExtname`. Args `{ path }`.",
});
registerMenu({
  id: MenuIds.editorTitleContext,
  kind: "list",
  contextKeys: [
    "omnigent.tabPinned",
    "omnigent.tab.canClose",
    "omnigent.tab.canCloseOthers",
    "omnigent.tab.canTogglePin",
    "omnigent.tab.canMoveLeft",
    "omnigent.tab.canMoveRight",
    "omnigent.tab.canReopen",
  ],
  submenus: false,
  hostLabels: WORKSPACE_TAB_MENU_LABELS,
  description:
    "A workspace tab's right-click menu. Context keys `omnigent.tabPinned` and the `omnigent.tab.can*` keys (whether the row is in the tab's menu now). Args `{ tabId }`.",
});
registerMenu({
  id: MenuIds.viewItemContext,
  kind: "list",
  contextKeys: ["view", "viewItem"],
  submenus: true,
  description:
    "An extension tree view's row right-click menu (drawn only when a third party contributes); `group` `inline` entries draw on the row. Context keys `view` and `viewItem` (the row's `contextValue`). Args `{ view, item: { id, label, contextValue, resourceUri } }`.",
});
registerMenu({
  id: MenuIds.workspaceNewTab,
  kind: "list",
  contextKeys: [],
  submenus: true,
  hostLabels: NEW_TAB_MENU_LABELS,
  description:
    'The "+" new tab control\'s right-click menu (drawn only when a third party contributes). No context keys. Args none.',
});
registerMenu({
  id: MenuIds.scmResourceStateContext,
  kind: "list",
  contextKeys: [
    "omnigent.diffSource",
    "omnigent.scm.canViewFile",
    "omnigent.scm.canOpenInNewTab",
    "omnigent.scm.canToggleRich",
    "omnigent.scm.canOpenOnCodeHost",
    "omnigent.scm.canCopyPath",
    "omnigent.scm.canCopyRelativePath",
    "omnigent.scm.canCopyPreviousPath",
    "omnigent.scm.canCopyLink",
    "omnigent.scm.canReveal",
    "omnigent.scm.canOpenInVSCode",
    "omnigent.scm.canOpenInCursor",
  ],
  submenus: true,
  hostLabels: REVIEW_FILE_MENU_LABELS,
  description:
    "A diff review file's menu (the file header's \"...\" and a changed-files tree row). Context keys `omnigent.diffSource` (`changes`, `pullRequest`) and the `omnigent.scm.can*` keys (whether the review lists the action for the file now). Args `{ path, previousPath?, change }`.",
});
registerMenu({
  id: MenuIds.scmResourceFolderContext,
  kind: "list",
  contextKeys: [
    "omnigent.diffSource",
    "omnigent.scm.canToggleFolder",
    "omnigent.scm.canCopyPath",
    "omnigent.scm.canCopyRelativePath",
  ],
  submenus: true,
  hostLabels: REVIEW_FILE_MENU_LABELS,
  description:
    "A diff review folder row's menu. Context keys `omnigent.diffSource` and the `omnigent.scm.can*` keys the folder lists. Args `{ path }`.",
});
registerMenu({
  id: MenuIds.scmTitle,
  kind: "toolbar",
  contextKeys: ["omnigent.diffSource"],
  submenus: true,
  hostLabels: REVIEW_TOOLBAR_LABELS,
  // The review toolbar's own controls: the file tree, search, filters, sort and the Changes tab.
  hostIcons: ["list-tree", "search", "filter", "arrow-down-wide-narrow", "file-diff"],
  description:
    'The diff review toolbar: third parties\' buttons (two inline, the rest in "More"). Context key `omnigent.diffSource`. Args none.',
});
registerMenu({
  id: MenuIds.terminalContext,
  kind: "list",
  contextKeys: ["terminalFocus"],
  submenus: true,
  hostLabels: TERMINAL_MENU_LABELS,
  description:
    "A terminal's right-click menu (drawn only when a third party contributes). Context key `terminalFocus`. Args `{ terminalId }`.",
});
registerMenu({
  id: MenuIds.terminalTitleContext,
  kind: "list",
  contextKeys: ["omnigent.pane.primary", "omnigent.pane.zoomed"],
  submenus: true,
  hostLabels: PANE_MENU_LABELS,
  description:
    "A pane strip's right-click menu (its own items, then third parties' entries). Context keys `omnigent.pane.primary` and `omnigent.pane.zoomed`. Args `{ paneId }`.",
});
for (const [id, region] of Object.entries(TITLE_BAR_MENUS)) {
  registerMenu({
    id,
    kind: "toolbar",
    contextKeys: [],
    submenus: false,
    builtInItems: true,
    description: `The title bar's ${region} region (\`window.titleBar.visible\`).`,
  });
}

/** Menu entries the host draws itself: the filter's fields toggle and the Open In menu. */
export const TOGGLE_FILTER_FIELDS_COMMAND = "omnigent.toggleFilterFields";
export const OPEN_IN_SUBMENU = "omnigent.openIn";

export type MenuItemTone = "warning" | "destructive";

export interface MenuItemContribution {
  /** The command the entry runs; empty for a submenu entry or a built-in item. */
  readonly command: string;
  /** Set for an entry that opens a submenu (`contributes.submenus`). */
  readonly submenu?: string;
  /** VS Code's `alt`: the command shown, and run, while Alt is held. */
  readonly alt?: string;
  readonly when: WhenClause | undefined;
  /** VS Code's `group`, with an optional `@order`. */
  readonly group: string | undefined;
  /** Omnigent: the button's tooltip instead of the command title. */
  readonly tooltip?: string;
  /** Omnigent: the warning color; `destructive` is for built-in extensions. */
  readonly tone?: MenuItemTone;
  /** A built-in extension's title bar item the host draws itself (`TITLE_BAR_ITEM_KINDS`). */
  readonly builtInItem?: HostItemKind;
  /** A built-in extension's dynamic submenu the host draws itself (`BUILT_IN_SUBMENU_KINDS`). */
  readonly builtInSubmenu?: BuiltInSubmenuKind;
}

export interface SubmenuContribution {
  readonly id: string;
  readonly label: string;
  readonly icon: string | undefined;
  readonly tooltip: string | undefined;
  readonly items: readonly MenuItemContribution[];
}

/** Security rule 7's caps. */
export const MAX_ENTRIES_PER_EXTENSION_MENU = 20;
export const MAX_ENTRIES_PER_MENU = 200;
export const MAX_SUBMENUS_PER_EXTENSION = 10;
/** A menu, its submenu, and theirs. */
export const MAX_SUBMENU_DEPTH = 3;
export const MAX_MENU_TITLE_LENGTH = 80;
export const MAX_MENU_TOOLTIP_LENGTH = 200;

/** `group@order` split: VS Code's group name and its order (0 when absent). */
export function parseMenuGroup(group: string | undefined): { name: string; order: number } {
  const text = group ?? "";
  const at = text.lastIndexOf("@");
  if (at === -1) return { name: text, order: 0 };
  const order = Number(text.slice(at + 1));
  return { name: text.slice(0, at), order: Number.isFinite(order) ? order : 0 };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function whenOf(value: unknown, where: string, warnings: string[]): WhenClause | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    warnings.push(`${where}: "when" must be a string`);
    return parseWhen("false");
  }
  try {
    return parseWhen(value);
  } catch (error) {
    warnings.push(`${where}: invalid when clause ${JSON.stringify(value)} (${String(error)})`);
    // An invalid clause never holds, as in VS Code.
    return parseWhen("false");
  }
}

function iconOf(value: unknown, where: string, warnings: string[]): string | undefined {
  if (value === undefined) return undefined;
  if (isRailViewIconName(value)) return value;
  warnings.push(`${where}: unknown icon ${JSON.stringify(value)}; using the default`);
  return undefined;
}

export interface ParseMenusOptions {
  readonly builtIn: boolean;
}

function menuItemOf(
  entry: unknown,
  where: string,
  warnings: string[],
  hostItemKinds: readonly string[],
  hostSubmenuKinds: readonly string[],
  builtIn: boolean,
): MenuItemContribution | undefined {
  if (!isRecord(entry)) {
    warnings.push(`${where} must be an object`);
    return undefined;
  }
  let builtInItem: TitleBarItemKind | undefined;
  if (entry.builtInItem !== undefined) {
    if (hostItemKinds.length === 0) {
      warnings.push(`${where}: "builtInItem" is for built-in extensions' menu items; ignoring it`);
    } else if (hostItemKinds.includes(entry.builtInItem as string)) {
      builtInItem = entry.builtInItem as TitleBarItemKind;
    } else {
      warnings.push(`${where}: unknown "builtInItem" ${JSON.stringify(entry.builtInItem)}`);
      return undefined;
    }
  }
  let builtInSubmenu: BuiltInSubmenuKind | undefined;
  if (entry.builtInSubmenu !== undefined) {
    if (hostSubmenuKinds.length === 0) {
      warnings.push(`${where}: "builtInSubmenu" is not allowed in this menu; ignoring it`);
      return undefined;
    }
    if (hostSubmenuKinds.includes(entry.builtInSubmenu as string)) {
      builtInSubmenu = entry.builtInSubmenu as BuiltInSubmenuKind;
    } else {
      warnings.push(`${where}: unknown "builtInSubmenu" ${JSON.stringify(entry.builtInSubmenu)}`);
      return undefined;
    }
  }
  const command = typeof entry.command === "string" ? entry.command : "";
  const submenu = typeof entry.submenu === "string" && entry.submenu !== "" ? entry.submenu : "";
  if (
    command === "" &&
    submenu === "" &&
    builtInItem === undefined &&
    builtInSubmenu === undefined
  ) {
    warnings.push(`${where}: "command" must be a non-empty string`);
    return undefined;
  }
  if (entry.group !== undefined && typeof entry.group !== "string") {
    warnings.push(`${where}: "group" must be a string`);
    return undefined;
  }
  let tone: MenuItemTone | undefined;
  if (entry.tone === "warning") tone = "warning";
  else if (entry.tone === "destructive" && builtIn) tone = "destructive";
  else if (entry.tone !== undefined)
    warnings.push(`${where}: "tone" must be "warning"; ignoring it`);
  let alt: string | undefined;
  if (entry.alt !== undefined) {
    if (typeof entry.alt !== "string" || entry.alt === "" || submenu !== "") {
      warnings.push(`${where}: "alt" must be a command id beside "command"; ignoring it`);
    } else {
      alt = entry.alt;
    }
  }
  const tooltip = plainText(entry.tooltip, MAX_MENU_TOOLTIP_LENGTH);
  return Object.freeze({
    command: submenu === "" ? command : "",
    ...(submenu === "" ? {} : { submenu }),
    ...(alt === undefined ? {} : { alt }),
    when: whenOf(entry.when, where, warnings),
    group: entry.group as string | undefined,
    ...(tooltip === undefined ? {} : { tooltip }),
    ...(tone === undefined ? {} : { tone }),
    ...(builtInItem === undefined ? {} : { builtInItem }),
    ...(builtInSubmenu === undefined ? {} : { builtInSubmenu }),
  });
}

/** `contributes.submenus`: `[{ id, label, icon?, tooltip? }]`; their entries come from `menus`. */
export function parseSubmenus(
  extensionId: string,
  raw: unknown,
  options: ParseMenusOptions,
  warnings: string[],
): SubmenuContribution[] {
  const submenus: SubmenuContribution[] = [];
  if (raw === undefined) return submenus;
  if (!Array.isArray(raw)) {
    warnings.push('"contributes.submenus" must be an array');
    return submenus;
  }
  raw.forEach((entry: unknown, index) => {
    const where = `contributes.submenus[${index}]`;
    if (!isRecord(entry) || typeof entry.id !== "string" || entry.id === "") {
      warnings.push(`${where}: "id" must be a non-empty string`);
      return;
    }
    // An extension's submenu ids are its own, so one can't fill another's.
    if (!options.builtIn && !entry.id.startsWith(`${extensionId}.`)) {
      warnings.push(`${where}: submenu id "${entry.id}" must start with "${extensionId}."`);
      return;
    }
    if (submenus.some((submenu) => submenu.id === entry.id)) {
      warnings.push(`${where}: duplicate submenu id "${entry.id}"`);
      return;
    }
    const label = plainTitle(entry.label, MAX_MENU_TITLE_LENGTH);
    if (label === undefined) {
      warnings.push(`${where}: "label" must be a non-empty string`);
      return;
    }
    if (!options.builtIn && submenus.length >= MAX_SUBMENUS_PER_EXTENSION) {
      warnings.push(`${where}: more than ${MAX_SUBMENUS_PER_EXTENSION} submenus; ignoring it`);
      return;
    }
    submenus.push({
      id: entry.id,
      label,
      icon: iconOf(entry.icon, where, warnings),
      tooltip: plainText(entry.tooltip, MAX_MENU_TOOLTIP_LENGTH),
      items: [],
    });
  });
  return submenus;
}

export interface ParsedMenus {
  /** Entries per registered menu id, in declaration order. */
  readonly menus: Readonly<Record<string, readonly MenuItemContribution[]>>;
  /** The submenus with their entries. */
  readonly submenus: readonly SubmenuContribution[];
}

/**
 * `contributes.menus` (any host-registered menu id, or one of the extension's own submenus)
 * into checked entries: unknown ids and malformed entries warn and are left out, at most
 * {@link MAX_ENTRIES_PER_EXTENSION_MENU} entries per menu, submenus to
 * {@link MAX_SUBMENU_DEPTH} levels and only where the menu takes them.
 */
export function parseMenus(
  raw: unknown,
  submenus: readonly SubmenuContribution[],
  options: ParseMenusOptions,
  warnings: string[],
): ParsedMenus {
  const menus: Record<string, MenuItemContribution[]> = {};
  const submenuItems = new Map<string, MenuItemContribution[]>();
  if (raw !== undefined && !isRecord(raw)) {
    warnings.push('"contributes.menus" must be an object');
  } else if (raw !== undefined) {
    for (const [menu, entries] of Object.entries(raw)) {
      const descriptor = menuDescriptor(menu);
      const ownSubmenu = submenus.some((submenu) => submenu.id === menu);
      if (!descriptor && !ownSubmenu) {
        warnings.push(`contributes.menus: menu "${menu}" is not supported yet; ignoring it`);
        continue;
      }
      if (!Array.isArray(entries)) {
        warnings.push(`contributes.menus["${menu}"] must be an array`);
        continue;
      }
      const max = options.builtIn ? MAX_ENTRIES_PER_MENU : MAX_ENTRIES_PER_EXTENSION_MENU;
      if (entries.length > max) {
        warnings.push(`contributes.menus["${menu}"]: more than ${max} entries; ignoring the rest`);
      }
      const items: MenuItemContribution[] = [];
      entries.slice(0, max).forEach((entry: unknown, index) => {
        const where = `contributes.menus["${menu}"][${index}]`;
        const item = menuItemOf(
          entry,
          where,
          warnings,
          options.builtIn && descriptor?.builtInItems === true
            ? (descriptor.builtInItemKinds ?? TITLE_BAR_ITEM_KINDS)
            : [],
          options.builtIn && descriptor?.builtInSubmenus ? descriptor.builtInSubmenus : [],
          options.builtIn,
        );
        if (!item) return;
        // The host draws these entries itself (the Open In menu, the filter's fields toggle).
        if (
          !options.builtIn &&
          (item.submenu === OPEN_IN_SUBMENU || item.command === TOGGLE_FILTER_FIELDS_COMMAND)
        ) {
          warnings.push(
            `${where}: ${item.submenu ?? item.command} is for built-in extensions; ignoring it`,
          );
          return;
        }
        if (item.submenu !== undefined) {
          const allowed = ownSubmenu || descriptor?.submenus === true;
          if (!allowed) {
            warnings.push(`${where}: nested submenus are not supported`);
            return;
          }
          if (
            item.submenu !== OPEN_IN_SUBMENU &&
            !submenus.some((submenu) => submenu.id === item.submenu)
          ) {
            warnings.push(`${where}: unknown submenu ${JSON.stringify(item.submenu)}`);
            return;
          }
        }
        items.push(item);
      });
      if (ownSubmenu) submenuItems.set(menu, items);
      else menus[menu] = items;
    }
  }
  // A menu is level 1, a submenu it opens level 2, and so on to MAX_SUBMENU_DEPTH: an entry
  // that would open a level past it, or open a submenu that encloses it, is left out.
  const heights = new Map<string, number>();
  const prune = (id: string, path: readonly string[]): number => {
    const known = heights.get(id);
    if (known !== undefined) return known;
    const kept = (submenuItems.get(id) ?? []).filter((item) => {
      if (item.submenu === undefined || !submenuItems.has(item.submenu)) return true;
      if (path.includes(item.submenu) || item.submenu === id) {
        warnings.push(
          `contributes.menus["${id}"]: submenu "${item.submenu}" opens itself; ignoring it`,
        );
        return false;
      }
      // A submenu opened from here is at least a level below this one, itself under a menu.
      if (prune(item.submenu, [...path, id]) + 2 > MAX_SUBMENU_DEPTH) {
        warnings.push(
          `contributes.menus["${id}"]: submenu "${item.submenu}" nests more than ${MAX_SUBMENU_DEPTH} levels; ignoring it`,
        );
        return false;
      }
      return true;
    });
    submenuItems.set(id, kept);
    const height =
      1 +
      Math.max(
        0,
        ...kept
          .filter((item) => item.submenu !== undefined && submenuItems.has(item.submenu))
          .map((item) => heights.get(item.submenu!) ?? 1),
      );
    heights.set(id, height);
    return height;
  };
  for (const id of submenuItems.keys()) prune(id, []);
  return {
    menus: Object.freeze(
      Object.fromEntries(Object.entries(menus).map(([id, items]) => [id, Object.freeze(items)])),
    ),
    submenus: Object.freeze(
      submenus.map((submenu) =>
        Object.freeze({ ...submenu, items: Object.freeze(submenuItems.get(submenu.id) ?? []) }),
      ),
    ),
  };
}

registerMenu({
  id: MenuIds.accountsContext,
  kind: "list",
  contextKeys: ["omnigent.signedIn", "omnigent.accounts.native"],
  submenus: false,
  builtInSubmenus: [SERVERS_SUBMENU],
  hostLabels: ["Settings", "Sign out", "Connect to new server…"],
  description:
    "The account menu (the side bar footer and the title bar): Settings, the servers, connecting to a new one, and signing out. Context keys `omnigent.signedIn` and `omnigent.accounts.native`.",
});
registerMenu({
  id: MenuIds.automationContext,
  kind: "list",
  contextKeys: [
    "omnigent.automation.triggerMode",
    "omnigent.automation.readOnly",
    "omnigent.automation.shareShown",
    "omnigent.automation.shareBlocked",
    "omnigent.automation.cloneShown",
    "omnigent.automation.deleteShown",
    "omnigent.automation.paused",
  ],
  submenus: false,
  hostLabels: ["Run now", "Edit", "Share", "Clone", "Pause", "Resume", "Delete"],
  description:
    "An automation row's menu. Context keys `omnigent.automation.*` (the row's state). Args `{ automationId }`.",
});
registerMenu({
  id: MenuIds.workflowContext,
  kind: "list",
  contextKeys: [
    "omnigent.workflow.draft",
    "omnigent.workflow.cloning",
    "omnigent.workflow.canCreateAutomation",
    "omnigent.workflow.canDelete",
  ],
  submenus: false,
  hostLabels: ["Run", "Create automation", "Clone", "Delete"],
  description:
    "A saved workflow row's menu. Context keys `omnigent.workflow.*` (the row's state). Args `{ workflowId }`.",
});
registerMenu({
  id: MenuIds.gridContext,
  kind: "list",
  contextKeys: [],
  submenus: false,
  hostLabels: ["Rename", "Delete grid"],
  description: "A saved grid's row menu. Args `{ gridId }`.",
});
registerMenu({
  id: MenuIds.inboxItemContext,
  kind: "list",
  contextKeys: [],
  submenus: false,
  hostLabels: ["Already done", "Useful, no action needed", "Not relevant", "Incorrect", "Not now"],
  description: "An inbox suggestion's dismiss menu. Args `{ itemId }`.",
});
