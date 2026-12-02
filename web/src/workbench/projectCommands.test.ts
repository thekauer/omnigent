import { describe, expect, it, vi, afterEach } from "vitest";

import { standaloneWorkbenchScope } from "@/workbench/workbenchScope";
import projectsManifest from "@/builtinExtensions/omnigent.projects/package.json";
import { MenuRegistry } from "@/menus/menuRegistry";
import { contributedPaletteCommands } from "@/menus/paletteContributions";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { CommandRegistry } from "@/vscodeExtensions/commands";

import {
  PROJECT_ACTION_NAMES,
  projectCommandId,
  projectIdArg,
  registerProjectCommands,
  runProjectAction,
  setProjectActions,
  setProjectCommandHost,
  SURFACE_ONLY_PROJECT_ACTIONS,
} from "./projectCommands";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("projectIdArg", () => {
  it("reads the project id from { projectId }", () => {
    expect(projectIdArg("omnigent.project.delete", Object.freeze({ projectId: "p1" }))).toBe("p1");
  });

  it.each([
    ["no args", undefined],
    ["a string", "p1"],
    ["an array", ["p1"]],
    ["an empty id", { projectId: "" }],
    ["a non-string id", { projectId: 7 }],
    ["a null id", { projectId: null }],
    ["an over-long id", { projectId: "x".repeat(501) }],
  ])("refuses %s", (_label, args) => {
    expect(() => projectIdArg("omnigent.project.delete", args)).toThrow(
      "omnigent.project.delete needs { projectId }",
    );
  });
});

describe("runProjectAction", () => {
  it("runs the action the project's newest row offers", async () => {
    const older = vi.fn();
    const newer = vi.fn();
    const removeOlder = setProjectActions("p1", standaloneWorkbenchScope, () => ({
      newSession: older,
    }));
    const removeNewer = setProjectActions("p1", standaloneWorkbenchScope, () => ({
      newSession: newer,
    }));
    await runProjectAction("omnigent.project.newSession", "newSession", { projectId: "p1" });
    expect(newer).toHaveBeenCalledOnce();
    expect(older).not.toHaveBeenCalled();
    removeNewer();
    await runProjectAction("omnigent.project.newSession", "newSession", { projectId: "p1" });
    expect(older).toHaveBeenCalledOnce();
    removeOlder();
  });

  it("hands an action the mounted row doesn't offer to the host", async () => {
    const host = vi.fn(() => Promise.resolve());
    const removeHost = setProjectCommandHost(standaloneWorkbenchScope, host);
    const remove = setProjectActions("p2", standaloneWorkbenchScope, () => ({
      newSession: vi.fn(),
    }));
    await runProjectAction("omnigent.project.delete", "delete", { projectId: "p2" });
    expect(host).toHaveBeenCalledWith("p2", "delete");
    remove();
    removeHost();
  });

  it("runs the newest row that offers the action, falling through to older rows", async () => {
    const older = vi.fn();
    const removeOlder = setProjectActions("p3", standaloneWorkbenchScope, () => ({
      openSettings: older,
    }));
    const newest = vi.fn();
    const removeNewest = setProjectActions("p3", standaloneWorkbenchScope, () => ({
      newSession: newest,
    }));
    await runProjectAction("omnigent.project.openSettings", "openSettings", { projectId: "p3" });
    expect(older).toHaveBeenCalledTimes(1);
    removeNewest();
    removeOlder();
  });

  it("hands a project no row has mounted to the host", async () => {
    const host = vi.fn(() => Promise.resolve());
    const removeHost = setProjectCommandHost(standaloneWorkbenchScope, host);
    await runProjectAction("omnigent.project.openSettings", "openSettings", { projectId: "p3" });
    expect(host).toHaveBeenCalledWith("p3", "openSettings");
    removeHost();
  });

  it("refuses when neither a row nor a host is there", async () => {
    await expect(
      runProjectAction("omnigent.project.delete", "delete", { projectId: "p4" }),
    ).rejects.toThrow("omnigent.project.delete: the project is not open here");
  });

  it("treats rename as surface-only", () => {
    expect(SURFACE_ONLY_PROJECT_ACTIONS.has("rename")).toBe(true);
    expect(SURFACE_ONLY_PROJECT_ACTIONS.has("delete")).toBe(false);
  });
});

describe("palette rows", () => {
  it("adds no Command Palette rows for the project commands, the built-in menu included", () => {
    const commands = new CommandRegistry();
    const removal = registerProjectCommands(commands);
    const { contributions } = parseContributions(
      "omnigent.projects",
      projectsManifest.contributes,
      {
        builtIn: true,
      },
    );
    const menus = new MenuRegistry();
    menus.addExtension("omnigent.projects", contributions, { builtIn: true });
    const rows = contributedPaletteCommands(
      menus,
      () => undefined,
      undefined,
      () => true,
    );
    for (const action of PROJECT_ACTION_NAMES) {
      expect(rows.some((row) => row.command === projectCommandId(action))).toBe(false);
    }
    removal.dispose();
  });

  it("declares every project command in the projects manifest with its args", () => {
    const declared = new Map(
      (
        projectsManifest.contributes.commands as {
          command: string;
          "omnigent.requiresArgs"?: boolean;
        }[]
      ).map((entry) => [entry.command, entry["omnigent.requiresArgs"] === true]),
    );
    for (const action of PROJECT_ACTION_NAMES) {
      expect(declared.get(projectCommandId(action))).toBe(true);
    }
  });
});

describe("the project command hosts, per mount", () => {
  it("runs an action in the mount it is run in, and only there", async () => {
    const mountA = {};
    const mountB = {};
    const hostA = vi.fn(async () => {});
    const hostB = vi.fn(async () => {});
    const removeA = setProjectCommandHost(mountA, hostA);
    const removeB = setProjectCommandHost(mountB, hostB);
    await runProjectAction("omnigent.project.delete", "delete", { projectId: "p1" }, mountB);
    expect(hostB).toHaveBeenCalledWith("p1", "delete");
    expect(hostA).not.toHaveBeenCalled();
    removeA();
    removeB();
  });

  it("refuses in a mount with no host, even when another mount has one", async () => {
    const hostA = vi.fn(async () => {});
    const removeA = setProjectCommandHost({}, hostA);
    await expect(
      runProjectAction("omnigent.project.delete", "delete", { projectId: "p1" }, {}),
    ).rejects.toThrow("omnigent.project.delete: the project is not open here");
    expect(hostA).not.toHaveBeenCalled();
    removeA();
  });
});
