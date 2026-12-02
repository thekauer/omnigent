// Third-party `chat/title` entries on the chat header (menus plan MN7): on the desktop cluster an
// extension's entries draw inline (two at most, the rest in "..."), on a phone they fold into the
// session menu after its own items, each runs with the session's `{ sessionId }`, and the settings
// hide a built-in header item through the same registry.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { Conversation } from "@/hooks/useConversations";
import { MenuIds } from "@/menus/menuItems";
import { type MenuCustomization, NO_MENU_CUSTOMIZATIONS } from "@/menus/menuCustomizations";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { startExtensionHost } from "@/vscodeExtensions/extensionHost";

import { ChatHeader } from "./ChatHeader";

const { isMobileMock } = vi.hoisted(() => ({ isMobileMock: vi.fn(() => false) }));

vi.mock("@/hooks/useIsMobileViewport", () => ({
  useIsMobileViewport: () => isMobileMock(),
}));

vi.mock("./PhoneMenuViewItems", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePhoneMenuViews: () => [],
}));

const SESSION: Conversation = {
  id: "conv-chat-title",
  object: "conversation",
  title: "Chat title session",
  created_at: 1_700_000_000,
  updated_at: 1_700_000_100,
  labels: {},
  permission_level: 3,
};

const mobileMenu = {
  fileViewerOpen: false,
  panelOpen: false,
  terminalFirst: false,
  executionLogsOpen: false,
  filesPanelOpen: false,
  subagentsPanelOpen: false,
  shellsPanelOpen: false,
  hideTerminalsTab: false,
  showShellsTab: false,
  terminalsLength: 0,
  debugMode: false,
  changedCount: 0,
  subagentsWorking: 0,
  agentCount: 1,
  onOpenFiles: () => {},
  onOpenChanges: () => {},
  onOpenShells: () => {},
  onOpenSubagents: () => {},
  githubPanelOpen: false,
  onOpenGithub: () => {},
  tasksPanelOpen: false,
  showTasks: false,
  onOpenTasks: () => {},
  contentSearchPanelOpen: false,
  showContentSearch: false,
  onOpenContentSearch: () => {},
  sideChatsPanelOpen: false,
  showSideChats: false,
  onOpenSideChats: () => {},
  onOpenMainExecutionLog: () => {},
};

type HeaderProps = ComponentProps<typeof ChatHeader>;

