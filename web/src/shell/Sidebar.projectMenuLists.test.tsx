// Each project row's menu (the row's right-click and "...") in representative states: the items,
// their order, separators, disabled rows and test ids, as the menus draw them. The lists are the
// menus' contract (menus plan MN5): the `project/context` entries of `omnigent.projects` must
// reproduce them, and the characterization below is the baseline they are checked against.
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { conversation as conv, conversationPage } from "@/test/sidebarMockHelpers";
import { renderSidebar } from "@/test/sidebarTestHelpers";

vi.mock("@/hooks/useScopeCache", () => import("@/test/mockScopeCache"));
vi.mock("@/components/PermissionsModal", () => ({ PermissionsModal: () => null }));
vi.mock("./ProjectSettingsDialog", () => ({
  ProjectSettingsDialog: ({ open }: { open: boolean }) =>
    open ? <div role="dialog">Project settings</div> : null,
}));

const state = vi.hoisted(() => ({
  projects: [] as { id: string; name: string }[],
  order: undefined as undefined | { sort_mode: string; ordered_project_ids: null },
}));

vi.mock("@/hooks/useProjectOrder", () => ({
  useProjectOrder: () => ({ data: state.order }),
  useSaveProjectOrder: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@/hooks/useHosts", () => ({
  useHosts: () => ({ data: [] }),
}));

vi.mock("@/hooks/useConversations", async () => {
  const { conversationHooksMock } = await import("@/test/sidebarMockHelpers");
  return {
    ...conversationHooksMock(),
    useProjects: () => ({ data: state.projects }),
    useProjectSessions: () => ({
      data: undefined,
      isLoading: false,
      isError: false,
      error: null,
      fetchNextPage: vi.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
    }),
    useDeleteProject: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }),
    useRenameProject: () => ({
      mutateAsync: vi.fn(() => Promise.resolve("")),
      isPending: false,
      isError: false,
      error: null,
    }),
    useProjectConfig: () => ({ data: {}, isLoading: false, isError: false }),
    useUpdateProjectConfig: () => ({
      mutate: vi.fn(),
      mutateAsync: vi.fn(() => Promise.resolve()),
      isPending: false,
      isError: false,
      error: null,
    }),
  };
});

import { useConversations } from "@/hooks/useConversations";

const useConversationsMock = vi.mocked(useConversations);

const PROJECTS = [
  { id: "p_alpha", name: "Alpha" },
  { id: "p_beta", name: "Beta" },
  { id: "p_gamma", name: "Gamma" },
];

/** A session filed into a project. */
function filed(projectId: string, title: string) {
  return { ...conv(`conv_${title.toLowerCase()}`), title, project_id: projectId };
}

/** The menu's rows in DOM order: `|` for a separator, `!` after a disabled row, `>` for a submenu. */
function listOf(root: HTMLElement): string[] {
  const rows: string[] = [];
  for (const element of root.querySelectorAll<HTMLElement>(
    '[role="menuitem"],[role="menuitemcheckbox"],[role="separator"]',
  )) {
    if (element.getAttribute("role") === "separator") {
      rows.push("|");
      continue;
    }
    const testId = element.getAttribute("data-testid");
    const label = element.getAttribute("data-menu-item") ?? testId ?? element.textContent?.trim();
    const disabled =
      element.hasAttribute("data-disabled") || element.getAttribute("aria-disabled") === "true";
    const sub = element.hasAttribute("aria-haspopup") ? ">" : "";
    // The dropdown's "New session" is hidden on desktop by a responsive class.
    const hidden = element.className.includes("md:hidden") ? "{md:hidden}" : "";
    rows.push(`${sub}${label}${hidden}${disabled ? "!" : ""}`);
  }
  return rows;
}

const DUMP_FILE = process.env.PROJECT_MENU_DUMP;
const dumped: Record<string, string[]> = {};

function record(name: string, rows: string[]): void {
  dumped[name] = rows;
  if (DUMP_FILE) writeFileSync(DUMP_FILE, JSON.stringify(dumped, null, 2));
}

function folderHeader(name: string): HTMLElement {
  const header = Array.from(document.querySelectorAll("h2 button")).find(
    (button) => button.textContent === name,
  );
  if (header === undefined) throw new Error(`No folder header for ${name}`);
  return header as HTMLElement;
}

/** The row's list as the right-click draws it. */
function contextRows(name: string): string[] {
  fireEvent.contextMenu(folderHeader(name));
  const rows = listOf(screen.getByRole("menu"));
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  cleanup();
  return rows;
}

