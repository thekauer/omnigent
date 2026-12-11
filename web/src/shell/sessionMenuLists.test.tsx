// Each session menu's list (the sidebar row's right-click and "...", the kanban card, the chat
// header's session menu) in representative states: the items, their order, separators, disabled
// rows and test ids, as the menus draw them. The lists are the menus' contract (menus plan MN5):
// the registry decides which built-in items a place shows and in what order.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { writeFileSync } from "node:fs";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Conversation, useMoveToProject } from "@/hooks/useConversations";
import { CapabilitiesProvider } from "@/lib/CapabilitiesContext";
import { FALLBACK_SERVER_INFO, type ServerInfo } from "@/lib/capabilities";
import { PINNED_LABEL_KEY } from "@/lib/sessionListCache";
import { clearSessionMuteState, MUTED_LABEL_KEY } from "@/lib/sessionMute";
import { PinCapacityContext } from "@/lib/sidebarConfig";
import { ConversationMenuItems } from "./Sidebar";
import { HeaderConversationMenu } from "./HeaderConversationMenu";

// The grid the "Open in grid" submenu splits into; unset (stock) offers no grid rows.
const gridState = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock("@/grid/GridSessionsContext", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, useGridSessions: () => gridState.value };
});

const BASE: Conversation = {
  id: "conv-list",
  object: "conversation",
  title: "Listed session",
  created_at: 1_700_000_000,
  updated_at: 1_700_000_100,
  labels: {},
  permission_level: 3,
  git_branch: "feature/listed",
};

/** The menu's rows in DOM order: `|` for a separator, `!` after a disabled row, `>` for a submenu. */
function listOf(root: HTMLElement): string[] {
  const rows: string[] = [];
  for (const element of root.querySelectorAll<HTMLElement>(
    '[role="menuitem"],[role="menuitemcheckbox"],[role="separator"],[data-testid$="-items-slot"]',
  )) {
    if (element.hasAttribute("data-testid") && element.getAttribute("role") === null) {
      rows.push(`[${element.getAttribute("data-testid")}]`);
      continue;
    }
    if (element.getAttribute("role") === "separator") {
      rows.push("|");
      continue;
    }
    const testId = element.getAttribute("data-testid");
    const label = element.getAttribute("data-menu-item") ?? testId ?? element.textContent?.trim();
    const disabled =
      element.hasAttribute("data-disabled") || element.getAttribute("aria-disabled") === "true";
    const sub = element.hasAttribute("aria-haspopup") ? ">" : "";
    rows.push(`${sub}${label}${disabled ? "!" : ""}`);
  }
  return rows;
}

const dumped: Record<string, string[]> = {};

const DUMP_FILE = process.env.SESSION_MENU_DUMP;

function record(name: string, rows: string[]): void {
  dumped[name] = rows;
  if (DUMP_FILE) writeFileSync(DUMP_FILE, JSON.stringify(dumped, null, 2));
}

interface SidebarCase {
  name: string;
  conversation?: Partial<Conversation>;
  kanbanCard?: boolean;
  isOwner?: boolean;
  isArchived?: boolean;
  isSingleUser?: boolean;
  sharingOff?: boolean;
  canStop?: boolean;
  canMarkUnread?: boolean;
  isPinned?: boolean;
  atPinCap?: boolean;
  currentProject?: string | null;
  canCreateAutomation?: boolean;
  reorder?: { previousId?: string; nextId?: string };
  info?: Partial<ServerInfo>;
  pinned?: boolean;
}

function renderSidebar(testCase: SidebarCase): HTMLElement {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  onTestFinished(() => queryClient.clear());
  const row: Conversation = { ...BASE, ...testCase.conversation };
  queryClient.setQueryData(["conversation-backfill", row.id], row);
  const noop = vi.fn();
  const wrap = (node: ReactNode) => (
    <QueryClientProvider client={queryClient}>
      <CapabilitiesProvider info={{ ...FALLBACK_SERVER_INFO, ...testCase.info }}>
        <MemoryRouter>
          <TooltipProvider>
            <PinCapacityContext.Provider value={testCase.atPinCap === true}>
              {node}
            </PinCapacityContext.Provider>
          </TooltipProvider>
        </MemoryRouter>
      </CapabilitiesProvider>
    </QueryClientProvider>
  );
  render(
    wrap(
      <DropdownMenu open>
        <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <ConversationMenuItems
            kanbanCard={testCase.kanbanCard ?? false}
            conversation={row}
            isPinned={testCase.isPinned ?? testCase.pinned ?? false}
            isArchived={testCase.isArchived ?? false}
            isOwner={testCase.isOwner ?? true}
            sharingOff={testCase.sharingOff ?? false}
            isSingleUser={testCase.isSingleUser ?? false}
            canStop={testCase.canStop ?? false}
            canMarkUnread={testCase.canMarkUnread ?? true}
            currentProject={testCase.currentProject ?? null}
            onTogglePinned={noop}
            onMarkUnread={noop}
            onMarkRead={noop}
            moveToProject={{} as ReturnType<typeof useMoveToProject>}
            setShareOpen={noop}
            setForkOpen={noop}
            canCreateAutomation={testCase.canCreateAutomation ?? true}
            setAutomationOpen={noop}
            setIsEditing={noop}
            setStopOpen={noop}
            setDeleteOpen={noop}
            setLeaveOpen={noop}
            setMenuOpen={noop}
            runArchive={noop}
            reorder={testCase.reorder}
          />
        </DropdownMenuContent>
      </DropdownMenu>,
    ),
  );
  return document.body;
}

