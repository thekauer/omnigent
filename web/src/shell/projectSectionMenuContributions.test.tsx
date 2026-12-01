// Third-party `conversations/section/title` entries and `workbench.menus.customizations` on the
// Projects section header's "..." menu (menus plan MN5): an extension's entry is drawn after the
// built-in items and runs with no args; the settings hide a built-in entry through the registry.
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

function labelsOf(root: ParentNode): string[] {
  return [...root.querySelectorAll<HTMLElement>('[role="menuitem"]')].map(
    (item) => item.getAttribute("data-menu-item") ?? item.getAttribute("data-testid") ?? "",
  );
}

let removeContributions: (() => void) | undefined;
let disposeCommands: { dispose: () => void }[] = [];

function openSectionMenu(): void {
  fireEvent.pointerDown(screen.getByTestId("project-list-actions"), { button: 0 });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.projects = [{ id: "p_beta", name: "Beta" }];
  vi.mocked(useConversations).mockImplementation(() =>
    conversationPage([{ ...conv("conv_beta"), title: "Beta session", project_id: "p_beta" }]),
  );
  const { contributions, warnings } = parseContributions("acme.sections", {
    commands: [{ command: "acme.sections.tag", title: "Tag sections" }],
    menus: {
      [MenuIds.conversationSectionTitle]: [{ command: "acme.sections.tag", group: "acme@1" }],
    },
  });
  expect(warnings).toEqual([]);
  removeContributions = runtime.menus.addExtension("acme.sections", contributions);
  disposeCommands = [runtime.commands.register("acme.sections", "acme.sections.tag", tagged)];
});

afterEach(() => {
  cleanup();
  for (const disposable of disposeCommands) disposable.dispose();
  removeContributions?.();
  runtime.menus.setCustomizations(NO_MENU_CUSTOMIZATIONS);
});

describe("third-party conversations/section/title entries", () => {
  it("draws an entry after the built-in items and runs it with no args", async () => {
    renderSidebar();
    openSectionMenu();
    const labels = labelsOf(document.body);
    expect(labels.at(-1)).toBe("acme.sections.tag");
    expect(labels).toContain("projects-select-sessions");
    fireEvent.click(screen.getByText("Tag sections", { exact: false }));
    await vi.waitFor(() => expect(tagged).toHaveBeenCalledTimes(1));
    expect(tagged).toHaveBeenCalledWith({});
  });
});

describe("workbench.menus.customizations on conversations/section/title", () => {
  it("hides a built-in section entry, so the header's menu loses it", () => {
    const hideExpand: MenuCustomization = {
      hidden: [{ pattern: "omnigent.project.expandAll" }],
      order: new Map(),
    };
    runtime.menus.setCustomizations(new Map([[MenuIds.conversationSectionTitle, hideExpand]]));
    renderSidebar();
    openSectionMenu();
    expect(screen.queryByTestId("expand-all-projects")).toBeNull();
    expect(screen.getByTestId("projects-select-sessions")).toBeInTheDocument();
  });
});
