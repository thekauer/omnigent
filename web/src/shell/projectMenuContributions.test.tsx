// Third-party `project/context` entries and `workbench.menus.customizations` on the project row's
// menu (menus plan MN5): an extension's entry is drawn after the built-in items, runs with the
// project's `{ projectId }`, and the settings hide a built-in entry through the same registry.
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { conversation as conv, conversationPage } from "@/test/sidebarMockHelpers";
import { renderSidebar } from "@/test/sidebarTestHelpers";
import { type MenuCustomization, NO_MENU_CUSTOMIZATIONS } from "@/menus/menuCustomizations";
import { MenuIds } from "@/menus/menuItems";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { startExtensionHost } from "@/vscodeExtensions/extensionHost";

vi.mock("@/hooks/useScopeCache", () => import("@/test/mockScopeCache"));
vi.mock("@/components/PermissionsModal", () => ({ PermissionsModal: () => null }));

const state = vi.hoisted(() => ({
  projects: [] as { id: string; name: string }[],
}));

vi.mock("@/hooks/useProjectOrder", () => ({
  useProjectOrder: () => ({ data: { sort_mode: "manual", ordered_project_ids: null } }),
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

const runtime = startExtensionHost();
const tagged = vi.fn();

function folderHeader(name: string): HTMLElement {
  const header = Array.from(document.querySelectorAll("h2 button")).find(
    (button) => button.textContent === name,
  );
  if (header === undefined) throw new Error(`No folder header for ${name}`);
  return header as HTMLElement;
}

function labelsOf(root: ParentNode): string[] {
  return [...root.querySelectorAll<HTMLElement>('[role="menuitem"]')].map(
    (item) => item.getAttribute("data-menu-item") ?? item.getAttribute("data-testid") ?? "",
  );
}

let removeContributions: (() => void) | undefined;
let disposeCommands: { dispose: () => void }[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  state.projects = [{ id: "p_beta", name: "Beta" }];
  vi.mocked(useConversations).mockImplementation(() =>
    conversationPage([{ ...conv("conv_beta"), title: "Beta session", project_id: "p_beta" }]),
  );
  const { contributions, warnings } = parseContributions("acme.projects", {
    commands: [{ command: "acme.projects.tag", title: "Tag project" }],
    menus: {
      [MenuIds.projectContext]: [{ command: "acme.projects.tag", group: "acme@1" }],
    },
  });
  expect(warnings).toEqual([]);
  removeContributions = runtime.menus.addExtension("acme.projects", contributions);
  disposeCommands = [runtime.commands.register("acme.projects", "acme.projects.tag", tagged)];
});

afterEach(() => {
  cleanup();
  for (const disposable of disposeCommands) disposable.dispose();
  removeContributions?.();
  runtime.menus.setCustomizations(NO_MENU_CUSTOMIZATIONS);
});

describe("third-party project/context entries", () => {
  it("draws an entry after the built-in items and runs it with { projectId }", async () => {
    renderSidebar();
    fireEvent.contextMenu(folderHeader("Beta"));
    const labels = labelsOf(document.body);
    expect(labels.at(-1)).toBe("acme.projects.tag");
    expect(labels).toContain("delete-project");
    fireEvent.click(screen.getByText("Tag project", { exact: false }));
    await vi.waitFor(() => expect(tagged).toHaveBeenCalledTimes(1));
    expect(tagged).toHaveBeenCalledWith({ projectId: "p_beta" });
  });
});

describe("workbench.menus.customizations on project/context", () => {
  it("hides a built-in project entry, so the row's menu loses it", () => {
    const hideRename: MenuCustomization = {
      hidden: [{ pattern: "omnigent.project.rename" }],
      order: new Map(),
    };
    runtime.menus.setCustomizations(new Map([[MenuIds.projectContext, hideRename]]));
    renderSidebar();
    fireEvent.contextMenu(folderHeader("Beta"));
    expect(screen.queryByTestId("rename-project")).toBeNull();
    expect(screen.getByTestId("project-settings")).toBeInTheDocument();
  });
});
