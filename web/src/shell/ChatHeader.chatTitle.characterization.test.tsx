// Characterization of the chat header's actions (menus plan MN7, `chat/title`): the desktop and
// phone header states and the menus they open, captured from the unchanged markup before the
// actions move to the `chat/title` menu. The snapshots must stay equal.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Conversation } from "@/hooks/useConversations";
import { configurationService } from "@/configuration/configurationService";
import { sessionHeaderItems } from "@/vscodeExtensions/sessionHeaderItems";
import { contributedTitleBarEntries, TITLE_BAR_VISIBLE_SETTING } from "@/workbench/titleBar";
import { ChatHeader } from "./ChatHeader";
import {
  TerminalFirstContextProvider,
  type TerminalFirstContextValue,
} from "./TerminalFirstContext";

const { isMobileMock } = vi.hoisted(() => ({ isMobileMock: vi.fn(() => false) }));

vi.mock("@/hooks/useIsMobileViewport", () => ({
  useIsMobileViewport: () => isMobileMock(),
}));

vi.mock("./PhoneMenuViewItems", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePhoneMenuViews: () => [],
}));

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

const owned: Conversation = {
  id: "conv-1",
  object: "conversation",
  title: "Release notes",
  created_at: 1_700_000_000,
  updated_at: 1_700_000_100,
  labels: {},
  permission_level: 3,
};

const archived: Conversation = { ...owned, archived: true };

type HeaderProps = ComponentProps<typeof ChatHeader>;

/** The header's props for an active session: desktop or phone, owned or shared. */
function headerProps(overrides: Partial<HeaderProps> = {}): HeaderProps {
  return {
    sidebarOpen: true,
    onOpenSidebar: () => {},
    isChildSession: false,
    conversationId: "conv-1",
    conversationTitle: "Release notes",
    projectName: null,
    boundAgent: undefined,
    wrapperLabel: null,
    canShare: true,
    canFork: true,
    onShare: () => {},
    onFork: () => {},
    hasAgentInfo: true,
    onAgentInfo: () => {},
    hasHeaderMenu: false,
    showFilesPanel: true,
    hasRailContent: true,
    rightPanelOpen: false,
    onToggleRightPanel: () => {},
    mobileMenu,
    ...overrides,
  };
}

