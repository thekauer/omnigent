// The project commands for a cached project no row has mounted (menus plan MN5): the host opens
// the same dialogs as the row, rename is refused (it needs the row's inline dialog), and a project
// that isn't cached is refused.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import type { ProjectSummary } from "@/hooks/useConversations";
import type * as routing from "@/lib/routing";
import { runProjectAction } from "@/workbench/projectCommands";

import { ProjectCommandHost } from "./ProjectCommandHost";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  actions: { openSettings: vi.fn(), openDelete: vi.fn(), openRename: vi.fn() },
}));

vi.mock("@/lib/routing", async (importOriginal) => ({
  ...(await importOriginal<typeof routing>()),
  useNavigate: () => mocks.navigate,
}));

vi.mock("./Sidebar", () => ({
  useProjectFolderMenu: () => ({ actions: mocks.actions, dialogs: null, dialogsOpen: false }),
}));

const PROJECTS: ProjectSummary[] = [{ id: "p_host", name: "Hosted" }];

function renderHost(): QueryClient {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  onTestFinished(() => queryClient.clear());
  queryClient.setQueryData(["projects"], PROJECTS);
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ProjectCommandHost />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

describe("ProjectCommandHost", () => {
  it("opens the project's settings through the row's dialog", async () => {
    renderHost();
    await runProjectAction("omnigent.project.openSettings", "openSettings", {
      projectId: "p_host",
    });
    expect(mocks.actions.openSettings).toHaveBeenCalledOnce();
  });

  it("opens the delete confirmation for a cached project", async () => {
    renderHost();
    await runProjectAction("omnigent.project.delete", "delete", { projectId: "p_host" });
    expect(mocks.actions.openDelete).toHaveBeenCalledOnce();
  });

  it("starts a new session in the project", async () => {
    renderHost();
    await runProjectAction("omnigent.project.newSession", "newSession", { projectId: "p_host" });
    expect(mocks.navigate).toHaveBeenCalledWith("/?project=Hosted");
  });

  it("refuses rename, which needs the row's inline dialog", async () => {
    renderHost();
    await expect(
      runProjectAction("omnigent.project.rename", "rename", { projectId: "p_host" }),
    ).rejects.toThrow("omnigent.project.rename needs the project's row");
    expect(mocks.actions.openRename).not.toHaveBeenCalled();
  });

  it("refuses a project that isn't cached", async () => {
    renderHost();
    await expect(
      runProjectAction("omnigent.project.delete", "delete", { projectId: "p_missing" }),
    ).rejects.toThrow("omnigent.project.delete: the project is not loaded here");
    expect(mocks.actions.openDelete).not.toHaveBeenCalled();
  });

  it("runs and settles two calls made in one tick", async () => {
    renderHost();
    let outcomes: Promise<unknown[]> | undefined;
    act(() => {
      outcomes = Promise.all([
        runProjectAction("omnigent.project.openSettings", "openSettings", { projectId: "p_host" }),
        runProjectAction("omnigent.project.delete", "delete", { projectId: "p_host" }),
      ]);
    });
    await outcomes;
    expect(mocks.actions.openSettings).toHaveBeenCalledOnce();
    expect(mocks.actions.openDelete).toHaveBeenCalledOnce();
  });
});
