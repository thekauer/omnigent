// Third-party `session/context` entries and `workbench.menus.customizations` on the session
// menus (menus plan MN5): an extension's entry is drawn after the built-in items in the sidebar
// row and the chat header, runs with the session's `{ sessionId }`, and the settings hide or
// order the built-in entries through the same registry.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Conversation, useMoveToProject } from "@/hooks/useConversations";
import { CapabilitiesProvider } from "@/lib/CapabilitiesContext";
import { FALLBACK_SERVER_INFO } from "@/lib/capabilities";
import { MenuIds } from "@/menus/menuItems";
import { type MenuCustomization, NO_MENU_CUSTOMIZATIONS } from "@/menus/menuCustomizations";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { startExtensionHost } from "@/vscodeExtensions/extensionHost";
import { ConversationMenuItems } from "./Sidebar";
import { HeaderConversationMenu } from "./HeaderConversationMenu";

const CONVERSATION: Conversation = {
  id: "conv-contributed",
  object: "conversation",
  title: "Contributed session",
  created_at: 1_700_000_000,
  updated_at: 1_700_000_100,
  labels: {},
  permission_level: 3,
};

const runtime = startExtensionHost();
const tagged = vi.fn();

function labelsOf(root: ParentNode): string[] {
  return [...root.querySelectorAll<HTMLElement>('[role="menuitem"]')].map(
    (item) => item.getAttribute("data-menu-item") ?? item.getAttribute("data-testid") ?? "",
  );
}

function renderRow(): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  onTestFinished(() => queryClient.clear());
  const noop = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <CapabilitiesProvider info={{ ...FALLBACK_SERVER_INFO }}>
        <MemoryRouter>
          <TooltipProvider>
            <DropdownMenu open>
              <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
              <DropdownMenuContent>
                <ConversationMenuItems
                  conversation={CONVERSATION}
                  isArchived={false}
                  isOwner
                  sharingOff={false}
                  isSingleUser={false}
                  canStop={false}
                  canMarkUnread
                  currentProject={null}
                  onTogglePinned={noop}
                  onMarkUnread={noop}
                  onMarkRead={noop}
                  moveToProject={{} as ReturnType<typeof useMoveToProject>}
                  setShareOpen={noop}
                  setForkOpen={noop}
                  canCreateAutomation
                  setAutomationOpen={noop}
                  setIsEditing={noop}
                  setStopOpen={noop}
                  setDeleteOpen={noop}
                  setLeaveOpen={noop}
                  setMenuOpen={noop}
                  runArchive={noop}
                />
              </DropdownMenuContent>
            </DropdownMenu>
          </TooltipProvider>
        </MemoryRouter>
      </CapabilitiesProvider>
    </QueryClientProvider>,
  );
}

function renderHeader(): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  onTestFinished(() => queryClient.clear());
  render(
    <QueryClientProvider client={queryClient}>
      <CapabilitiesProvider info={{ ...FALLBACK_SERVER_INFO, archive_worktree_cleanup: true }}>
        <MemoryRouter>
          <TooltipProvider>
            <HeaderConversationMenu
              conversation={CONVERSATION}
              currentProject={null}
              canShare
              canFork
              onShare={() => {}}
              onFork={() => {}}
            />
          </TooltipProvider>
        </MemoryRouter>
      </CapabilitiesProvider>
    </QueryClientProvider>,
  );
  fireEvent.pointerDown(screen.getByRole("button", { name: "Conversation actions" }), {
    button: 0,
  });
}

let removeContributions: (() => void) | undefined;
let disposeCommands: { dispose: () => void }[] = [];

beforeEach(() => {
  tagged.mockClear();
  const { contributions, warnings } = parseContributions("acme.sessions", {
    commands: [
      { command: "acme.sessions.tag", title: "Tag session" },
      { command: "acme.sessions.hide", title: "Hide session" },
    ],
    menus: {
      [MenuIds.sessionContext]: [
        { command: "acme.sessions.tag", when: "omnigent.sessionMenu == header", group: "acme@1" },
        {
          command: "acme.sessions.hide",
          when: "!omnigent.session.archived",
          group: "acme@2",
        },
      ],
    },
  });
  expect(warnings).toEqual([]);
  removeContributions = runtime.menus.addExtension("acme.sessions", contributions);
  disposeCommands = [
    runtime.commands.register("acme.sessions", "acme.sessions.tag", tagged),
    runtime.commands.register("acme.sessions", "acme.sessions.hide", tagged),
  ];
});

afterEach(() => {
  cleanup();
  for (const disposable of disposeCommands) disposable.dispose();
  removeContributions?.();
  runtime.menus.setCustomizations(NO_MENU_CUSTOMIZATIONS);
  vi.restoreAllMocks();
});

describe("third-party session/context entries", () => {
  it("draws an entry after the sidebar row's built-in items and runs it with { sessionId }", async () => {
    renderRow();
    const labels = labelsOf(document.body);
    expect(labels).toContain("pin-conversation");
    expect(labels.at(-1)).toBe("acme.sessions.hide");
    expect(screen.queryByText("Tag session")).toBeNull();
    fireEvent.click(screen.getByText("Hide session"));
    await vi.waitFor(() => expect(tagged).toHaveBeenCalledTimes(1));
    expect(tagged).toHaveBeenCalledWith({ sessionId: CONVERSATION.id });
  });

  it("draws the header's entry and runs it with { sessionId }", async () => {
    renderHeader();
    fireEvent.click(screen.getByText("Tag session"));
    await vi.waitFor(() => expect(tagged).toHaveBeenCalledTimes(1));
    expect(tagged).toHaveBeenCalledWith({ sessionId: CONVERSATION.id });
  });
});

describe("workbench.menus.customizations on session/context", () => {
  it("hides a built-in session entry from the registry, so the row and header lose it", () => {
    const hidePin: MenuCustomization = {
      hidden: [{ pattern: "omnigent.session.pin" }],
      order: new Map(),
    };
    runtime.menus.setCustomizations(new Map([[MenuIds.sessionContext, hidePin]]));
    renderRow();
    expect(document.querySelector('[data-testid="pin-conversation"]')).toBeNull();
    expect(document.querySelector('[data-testid="share-conversation"]')).not.toBeNull();
  });

  it("hides the header's built-in entry the same way", () => {
    const hideShare: MenuCustomization = {
      hidden: [{ pattern: "omnigent.session.share" }],
      order: new Map(),
    };
    runtime.menus.setCustomizations(new Map([[MenuIds.sessionContext, hideShare]]));
    renderHeader();
    expect(document.querySelector('[data-testid="header-share-conversation"]')).toBeNull();
    expect(document.querySelector('[data-testid="header-pin-conversation"]')).not.toBeNull();
  });
});
