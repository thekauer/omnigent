import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extensionFileDialogs } from "@/vscodeExtensions/fileDialog";
import { ExtensionFileDialog } from "./ExtensionPrompts";

const serveable = vi.hoisted(() => ({ value: true as boolean | undefined }));
const listing = vi.hoisted(() => ({
  entries: [] as {
    path: string;
    name: string;
    type: "file" | "directory";
    bytes: null;
    modified_at: null;
  }[],
}));

vi.mock("@/hooks/useWorkspaceChangedFiles", () => ({
  useWorkspaceServeable: () => serveable.value,
  useWorkspaceEnvironment: () => ({
    isLoading: false,
    data: { available: true, root: "/work/repo/", home: null, reachable: null },
  }),
}));
vi.mock("@/hooks/useMentionListings", () => ({
  useMentionListings: ({
    mention,
    entryFilter,
  }: {
    mention: { query: string };
    entryFilter?: (entry: unknown) => boolean;
  }) => ({
    mentionDir: "",
    mentionFilter: mention.query,
    mentionEntries: listing.entries.filter((entry) => entryFilter?.(entry) ?? true),
    sessionEntries: [],
    mentionListingPending: false,
  }),
}));
vi.mock("@/workbench/workbenchScope", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useWorkbenchScope: () => ({ id: "w" }),
}));
vi.mock("@/lib/routing", () => ({
  useHasRouting: () => false,
  useLocation: () => ({ pathname: "/" }),
}));

afterEach(() => {
  cleanup();
  extensionFileDialogs.reset();
});

describe("ExtensionFileDialog", () => {
  it("lists folders and the picked extension only, and resolves the absolute path of the file", async () => {
    serveable.value = true;
    listing.entries = [
      { path: "factory", name: "factory", type: "directory", bytes: null, modified_at: null },
      { path: "notes.md", name: "notes.md", type: "file", bytes: null, modified_at: null },
      { path: "plan.jsonl", name: "plan.jsonl", type: "file", bytes: null, modified_at: null },
    ];
    render(<ExtensionFileDialog />);
    const chosen = extensionFileDialogs.open({
      scopeId: "w",
      extensionId: "x",
      extensionName: "Dev",
      sessionId: "sess-1",
      title: "Link",
      extensions: ["jsonl"],
    });
    await screen.findByText("plan.jsonl");
    expect(screen.queryByText("notes.md")).toBeNull();
    fireEvent.click(screen.getByText("plan.jsonl"));
    await expect(chosen).resolves.toBe("/work/repo/plan.jsonl");
  });

  it("says so when the session's runner is offline", async () => {
    serveable.value = false;
    listing.entries = [];
    render(<ExtensionFileDialog />);
    void extensionFileDialogs.open({
      scopeId: "w",
      extensionId: "x",
      extensionName: "Dev",
      sessionId: "sess-1",
      title: undefined,
      extensions: undefined,
    });
    expect(await screen.findByText(/runner is offline/)).toBeTruthy();
  });
});