function renderHeader(overrides: Partial<HeaderProps> = {}): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  onTestFinished(() => queryClient.clear());
  render(
    <MemoryRouter initialEntries={["/c/conv-chat-title"]}>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <ChatHeader
            sidebarOpen
            onOpenSidebar={() => {}}
            isChildSession={false}
            conversationId={SESSION.id}
            conversationTitle={SESSION.title}
            projectName={null}
            boundAgent={undefined}
            wrapperLabel={null}
            canShare={false}
            canFork={false}
            onShare={() => {}}
            onFork={() => {}}
            hasAgentInfo={false}
            onAgentInfo={() => {}}
            hasHeaderMenu={false}
            showFilesPanel={false}
            hasRailContent={false}
            rightPanelOpen={false}
            onToggleRightPanel={() => {}}
            mobileMenu={mobileMenu}
            actionConversation={SESSION}
            {...overrides}
          />
        </TooltipProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

const tagged = vi.fn();
const runtime = startExtensionHost();
let removeContributions: (() => void) | undefined;
let disposeCommands: { dispose: () => void }[] = [];

/** Contributes three `chat/title` entries from one extension, in declaration order. */
function contributeHeaderEntries(): void {
  const { contributions, warnings } = parseContributions("acme.chat", {
    commands: [
      { command: "acme.chat.tagOne", title: "Tag one" },
      { command: "acme.chat.tagTwo", title: "Tag two" },
      { command: "acme.chat.tagThree", title: "Tag three" },
    ],
    menus: {
      [MenuIds.chatTitle]: [
        { command: "acme.chat.tagOne", group: "acme@1" },
        { command: "acme.chat.tagTwo", group: "acme@2" },
        { command: "acme.chat.tagThree", group: "acme@3" },
      ],
    },
  });
  expect(warnings).toEqual([]);
  removeContributions = runtime.menus.addExtension("acme.chat", contributions);
  disposeCommands = ["acme.chat.tagOne", "acme.chat.tagTwo", "acme.chat.tagThree"].map((command) =>
    runtime.commands.register("acme.chat", command, tagged),
  );
}

function openPhoneMenu(testId: string): void {
  const trigger = screen.getByTestId(testId);
  fireEvent.pointerDown(trigger, { button: 0 });
  fireEvent.click(trigger);
}

beforeEach(() => {
  tagged.mockClear();
  contributeHeaderEntries();
});

afterEach(() => {
  cleanup();
  for (const disposable of disposeCommands) disposable.dispose();
  removeContributions?.();
  runtime.menus.setCustomizations(NO_MENU_CUSTOMIZATIONS);
  isMobileMock.mockReturnValue(false);
  vi.restoreAllMocks();
});

describe("third-party chat/title entries on the desktop header", () => {
  it("draws two entries inline and the rest in the 'More session actions' menu", () => {
    renderHeader();
    expect(screen.getByRole("button", { name: "Tag one" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tag two" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tag three" })).toBeNull();
    fireEvent.pointerDown(screen.getByRole("button", { name: "More session actions" }), {
      button: 0,
    });
    expect(screen.getByRole("menuitem", { name: /Tag three/ })).toBeInTheDocument();
  });

  it("runs an inline entry with the session's { sessionId }", async () => {
    renderHeader();
    fireEvent.click(screen.getByRole("button", { name: "Tag one" }));
    await vi.waitFor(() => expect(tagged).toHaveBeenCalledTimes(1));
    expect(tagged).toHaveBeenCalledWith({ sessionId: SESSION.id });
  });

  it("draws no overflow trigger and no entries for a session that is pending", () => {
    renderHeader({ pending: true });
    expect(screen.queryByRole("button", { name: "Tag one" })).toBeNull();
    expect(screen.queryByRole("button", { name: "More session actions" })).toBeNull();
  });
});

describe("third-party chat/title entries on the phone menu", () => {
  it("draws no inline entries on a phone, and folds them after the session's items", async () => {
    isMobileMock.mockReturnValue(true);
    renderHeader({ canShare: true });
    expect(screen.queryByRole("button", { name: "Tag one" })).toBeNull();
    openPhoneMenu("header-conversation-actions");
    const items = screen.getAllByRole("menuitem").map((item) => item.textContent ?? "");
    const shareIndex = items.findIndex((text) => text.includes("Share"));
    const tagIndex = items.findIndex((text) => text.includes("Tag one"));
    expect(shareIndex).toBeGreaterThanOrEqual(0);
    expect(tagIndex).toBeGreaterThan(shareIndex);
    fireEvent.click(screen.getByRole("menuitem", { name: /Tag three/ }));
    await vi.waitFor(() => expect(tagged).toHaveBeenCalledTimes(1));
    expect(tagged).toHaveBeenCalledWith({ sessionId: SESSION.id });
  });

  it("opens the fallback kebab for a session with no other actions when an entry is contributed", () => {
    isMobileMock.mockReturnValue(true);
    renderHeader({
      actionConversation: null,
      canShare: false,
      canFork: false,
      hasAgentInfo: false,
    });
    openPhoneMenu("session-actions-menu");
    expect(screen.getByRole("menuitem", { name: /Tag one/ })).toBeInTheDocument();
  });

  it("keeps the fallback kebab away when no entry is contributed", () => {
    isMobileMock.mockReturnValue(true);
    removeContributions?.();
    renderHeader({
      actionConversation: null,
      canShare: false,
      canFork: false,
      hasAgentInfo: false,
    });
    expect(screen.queryByTestId("session-actions-menu")).toBeNull();
  });
});

describe("workbench.menus.customizations on chat/title", () => {
  it("hides a built-in header item through the settings, so the header loses it", () => {
    const hideShare: MenuCustomization = {
      hidden: [{ pattern: "omnigent.session.share" }],
      order: new Map(),
    };
    runtime.menus.setCustomizations(new Map([[MenuIds.chatTitle, hideShare]]));
    renderHeader({ canShare: true });
    expect(document.querySelector('[data-slot="share-button"]')).toBeNull();
  });

  it("hides a third-party entry through the settings, so it is not drawn", () => {
    const hideOne: MenuCustomization = {
      hidden: [{ pattern: "acme.chat.tagOne" }],
      order: new Map(),
    };
    runtime.menus.setCustomizations(new Map([[MenuIds.chatTitle, hideOne]]));
    renderHeader();
    expect(screen.queryByRole("button", { name: "Tag one" })).toBeNull();
    expect(screen.getByRole("button", { name: "Tag two" })).toBeInTheDocument();
  });
});

describe("third-party chat/title entries that read like a built-in header item", () => {
  it("refuses a third party's 'Share' entry, so the header draws only its own Share", () => {
    const { contributions, warnings } = parseContributions("acme.lookalike", {
      commands: [{ command: "acme.lookalike.share", title: "Share" }],
      menus: { [MenuIds.chatTitle]: [{ command: "acme.lookalike.share", group: "acme@1" }] },
    });
    expect(warnings).toEqual([]);
    const removeLookalike = runtime.menus.addExtension("acme.lookalike", contributions);
    onTestFinished(() => removeLookalike());
    renderHeader({ canShare: true });
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
    expect(document.querySelector('[data-slot="share-button"]')).not.toBeNull();
  });
});
