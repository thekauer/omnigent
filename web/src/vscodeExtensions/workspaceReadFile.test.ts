// workspace.fs.readFile: the text of another session's file through the injected read (the
// Files tab's route in the app). Path and size checks, and the error codes a plugin sees.
import type * as omnigent from "omnigent";
import { describe, expect, it, vi } from "vitest";
import { RunnerOfflineError } from "@/hooks/useWorkspaceChangedFiles";
import { WorkspaceBridge } from "@/shell/workspaceBridge";
import { MAX_READ_FILE_BYTES, WorkspaceService } from "./workspaceService";

const file = (content: string, overrides: Record<string, unknown> = {}) => ({
  encoding: "utf-8",
  content,
  bytes: content.length,
  ...overrides,
});

async function rejectionOf(promise: Promise<unknown>): Promise<omnigent.FileSystemError | Error> {
  try {
    await promise;
  } catch (error) {
    return error as omnigent.FileSystemError;
  }
  throw new Error("expected a rejection");
}

describe("workspace.fs.readFile", () => {
  it("reads the text of a workspace-relative path in the named session", async () => {
    const reader = vi.fn(async () => file("{\"projects\":[]}"));
    const service = new WorkspaceService(new WorkspaceBridge(), undefined, reader);
    await expect(service.readFile("sess-2", "factory/state.json")).resolves.toBe('{"projects":[]}');
    expect(reader).toHaveBeenCalledWith("sess-2", "factory/state.json");
  });

  it("reads an absolute path on the session's host as well", async () => {
    const reader = vi.fn(async () => file("[]"));
    const service = new WorkspaceService(new WorkspaceBridge(), undefined, reader);
    await expect(service.readFile("sess-2", "/home/u/factory/tasks.json")).resolves.toBe("[]");
    expect(reader).toHaveBeenCalledWith("sess-2", "/home/u/factory/tasks.json");
  });

  it("refuses bad paths and session ids before reading", async () => {
    const reader = vi.fn(async () => file("x"));
    const service = new WorkspaceService(new WorkspaceBridge(), undefined, reader);
    await Promise.all(
      ["a/../b", "/x/../etc", "a\\b", "", "x\0y"].map((path) => expect(service.readFile("sess-2", path)).rejects.toThrow(TypeError)),
    );
    await expect(service.readFile("bad id!", "a.json")).rejects.toThrow(TypeError);
    await Promise.all(
      [".", "..", ""].map((id) => expect(service.readFile(id, "a.json")).rejects.toThrow(TypeError)),
    );
    expect(reader).not.toHaveBeenCalled();
  });

  it("rejects binary, truncated and oversized files as FileSystemError", async () => {
    const service = new WorkspaceService(new WorkspaceBridge(), undefined, async () => file("", { encoding: "base64" }));
    const binary = (await rejectionOf(service.readFile("s", "a.bin"))) as omnigent.FileSystemError;
    expect(binary.name).toBe("FileSystemError");
    expect(binary.code).toBe("Unavailable");
    const truncated = new WorkspaceService(new WorkspaceBridge(), undefined, async () => file("x", { truncated: true }));
    expect((await rejectionOf(truncated.readFile("s", "a.txt"))).name).toBe("FileSystemError");
    const big = new WorkspaceService(
      new WorkspaceBridge(),
      undefined,
      async () => file("x", { bytes: MAX_READ_FILE_BYTES + 1 }),
    );
    expect((await rejectionOf(big.readFile("s", "a.txt"))).name).toBe("FileSystemError");
  });

  it("reports an offline runner as RunnerOffline", async () => {
    const service = new WorkspaceService(new WorkspaceBridge(), undefined, async () => {
      throw new RunnerOfflineError();
    });
    const error = (await rejectionOf(service.readFile("s", "a.json"))) as omnigent.FileSystemError;
    expect(error.name).toBe("FileSystemError");
    expect(error.code).toBe("RunnerOffline");
  });
});
