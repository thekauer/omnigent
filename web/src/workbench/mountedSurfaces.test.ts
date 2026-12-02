import { afterEach, describe, expect, it, vi } from "vitest";

import { MountedSurfaces } from "./mountedSurfaces";
import { offeredSessionAction, runSessionAction, setSessionActions } from "./sessionCommands";
import { setProjectActions, runProjectAction } from "./projectCommands";
import {
  activateWorkbenchScope,
  createWorkbenchScope,
  standaloneWorkbenchScope,
  type WorkbenchScope,
} from "./workbenchScope";

describe("MountedSurfaces", () => {
  it("offers each key's surfaces only to their own mount, newest first", () => {
    const surfaces = new MountedSurfaces<string>();
    const mountA = {};
    const mountB = {};
    surfaces.register("s1", mountA, () => "a-older");
    surfaces.register("s1", mountA, () => "a-newer");
    surfaces.register("s1", mountB, () => "b");

    expect(surfaces.offering("s1", mountA).map((current) => current())).toEqual([
      "a-newer",
      "a-older",
    ]);
    expect(surfaces.offering("s1", mountB).map((current) => current())).toEqual(["b"]);
    expect(surfaces.offering("s2", mountA)).toEqual([]);
  });

  it("removes a surface on its removal and drops empty keys", () => {
    const surfaces = new MountedSurfaces<string>();
    const mount = {};
    const remove = surfaces.register("s1", mount, () => "only");
    remove();
    expect(surfaces.offering("s1", mount)).toEqual([]);
  });
});

describe("command surfaces per mount", () => {
  const scopes: WorkbenchScope[] = [];
  const disposers: (() => void)[] = [];

  function embedScope(workbenchId: string): WorkbenchScope {
    const scope = createWorkbenchScope(`/embed-${workbenchId}`, workbenchId);
    scopes.push(scope);
    return scope;
  }

  afterEach(() => {
    for (const remove of disposers.splice(0)) remove();
    activateWorkbenchScope(standaloneWorkbenchScope);
  });

  it("a session run reaches only the surface of the mount it runs in", async () => {
    const mountA = embedScope("surface-a");
    const mountB = embedScope("surface-b");
    const pinInA = vi.fn();
    disposers.push(setSessionActions("shared", mountA, () => ({ pin: pinInA })));

    activateWorkbenchScope(mountB);
    expect(offeredSessionAction("shared", "pin")).toBeUndefined();
    await expect(
      runSessionAction("omnigent.session.pin", "pin", { sessionId: "shared" }),
    ).rejects.toThrow("the session is not open here");
    expect(pinInA).not.toHaveBeenCalled();

    activateWorkbenchScope(mountA);
    await runSessionAction("omnigent.session.pin", "pin", { sessionId: "shared" });
    expect(pinInA).toHaveBeenCalledTimes(1);
  });

  it("a project run reaches only the row of the mount it runs in", async () => {
    const mountA = embedScope("project-a");
    const mountB = embedScope("project-b");
    const newInA = vi.fn();
    disposers.push(setProjectActions("p1", mountA, () => ({ newSession: newInA })));

    activateWorkbenchScope(mountB);
    await expect(
      runProjectAction("omnigent.project.newSession", "newSession", { projectId: "p1" }),
    ).rejects.toThrow();
    expect(newInA).not.toHaveBeenCalled();
  });
});
