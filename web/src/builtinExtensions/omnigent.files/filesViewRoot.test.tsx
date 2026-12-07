// The Files tab with a session's view root (`workspace.viewRoot`): it starts at that folder, and
// "Back one folder" stops at it. Without one, the tab is the workspace tab (filesView.test.tsx).
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as UseSessionModule from "@/hooks/useSession";
import type * as WorkspaceChangedFilesModule from "@/hooks/useWorkspaceChangedFiles";

const { environmentState, sessionState } = vi.hoisted(() => ({
  environmentState: { reachable: null as unknown },
  sessionState: { permissionLevel: 4 as number | null },
}));
vi.mock("@/hooks/useSession", async (original) => ({
  ...(await original<typeof UseSessionModule>()),
  useSession: () => ({
    session: { hostId: "host_1", permissionLevel: sessionState.permissionLevel },
    isLoading: false,
    error: null,
  }),
}));
vi.mock("@/hooks/useWorkspaceChangedFiles", async (original) => ({
  ...(await original<typeof WorkspaceChangedFilesModule>()),
  useWorkspaceEnvironment: () => ({
    data: {
      available: true,
      root: "/workspace",
      home: null,
      reachable: environmentState.reachable,
    },
    isLoading: false,
  }),
}));

import { TooltipProvider } from "@/components/ui/tooltip";
import type { WorkspaceFile } from "@/hooks/useWorkspaceChangedFiles";
import { ExtensionRailView } from "@/shell/extensionViews/ExtensionRailView";
import { clearExpandStates } from "@/shell/extensionViews/treeRows";
import { RailViewRegistry } from "@/shell/railViews";
import { WorkspaceBridge } from "@/shell/workspaceBridge";
import { saveSessionWorkspaceState } from "@/lib/sessionWorkspaceState";
import { type BuiltInHarness, startBuiltIns } from "@/test/builtInExtensions";
import { VIEW_ID } from "./extension";

let harness: BuiltInHarness;

const file = (path: string): WorkspaceFile => ({
  path,
  name: path.split("/").at(-1) ?? path,
  type: "file",
  bytes: 10,
  modified_at: null,
});
const dir = (path: string): WorkspaceFile => ({
  path,
  name: path.split("/").at(-1) ?? path,
  type: "directory",
  bytes: null,
  modified_at: null,
});

const UNCONFINED = {
  unconfined: true,
  roots: [{ path: "/workspace", access: "write", origin: "cwd" }],
};

function view(conversationId = "conv_abc") {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <ExtensionRailView
          viewId={VIEW_ID}
          settled
          conversationId={conversationId}
          registry={harness.registry}
          closeLabel="Close files"
        />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  environmentState.reachable = null;
  sessionState.permissionLevel = 4;
});
afterEach(async () => {
  cleanup();
  clearExpandStates();
  localStorage.clear();
  await harness?.dispose();
});

describe("Files tab with a view root", () => {
  it("starts at the view root, not the workspace root, and lists its folder", async () => {
    saveSessionWorkspaceState("conv_abc", { viewRoot: "universe/apps" });
    harness = await startBuiltIns({
      registry: new RailViewRegistry(),
      bridge: new WorkspaceBridge(),
      listings: {
        "": [dir("docs"), file("root.txt")],
        "universe/apps": [dir("web"), file("a.ts")],
      },
    });
    render(view());
    expect(await screen.findByRole("button", { name: "web/" })).toBeInTheDocument();
    expect(screen.getByText("a.ts")).toBeInTheDocument();
    expect(screen.queryByText("root.txt")).toBeNull();
    expect(harness.readDirectory).toHaveBeenCalledWith("universe/apps");
    expect(harness.readDirectory).not.toHaveBeenCalledWith("");
  });

  it("stops Back one folder at the view root, as the workspace root stops it", async () => {
    environmentState.reachable = UNCONFINED;
    saveSessionWorkspaceState("conv_abc", { viewRoot: "universe" });
    harness = await startBuiltIns({
      registry: new RailViewRegistry(),
      bridge: new WorkspaceBridge(),
      listings: { "": [], universe: [dir("apps")], "universe/apps": [file("a.ts")] },
    });
    render(view());
    await screen.findByRole("button", { name: "apps/" });
    // Owner and unconfined, yet the bar does not roam above the view root: no picker, no parent.
    expect(screen.queryByTestId("browse-location-path")).toBeNull();
    expect(screen.getByRole("button", { name: "Go to parent folder" })).toBeDisabled();
    // Into a folder, the parent goes back to the view root and no further.
    fireEvent.doubleClick(await screen.findByRole("button", { name: "apps/" }));
    await screen.findByRole("button", { name: "a.ts" });
    const back = screen.getByRole("button", { name: "Go to parent folder" });
    expect(back).toBeEnabled();
    fireEvent.click(back);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Go to parent folder" })).toBeDisabled(),
    );
    expect(harness.readDirectory).not.toHaveBeenCalledWith("");
  });
});
