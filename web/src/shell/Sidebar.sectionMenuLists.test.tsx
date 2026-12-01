// The Projects section header's "..." menu (menus plan MN5) in representative states: its items,
// order, disabled rows and the sort radio group, as the header draws them today. The
// `conversations/section/title` entries of `omnigent.projects` must reproduce these lists; the
// expectations below are the baseline they are checked against.
import { cleanup, fireEvent, screen } from "@testing-library/react";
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
    '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[role="separator"]',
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
    const checked = element.getAttribute("aria-checked") === "true" ? "*" : "";
    rows.push(`${sub}${checked}${label}${disabled ? "!" : ""}`);
  }
  return rows;
}

/** The "..." of the Projects header, as its list draws today. */
function projectListRows(): string[] {
  fireEvent.pointerDown(screen.getByTestId("project-list-actions"), { button: 0 });
  const rows = listOf(screen.getByRole("menu"));
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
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

/** The "Sort projects by" submenu's radio items. */
function sortRows(): string[] {
  fireEvent.pointerDown(screen.getByTestId("project-list-actions"), { button: 0 });
  fireEvent.keyDown(screen.getByText("Sort projects by"), { key: "ArrowRight" });
  const menus = document.querySelectorAll<HTMLElement>('[role="menu"]');
  const rows = listOf(menus[menus.length - 1]!);
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  return rows;
}

function hasProjectButton(): boolean {
  return document.querySelector('[data-testid="project-list-actions"]') !== null;
}

function toggleProjectsSection(): void {
  const header = Array.from(document.querySelectorAll("h2 button")).find(
    (button) => button.textContent === "Projects",
  );
  fireEvent.click(header as HTMLElement);
}

// The expected lists are the header as it is drawn today; the migration must keep them equal.
describe("Projects section header menu, as drawn today", () => {
  it("nothing expanded: Expand all and Select sessions", () => {
    renderSidebar();
    expect(projectListRows()).toEqual([
      ">Sort projects by",
      "expand-all-projects",
      "projects-select-sessions",
    ]);
    expect(sortRows()).toEqual(["Alphabetically", "*Manual order"]);
  });

  it("everything expanded: Collapse all instead of Expand all", () => {
    renderSidebar();
    fireEvent.pointerDown(screen.getByTestId("project-list-actions"), { button: 0 });
    fireEvent.click(screen.getByTestId("expand-all-projects"));
    expect(projectListRows()).toEqual([
      ">Sort projects by",
      "collapse-all-projects",
      "projects-select-sessions",
    ]);
  });

  it("the Sort submenu shows the alphabetical order when it is the saved one", () => {
    state.order = { sort_mode: "alphabetical", ordered_project_ids: null };
    renderSidebar();
    expect(sortRows()).toEqual(["*Alphabetically", "Manual order"]);
  });

  it("an order that hasn't loaded disables the Sort submenu", () => {
    state.order = undefined;
    useConversationsMock.mockImplementation(() => conversationPage([]));
    renderSidebar();
    expect(projectListRows()).toEqual([">Sort projects by!", "expand-all-projects"]);
  });

  it("a collapsed section drops the expand controls but keeps Sort and Select sessions", () => {
    renderSidebar();
    toggleProjectsSection();
    expect(projectListRows()).toEqual([">Sort projects by", "projects-select-sessions"]);
  });

  it("no projects and no filed sessions: no menu button", () => {
    state.projects = [];
    useConversationsMock.mockImplementation(() => conversationPage([]));
    renderSidebar();
    expect(hasProjectButton()).toBe(false);
  });

  it("the Sessions header keeps its New session link and Select sessions button", () => {
    useConversationsMock.mockImplementation(() => conversationPage([conv("conv_loose_one")]));
    renderSidebar();
    const newSession = document.querySelector('[data-testid="sessions-new-session"]');
    expect(newSession?.getAttribute("href")).toBe("/");
    expect(newSession?.getAttribute("aria-label")).toBe("New session");
    expect(document.querySelectorAll('[data-testid="toggle-selection-mode"]')).toHaveLength(1);
  });
});