const SIDEBAR_CASES: SidebarCase[] = [
  { name: "sidebar owner", info: {} },
  {
    name: "sidebar owner with nesting, mute, reorder, project, pinned, running",
    info: { sibling_sessions: true, session_mute: true },
    canStop: true,
    pinned: true,
    currentProject: "Payments",
    reorder: { previousId: "conv-a", nextId: "conv-b" },
  },
  { name: "sidebar owner, first in the list", reorder: { nextId: "conv-b" } },
  { name: "sidebar non-owner", isOwner: false, canStop: true, canCreateAutomation: false },
  { name: "sidebar archived owner", isArchived: true, canCreateAutomation: false },
  { name: "sidebar single user", isSingleUser: true, info: {} },
  { name: "sidebar sharing off", sharingOff: true },
  {
    name: "sidebar read, muted",
    canMarkUnread: false,
    conversation: { labels: { [MUTED_LABEL_KEY]: "1" } },
  },
  { name: "sidebar pin at capacity", atPinCap: true },
  {
    name: "sidebar non-owner archived with nesting",
    isOwner: false,
    isArchived: true,
    info: { sibling_sessions: true, session_mute: true },
  },
  { name: "kanban owner", kanbanCard: true, info: { session_mute: true } },
  { name: "kanban non-owner, read", kanbanCard: true, isOwner: false, canMarkUnread: false },
  {
    name: "kanban owner, running, in project",
    kanbanCard: true,
    canStop: true,
    currentProject: "Payments",
    isPinned: true,
    canMarkUnread: false,
  },
  {
    name: "sidebar nested child",
    conversation: { parent_session_id: "conv-parent" },
    info: { sibling_sessions: true },
    canStop: true,
  },
  {
    name: "sidebar pinned label",
    conversation: { labels: { [PINNED_LABEL_KEY]: "1" } },
    pinned: true,
  },
];

describe("session menu lists (sidebar row, kanban card)", () => {
  afterEach(() => {
    cleanup();
    clearSessionMuteState();
  });

  it.each(SIDEBAR_CASES)("$name", (testCase) => {
    const root = renderSidebar(testCase);
    const rows = listOf(root);
    record(testCase.name, rows);
    if (!DUMP_FILE) expect(rows).toEqual(EXPECTED[testCase.name]);
  });
});

interface HeaderCase {
  name: string;
  conversation?: Partial<Conversation>;
  canShare?: boolean;
  canFork?: boolean;
  forkDisabledReason?: string;
  shareDisabled?: boolean;
  shareDisabledReason?: string;
  currentProject?: string | null;
  hasAgentInfo?: boolean;
  viewItems?: ReactNode;
  workspaceItems?: ReactNode;
  mobile?: boolean;
  info?: Partial<ServerInfo>;
}

function renderHeader(testCase: HeaderCase): HTMLElement {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  onTestFinished(() => queryClient.clear());
  const conversation: Conversation = { ...BASE, ...testCase.conversation };
  render(
    <QueryClientProvider client={queryClient}>
      <CapabilitiesProvider
        info={{ ...FALLBACK_SERVER_INFO, archive_worktree_cleanup: true, ...testCase.info }}
      >
        <MemoryRouter>
          <TooltipProvider>
            <HeaderConversationMenu
              conversation={conversation}
              currentProject={testCase.currentProject ?? null}
              canShare={testCase.canShare ?? true}
              canFork={testCase.canFork ?? true}
              forkDisabledReason={testCase.forkDisabledReason}
              shareDisabled={testCase.shareDisabled}
              shareDisabledReason={testCase.shareDisabledReason}
              onShare={() => {}}
              onFork={() => {}}
              hasAgentInfo={testCase.hasAgentInfo}
              onAgentInfo={testCase.hasAgentInfo ? () => {} : undefined}
              viewItems={testCase.viewItems}
              workspaceItems={testCase.workspaceItems}
            />
          </TooltipProvider>
        </MemoryRouter>
      </CapabilitiesProvider>
    </QueryClientProvider>,
  );
  fireEvent.pointerDown(screen.getByRole("button", { name: "Conversation actions" }), {
    button: 0,
  });
  return document.body;
}