/** The row's list as the "..." draws it. */
function kebabRows(name: string): string[] {
  fireEvent.pointerDown(screen.getByRole("button", { name: `Project actions for ${name}` }), {
    button: 0,
  });
  const rows = listOf(screen.getByRole("menu"));
  cleanup();
  return rows;
}

function moveRows(name: string): string[] {
  fireEvent.contextMenu(folderHeader(name));
  fireEvent.keyDown(screen.getByTestId("move-project"), { key: "ArrowRight" });
  const submenu = document.querySelectorAll<HTMLElement>('[role="menu"]');
  const rows = listOf(submenu[submenu.length - 1]!);
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  cleanup();
  return rows;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  state.projects = PROJECTS;
  state.order = { sort_mode: "manual", ordered_project_ids: null };
  useConversationsMock.mockImplementation(() =>
    conversationPage([
      filed("p_alpha", "Alpha"),
      filed("p_beta", "Beta"),
      filed("p_gamma", "Gamma"),
    ]),
  );
});

afterEach(cleanup);

// The expected lists are the menus as they are drawn today; the migration must keep them equal.
const EXPECTED: Record<string, string[]> = {
  middle: [
    "project-new-session-menu",
    "rename-project",
    "project-settings",
    "copy-project-link",
    ">move-project",
    "|",
    "delete-project",
  ],
  first: [
    "project-new-session-menu",
    "rename-project",
    "project-settings",
    "copy-project-link",
    ">move-project",
    "|",
    "delete-project",
  ],
  last: [
    "project-new-session-menu",
    "rename-project",
    "project-settings",
    "copy-project-link",
    ">move-project",
    "|",
    "delete-project",
  ],
  orderUnloaded: [
    "project-new-session-menu",
    "rename-project",
    "project-settings",
    "copy-project-link",
    ">move-project",
    "|",
    "delete-project",
  ],
  moveSubmenuMiddle: ["Move up", "Move down", "Move to top", "Move to bottom"],
  moveSubmenuFirst: ["Move up!", "Move down", "Move to top!", "Move to bottom"],
  moveSubmenuLast: ["Move up", "Move down!", "Move to top", "Move to bottom!"],
  moveSubmenuUnloaded: ["Move up!", "Move down!", "Move to top!", "Move to bottom!"],
};

describe("project row menus, as drawn today", () => {
  it('the middle project\'s right-click and "..." lists', () => {
    renderSidebar();
    const rows = contextRows("Beta");
    expect(rows).toEqual(EXPECTED.middle);
    record("middle.context", rows);
    cleanup();
    renderSidebar();
    // The "..." hides New session on desktop (a responsive class), the right-click doesn't.
    expect(kebabRows("Beta")).toEqual(["project-new-session-menu{md:hidden}", ...rows.slice(1)]);
  });

  it("the first project's Move up and Move to top are disabled", () => {
    renderSidebar();
    const rows = contextRows("Alpha");
    expect(rows).toEqual(EXPECTED.first);
    record("first.context", rows);
  });

  it("the last project's Move down and Move to bottom are disabled", () => {
    renderSidebar();
    const rows = contextRows("Gamma");
    expect(rows).toEqual(EXPECTED.last);
    record("last.context", rows);
  });

  it("a folder whose order hasn't loaded disables Move", () => {
    state.order = undefined;
    renderSidebar();
    const rows = contextRows("Beta");
    expect(rows).toEqual(EXPECTED.orderUnloaded);
    record("orderUnloaded.context", rows);
  });

  it("the Move submenu's items per position", () => {
    renderSidebar();
    const middle = moveRows("Beta");
    expect(middle).toEqual(EXPECTED.moveSubmenuMiddle);
    record("middle.move", middle);
    cleanup();

    renderSidebar();
    const first = moveRows("Alpha");
    expect(first).toEqual(EXPECTED.moveSubmenuFirst);
    record("first.move", first);
    cleanup();

    renderSidebar();
    const last = moveRows("Gamma");
    expect(last).toEqual(EXPECTED.moveSubmenuLast);
    record("last.move", last);
    cleanup();

    state.order = undefined;
    renderSidebar();
    const unloaded = moveRows("Beta");
    expect(unloaded).toEqual(EXPECTED.moveSubmenuUnloaded);
    record("orderUnloaded.move", unloaded);
  });

  it("the kebab's menu holds the same items as the right-click", () => {
    renderSidebar();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Project actions for Beta" }), {
      button: 0,
    });
    const menu = within(screen.getByRole("menu"));
    expect(menu.getAllByRole("menuitem").map((item) => item.getAttribute("data-testid"))).toEqual([
      "project-new-session-menu",
      "rename-project",
      "project-settings",
      "copy-project-link",
      "move-project",
      "delete-project",
    ]);
  });
});
