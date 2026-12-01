// The session command host (menus plan MN5): `omnigent.session.*` for a cached session that no
// row or header has mounted. Each command follows the row's rule, refuses what the row wouldn't
// offer, and a destructive one opens the host's confirmation instead of running.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import type { Conversation } from "@/hooks/useConversations";
import { PINNED_CONVERSATIONS_KEY } from "@/hooks/useConversations";
import { PINNED_LABEL_KEY } from "@/lib/sessionListCache";
import { SidebarConfigContext, sidebarConfig } from "@/lib/sidebarConfig";
import type * as sessionsApi from "@/lib/sessionsApi";
import type * as fileContent from "@/hooks/useFileContent";
import type * as conversations from "@/hooks/useConversations";
import {
  runSessionAction,
  sessionCommandId,
  type SessionActionName,
} from "@/workbench/sessionCommands";

import { SessionCommandHost } from "./SessionCommandHost";

const mocks = vi.hoisted(() => ({
  conversation: undefined as Record<string, unknown> | undefined,
  serverInfo: {} as Record<string, unknown>,
  unseen: false,
  navigate: vi.fn(),
  toggleMutate: vi.fn(),
  muteMutate: vi.fn(),
  setDeleteOpen: vi.fn(),
  setStopOpen: vi.fn(),
  exportSessionTranscript: vi.fn(),
  triggerBrowserDownload: vi.fn(),
  markUnread: vi.fn(),
  markRead: vi.fn(),
  /** Closes the stand-in delete dialog (set by the mocked hook while it renders). */
  closeDelete: () => undefined as void,
}));

vi.mock("@/lib/routing", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("@/lib/CapabilitiesContext", () => ({ useServerInfo: () => mocks.serverInfo }));
vi.mock("@/hooks/useViewerId", () => ({ useViewerId: () => "viewer-1" }));
vi.mock("@/hooks/RunnerHealthProvider", () => ({ useSessionRunnerOnline: () => true }));
vi.mock("@/hooks/useUnseenConversations", () => ({
  useConversationReadState: () => ({ unseen: mocks.unseen }),
  markConversationRead: mocks.markRead,
  markConversationUnread: mocks.markUnread,
}));
vi.mock("@/lib/sessionsApi", async (importOriginal) => ({
  ...(await importOriginal<typeof sessionsApi>()),
  exportSessionTranscript: mocks.exportSessionTranscript,
}));
vi.mock("@/hooks/useFileContent", async (importOriginal) => ({
  ...(await importOriginal<typeof fileContent>()),
  triggerBrowserDownload: mocks.triggerBrowserDownload,
}));
vi.mock("@/hooks/useConversations", async (importOriginal) => ({
  ...(await importOriginal<typeof conversations>()),
  findCachedConversationRow: (_queryClient: QueryClient, id: string) =>
    mocks.conversation?.id === id ? (mocks.conversation as unknown as Conversation) : undefined,
  useAutomationsEnabled: () => true,
  useSetConversationMuted: () => ({ mutate: mocks.muteMutate }),
  useTogglePinnedConversation: () => ({ mutate: mocks.toggleMutate }),
}));
vi.mock("./useSessionActions", async () => {
  const react = await import("react");
  return {
    useSessionActions: () => {
      // A stand-in for the real hook's dialog state: the marker shows while a dialog is open.
      const [deleteOpen, setDeleteOpenState] = react.useState(false);
      mocks.closeDelete = () => setDeleteOpenState(false);
      return {
        dialogs: deleteOpen ? <div data-testid="session-dialog" /> : null,
        dialogsOpen: deleteOpen,
        setShareOpen: vi.fn(),
        setForkOpen: vi.fn(),
        setAutomationOpen: vi.fn(),
        runArchive: vi.fn(),
        setStopOpen: mocks.setStopOpen,
        setDeleteOpen: (open: boolean) => {
          mocks.setDeleteOpen(open);
          setDeleteOpenState(open);
        },
        setLeaveOpen: vi.fn(),
      };
    },
  };
});

const PINNED_OTHER = { id: "other", labels: { [PINNED_LABEL_KEY]: "1" } };

function session(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "s1",
    object: "conversation",
    title: "Session one",
    created_at: 1,
    updated_at: 2,
    labels: {},
    permission_level: 3,
    ...overrides,
  };
}

let queryClient: QueryClient;

const TWO_PIN_CAP = { ...sidebarConfig, pinCap: 2 };