const HEADER_CASES: HeaderCase[] = [
  { name: "header owner" },
  {
    name: "header nesting, agent info, pinned, muted",
    info: { sibling_sessions: true },
    hasAgentInfo: true,
    conversation: { labels: { [PINNED_LABEL_KEY]: "1", [MUTED_LABEL_KEY]: "1" } },
    currentProject: "Payments",
    canFork: false,
    canShare: false,
  },
  {
    name: "header share and fork disabled",
    shareDisabled: true,
    shareDisabledReason: "Sharing is off",
    forkDisabledReason: "Loading",
  },
  {
    name: "header archived with view and workspace items",
    conversation: { archived: true },
    viewItems: <div data-testid="view-items-slot" />,
    workspaceItems: <div data-testid="workspace-items-slot" />,
  },
  { name: "header nested child", conversation: { parent_session_id: "conv-parent" } },
];

describe("session menu lists (chat header)", () => {
  afterEach(() => {
    cleanup();
  });

  it.each(HEADER_CASES)("$name", (testCase) => {
    const root = renderHeader(testCase);
    const rows = listOf(root);
    record(testCase.name, rows);
    if (!DUMP_FILE) expect(rows).toEqual(EXPECTED[testCase.name]);
  });
});

const EXPECTED: Record<string, string[]> = {
  "sidebar owner": [
    "open-session-window",
    "pin-conversation",
    "share-conversation",
    "copy-conversation-link",
    "fork-conversation!",
    "rename-conversation",
    "mark-unread-conversation",
    "create-automation-from-session",
    ">move-to-project",
    "|",
    "archive-conversation",
    "delete-conversation",
  ],
  "sidebar owner with nesting, mute, reorder, project, pinned, running": [
    "add-sibling-session",
    "|",
    "open-session-window",
    "pin-conversation",
    "share-conversation",
    "copy-conversation-link",
    "fork-conversation!",
    "rename-conversation",
    "mute-conversation",
    "mark-unread-conversation",
    "create-automation-from-session",
    "move-session-up",
    "move-session-down",
    ">move-to-project",
    "|",
    "stop-conversation",
    "archive-conversation",
    "delete-conversation",
  ],
  "sidebar owner, first in the list": [
    "open-session-window",
    "pin-conversation",
    "share-conversation",
    "copy-conversation-link",
    "fork-conversation!",
    "rename-conversation",
    "mark-unread-conversation",
    "create-automation-from-session",
    "move-session-up!",
    "move-session-down",
    ">move-to-project",
    "|",
    "archive-conversation",
    "delete-conversation",
  ],
  "sidebar non-owner": [
    "open-session-window",
    "pin-conversation",
    "share-conversation!",
    "copy-conversation-link",
    "fork-conversation!",
    "rename-conversation!",
    "mark-unread-conversation",
    "|",
    "stop-conversation!",
    "archive-conversation!",
    "leave-conversation",
  ],
  "sidebar archived owner": [
    "open-session-window",
    "share-conversation",
    "copy-conversation-link",
    "fork-conversation!",
    "rename-conversation",
    "mark-unread-conversation",
    ">move-to-project",
    "|",
    "archive-conversation",
    "delete-conversation",
  ],
  "sidebar single user": [
    "open-session-window",
    "pin-conversation",
    "copy-conversation-link",
    "fork-conversation!",
    "rename-conversation",
    "mark-unread-conversation",
    "create-automation-from-session",
    ">move-to-project",
    "|",
    "archive-conversation",
    "delete-conversation",
  ],
  "sidebar sharing off": [
    "open-session-window",
    "pin-conversation",
    "share-conversation!",
    "copy-conversation-link",
    "fork-conversation!",
    "rename-conversation",
    "mark-unread-conversation",
    "create-automation-from-session",
    ">move-to-project",
    "|",
    "archive-conversation",
    "delete-conversation",
  ],
  "sidebar read, muted": [
    "open-session-window",
    "pin-conversation",
    "share-conversation",
    "copy-conversation-link",
    "fork-conversation!",
    "rename-conversation",
    "mark-read-conversation",
    "create-automation-from-session",
    ">move-to-project",
    "|",
    "archive-conversation",
    "delete-conversation",
  ],
  "sidebar pin at capacity": [
    "open-session-window",
    "pin-conversation!",
    "share-conversation",
    "copy-conversation-link",
    "fork-conversation!",
    "rename-conversation",
    "mark-unread-conversation",
    "create-automation-from-session",
    ">move-to-project",
    "|",
    "archive-conversation",
    "delete-conversation",
  ],
  "sidebar non-owner archived with nesting": [
    "open-session-window",
    "share-conversation!",
    "copy-conversation-link",
    "fork-conversation!",
    "rename-conversation!",
    "mute-conversation",
    "mark-unread-conversation",
    "create-automation-from-session",
    "|",
    "archive-conversation!",
    "leave-conversation",
  ],
  "kanban owner": [
    "fork-conversation!",
    "rename-conversation",
    "mute-conversation",
    "mark-unread-conversation",
    ">move-to-project",
    "|",
    "archive-conversation",
    "delete-conversation",
  ],
  "kanban non-owner, read": [
    "fork-conversation!",
    "rename-conversation!",
    "mark-read-conversation",
    "|",
    "archive-conversation!",
    "leave-conversation",
  ],
  "kanban owner, running, in project": [
    "fork-conversation!",
    "rename-conversation",
    "mark-read-conversation",
    ">move-to-project",
    "|",
    "stop-conversation",
    "archive-conversation",
    "delete-conversation",
  ],
  "sidebar nested child": [
    "add-sibling-session",
    "|",
    "open-session-window",
    "pin-conversation",
    "share-conversation",
    "copy-conversation-link",
    "fork-conversation!",
    "rename-conversation",
    "mark-unread-conversation",
    "create-automation-from-session",
    ">move-to-project",
    "|",
    "stop-conversation",
    "archive-conversation",
    "delete-conversation",
  ],
  "sidebar pinned label": [
    "open-session-window",
    "pin-conversation",
    "share-conversation",
    "copy-conversation-link",
    "fork-conversation!",
    "rename-conversation",
    "mark-unread-conversation",
    "create-automation-from-session",
    ">move-to-project",
    "|",
    "archive-conversation",
    "delete-conversation",
  ],
  "header owner": [
    "header-open-session-window",
    "header-pin-conversation",
    "header-share-conversation",
    "header-fork-conversation",
    "header-export-conversation",
    "header-rename-conversation",
    "header-mark-unread-conversation",
    ">header-move-to-project",
    "|",
    "header-archive-conversation",
    "header-delete-conversation",
  ],
  "header nesting, agent info, pinned, muted": [
    "add-sibling-session",
    "|",
    "header-open-session-window",
    "header-pin-conversation",
    "header-export-conversation",
    "header-agent-info",
    "header-rename-conversation",
    ">header-move-to-project",
    "|",
    "header-archive-conversation",
    "header-delete-conversation",
  ],
  "header share and fork disabled": [
    "header-open-session-window",
    "header-pin-conversation",
    "header-share-conversation!",
    "header-fork-conversation!",
    "header-export-conversation",
    "header-rename-conversation",
    "header-mark-unread-conversation",
    ">header-move-to-project",
    "|",
    "header-archive-conversation",
    "header-delete-conversation",
  ],
  "header archived with view and workspace items": [
    "[view-items-slot]",
    "header-open-session-window",
    "header-pin-conversation",
    "header-share-conversation",
    "header-fork-conversation",
    "header-export-conversation",
    "header-rename-conversation",
    "header-mark-unread-conversation",
    ">header-move-to-project",
    "|",
    "[workspace-items-slot]",
    "|",
    "header-archive-conversation",
    "header-delete-conversation",
  ],
  "header nested child": [
    "header-open-session-window",
    "header-pin-conversation",
    "header-share-conversation",
    "header-fork-conversation",
    "header-export-conversation",
    "header-rename-conversation",
    "header-mark-unread-conversation",
    ">header-move-to-project",
    "|",
    "header-archive-conversation",
    "header-delete-conversation",
  ],
};

describe("session menu: open in grid", () => {
  afterEach(() => {
    cleanup();
    gridState.value = undefined;
  });

  it("offers a split per edge of the grid's pane and splits this session in", () => {
    const split = vi.fn();
    gridState.value = {
      enabled: true,
      conversationId: "conv-grid",
      activeGrid: null,
      selectedSessionId: null,
      split,
    };
    renderSidebar({ name: "grid" });
    fireEvent.keyDown(screen.getByText("Open in grid"), { key: "Enter" });
    const items = screen.getAllByRole("menuitem", { name: /split / });
    expect(items.map((item) => item.textContent)).toEqual([
      "Session · split left",
      "Session · split right",
      "Session · split top",
      "Session · split bottom",
    ]);
    fireEvent.click(items[1]);
    expect(split).toHaveBeenCalledWith("conv-grid", "conv-list", "right");
  });

  it("offers no grid submenu while grids are off", () => {
    renderSidebar({ name: "no grid" });
    expect(screen.queryByText("Open in grid")).toBeNull();
  });
});