function renderHeader(
  overrides: Partial<HeaderProps> = {},
  terminal: TerminalFirstContextValue | null = null,
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const header = <ChatHeader {...headerProps(overrides)} />;
  return render(
    <MemoryRouter initialEntries={["/c/conv-1"]}>
      <QueryClientProvider client={qc}>
        <TooltipProvider>
          {terminal ? (
            <TerminalFirstContextProvider value={terminal}>{header}</TerminalFirstContextProvider>
          ) : (
            header
          )}
        </TooltipProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function openByTestId(testId: string) {
  const trigger = screen.getByTestId(testId);
  fireEvent.pointerDown(trigger, { button: 0 });
  fireEvent.click(trigger);
  return screen.getByRole("menu");
}

function headerHtml(): string {
  const header = document.querySelector("header");
  expect(header).not.toBeNull();
  return header!.outerHTML;
}

function terminalFirst(): TerminalFirstContextValue {
  return {
    isClaudeNative: true,
    isNativeWrapper: true,
    isTerminalFirst: true,
    isShellView: false,
    view: "chat",
    terminalViewKey: null,
    setView: () => {},
    terminalsAvailable: true,
    terminalStartingUp: false,
  };
}

afterEach(() => {
  cleanup();
  isMobileMock.mockReturnValue(false);
  contributedTitleBarEntries.set([]);
  configurationService.update(TITLE_BAR_VISIBLE_SETTING, undefined, "memory");
});

describe("chat header actions (characterization)", () => {
  describe("desktop", () => {
    it("owned session: the breadcrumb's menu, Share, Agent info and the panel toggle", () => {
      const { container } = renderHeader({
        actionConversation: owned,
        projectName: "Acme",
      });
      expect(container.querySelector("header")!.outerHTML).toMatchSnapshot();
    });

    it("archived owned session: the same cluster with the archive item's state", () => {
      renderHeader({ actionConversation: archived });
      expect(headerHtml()).toMatchSnapshot();
    });

    it("owned session with a pending start: the disabled action shell", () => {
      renderHeader({ actionConversation: owned, pending: true });
      expect(headerHtml()).toMatchSnapshot();
    });

    it("shared session, not owned: Share and the fork kebab, no breadcrumb menu", () => {
      renderHeader({ actionConversation: null });
      expect(headerHtml()).toMatchSnapshot();
    });

    it("shared session with sharing disabled: the greyed Share with its reason", () => {
      renderHeader({
        actionConversation: null,
        shareDisabled: true,
        shareDisabledReason: "Sharing is unavailable for this session.",
      });
      expect(headerHtml()).toMatchSnapshot();
    });

    it("shared session fork kebab opened: the Fork row", () => {
      renderHeader({ actionConversation: null });
      expect(openByTestId("desktop-fork-actions-menu").outerHTML).toMatchSnapshot();
    });

    it("owned session menu opened: the breadcrumb's full list", () => {
      renderHeader({ actionConversation: owned, projectName: "Acme" });
      expect(openByTestId("header-conversation-actions").outerHTML).toMatchSnapshot();
    });

    it("terminal-first owned session: the Chat / Terminal switch in the cluster", () => {
      renderHeader({ actionConversation: owned }, terminalFirst());
      expect(headerHtml()).toMatchSnapshot();
    });

    it("extension session header items: the chip left of Agent info", () => {
      const item = sessionHeaderItems.create("pub.ext", "cost", 1, 0);
      item.text = "$1.23";
      act(() => item.show());
      try {
        renderHeader({ actionConversation: owned });
        expect(headerHtml()).toMatchSnapshot();
      } finally {
        item.dispose();
      }
    });
  });

  describe("phone", () => {
    it("owned session: the breadcrumb's menu trigger in the cluster", () => {
      isMobileMock.mockReturnValue(true);
      renderHeader({ actionConversation: owned });
      expect(headerHtml()).toMatchSnapshot();
    });

    it("owned session menu opened: Share, Fork, Agent info and the rail entries", () => {
      isMobileMock.mockReturnValue(true);
      renderHeader({ actionConversation: owned, hasAgentInfo: true });
      expect(openByTestId("header-conversation-actions").outerHTML).toMatchSnapshot();
    });

    it("owned session menu with the title bar folded in: its items after the session's", () => {
      isMobileMock.mockReturnValue(true);
      act(() => {
        configurationService.update(TITLE_BAR_VISIBLE_SETTING, true, "memory");
        contributedTitleBarEntries.set([
          {
            region: "right",
            command: "acme.tools.run",
            builtInItem: undefined,
            title: "Run tools",
            icon: undefined,
            tooltip: undefined,
            when: undefined,
            extensionId: "acme.tools",
            active: true,
          },
        ]);
      });
      renderHeader({ actionConversation: owned, hasAgentInfo: true });
      expect(openByTestId("header-conversation-actions").outerHTML).toMatchSnapshot();
    });

    it("archived owned session menu opened: Unarchive in place of Archive", () => {
      isMobileMock.mockReturnValue(true);
      renderHeader({ actionConversation: archived });
      expect(openByTestId("header-conversation-actions").outerHTML).toMatchSnapshot();
    });

    it("terminal-first owned session menu opened: Chat and Terminal first", () => {
      isMobileMock.mockReturnValue(true);
      renderHeader({ actionConversation: owned }, terminalFirst());
      expect(openByTestId("header-conversation-actions").outerHTML).toMatchSnapshot();
    });

    it("shared session kebab opened: the fallback Fork, Share and Agent info", () => {
      isMobileMock.mockReturnValue(true);
      renderHeader({ actionConversation: null, hasAgentInfo: true });
      expect(openByTestId("session-actions-menu").outerHTML).toMatchSnapshot();
    });

    it("shared session kebab with the title bar folded in", () => {
      isMobileMock.mockReturnValue(true);
      act(() => {
        configurationService.update(TITLE_BAR_VISIBLE_SETTING, true, "memory");
        contributedTitleBarEntries.set([
          {
            region: "center",
            command: "acme.tools.run",
            builtInItem: undefined,
            title: "Run tools",
            icon: undefined,
            tooltip: undefined,
            when: undefined,
            extensionId: "acme.tools",
            active: true,
          },
        ]);
      });
      renderHeader({ actionConversation: null, hasAgentInfo: false });
      expect(openByTestId("session-actions-menu").outerHTML).toMatchSnapshot();
    });
  });
});