function renderHost({ strict = false }: { strict?: boolean } = {}): void {
  const tree = (
    <QueryClientProvider client={queryClient}>
      <SidebarConfigContext.Provider value={TWO_PIN_CAP}>
        <MemoryRouter>
          <SessionCommandHost />
        </MemoryRouter>
      </SidebarConfigContext.Provider>
    </QueryClientProvider>
  );
  render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

/**
 * Runs the command through the host and reports its outcome. The call is made outside `act`'s
 * async scope: the host settles from an effect, which only flushes when `act` returns.
 */
async function run(action: SessionActionName, sessionId = "s1"): Promise<string> {
  let pending: Promise<string> | undefined;
  act(() => {
    pending = runSessionAction(sessionCommandId(action), action, { sessionId }).then(
      () => "ok",
      (error: Error) => error.message,
    );
  });
  return pending!;
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mocks.conversation = session();
  mocks.serverInfo = { sibling_sessions: true, session_mute: true, sharing_mode: "on" };
  mocks.unseen = false;
  mocks.exportSessionTranscript.mockResolvedValue('{"type":"x"}\n');
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("session command host", () => {
  it("refuses a session that is not cached here", async () => {
    renderHost();
    expect(await run("pin", "missing")).toMatch(/not loaded here/);
  });

  it("refuses the surface-only commands with the surface's name", async () => {
    renderHost();
    const outcomes = await Promise.all(
      (["rename", "showAgentInfo", "moveUp", "moveDown"] as const).map((action) => run(action)),
    );
    for (const outcome of outcomes) expect(outcome).toMatch(/needs the session's row or header/);
  });

  it("add nested agent navigates like the row for an owner with sibling sessions", async () => {
    renderHost();
    expect(await run("addNestedAgent")).toBe("ok");
    expect(mocks.navigate).toHaveBeenCalledWith("/?sibling=s1");
  });

  it("add nested agent refuses for a viewer, an archived session or a server without siblings", async () => {
    renderHost();
    mocks.conversation = session({ owner: "someone-else" });
    expect(await run("addNestedAgent")).toMatch(/isn't available here/);
    mocks.conversation = session({ archived: true });
    expect(await run("addNestedAgent")).toMatch(/isn't available here/);
    mocks.conversation = session();
    mocks.serverInfo = { sibling_sessions: false };
    expect(await run("addNestedAgent")).toMatch(/isn't available here/);
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("export downloads the transcript for any cached session", async () => {
    renderHost();
    expect(await run("export")).toBe("ok");
    expect(mocks.exportSessionTranscript).toHaveBeenCalledWith("s1");
    expect(mocks.triggerBrowserDownload).toHaveBeenCalledTimes(1);
    const [blob, filename] = mocks.triggerBrowserDownload.mock.calls[0]!;
    expect(filename).toBe("s1.jsonl");
    expect((blob as Blob).type).toBe("application/jsonl");
  });

  it("pin is refused at the sidebar's pin cap and allowed under it", async () => {
    queryClient.setQueryData(PINNED_CONVERSATIONS_KEY, {
      conversations: [PINNED_OTHER, { id: "other-2", labels: { [PINNED_LABEL_KEY]: "1" } }],
    });
    renderHost();
    expect(await run("pin")).toMatch(/Pin limit reached/);
    expect(mocks.toggleMutate).not.toHaveBeenCalled();
    // Unpinning a pinned session is never refused by the cap.
    mocks.conversation = session({ labels: { [PINNED_LABEL_KEY]: "1" } });
    expect(await run("pin")).toBe("ok");
    expect(mocks.toggleMutate).toHaveBeenCalledWith({ id: "s1", pinned: false });
  });

  it("pin is allowed under the cap", async () => {
    queryClient.setQueryData(PINNED_CONVERSATIONS_KEY, { conversations: [PINNED_OTHER] });
    renderHost();
    expect(await run("pin")).toBe("ok");
    expect(mocks.toggleMutate).toHaveBeenCalledWith({ id: "s1", pinned: true });
  });

  it("pin refuses an archived session", async () => {
    mocks.conversation = session({ archived: true });
    renderHost();
    expect(await run("pin")).toMatch(/can't be pinned/);
  });

  it("mark unread and mark read follow the row's rules", async () => {
    renderHost();
    expect(await run("markUnread")).toBe("ok");
    expect(mocks.markUnread).toHaveBeenCalledTimes(1);
    expect(await run("markRead")).toMatch(/Already read/);
    mocks.unseen = true;
    expect(await run("markUnread")).toMatch(/Already unread/);
    expect(await run("markRead")).toBe("ok");
    expect(mocks.markRead).toHaveBeenCalledTimes(1);
  });

  it("destructive commands open the host's confirmation and run nothing else", async () => {
    // A host-spawned session is stoppable, so Stop reaches the host's confirmation too.
    mocks.conversation = session({ host_id: "host-1", runner_id: "runner-1" });
    renderHost();
    expect(await run("delete")).toBe("ok");
    expect(mocks.setDeleteOpen).toHaveBeenCalledWith(true);
    expect(await run("stop")).toBe("ok");
    expect(mocks.setStopOpen).toHaveBeenCalledWith(true);
    expect(mocks.exportSessionTranscript).not.toHaveBeenCalled();
  });

  it("stop and delete refuse for a viewer who isn't a single-user owner", async () => {
    mocks.conversation = session({ owner: "someone-else" });
    renderHost();
    expect(await run("stop")).toMatch(/Only the owner can stop/);
    expect(await run("delete")).toMatch(/Only the owner can delete/);
    expect(mocks.setDeleteOpen).not.toHaveBeenCalled();
  });

  it("runs and settles each of two calls made in one tick", async () => {
    renderHost();
    let outcomes: Promise<string[]> | undefined;
    act(() => {
      outcomes = Promise.all([run("pin"), run("mute")]);
    });
    expect(await outcomes).toEqual(["ok", "ok"]);
    expect(mocks.toggleMutate).toHaveBeenCalledTimes(1);
    expect(mocks.muteMutate).toHaveBeenCalledTimes(1);
  });

  it("runs an action once under StrictMode's doubled effects", async () => {
    renderHost({ strict: true });
    expect(await run("pin")).toBe("ok");
    expect(mocks.toggleMutate).toHaveBeenCalledTimes(1);
    expect(await run("mute")).toBe("ok");
    expect(mocks.muteMutate).toHaveBeenCalledTimes(1);
  });

  it("keeps a dialog's action mounted until its dialog closes", async () => {
    mocks.conversation = session({ host_id: "host-1", runner_id: "runner-1" });
    renderHost();
    expect(await run("delete")).toBe("ok");
    expect(screen.getByTestId("session-dialog")).toBeTruthy();
    act(() => mocks.closeDelete());
    expect(screen.queryByTestId("session-dialog")).toBeNull();
  });
});
