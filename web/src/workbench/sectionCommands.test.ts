// The Projects section commands (menus plan MN5): they run what the newest mounted header offers
// and refuse the rest, so a command never acts on a header that isn't drawn.
import { standaloneWorkbenchScope } from "@/workbench/workbenchScope";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CommandRegistry } from "@/vscodeExtensions/commands";

import {
  registerSectionCommands,
  runSectionAction,
  sectionCommandId,
  setSectionActions,
  sortOrderArg,
} from "./sectionCommands";

const disposers: (() => void)[] = [];
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
});

describe("section command ids", () => {
  it("are the omnigent.project.* names the menu entries use", () => {
    expect(sectionCommandId("sortBy")).toBe("omnigent.project.sortBy");
    expect(sectionCommandId("expandAll")).toBe("omnigent.project.expandAll");
    expect(sectionCommandId("collapseAll")).toBe("omnigent.project.collapseAll");
    expect(sectionCommandId("selectSessions")).toBe("omnigent.project.selectSessions");
    expect(sectionCommandId("newProject")).toBe("omnigent.project.newProject");
  });
});

describe("sortOrderArg", () => {
  it("accepts the two orders", () => {
    expect(sortOrderArg("c", { order: "manual" })).toBe("manual");
    expect(sortOrderArg("c", { order: "alphabetical" })).toBe("alphabetical");
  });

  it("refuses anything else", () => {
    expect(() => sortOrderArg("c", undefined)).toThrow(TypeError);
    expect(() => sortOrderArg("c", { order: "newest" })).toThrow(TypeError);
    expect(() => sortOrderArg("c", ["manual"])).toThrow(TypeError);
  });
});

describe("runSectionAction", () => {
  it("refuses while no Projects header is mounted", async () => {
    await expect(runSectionAction("omnigent.project.expandAll", "expandAll", {})).rejects.toThrow(
      "not shown here",
    );
  });

  it("runs the offered action of the newest mounted header", async () => {
    const older = vi.fn();
    const newer = vi.fn();
    disposers.push(setSectionActions(standaloneWorkbenchScope, () => ({ expandAll: older })));
    disposers.push(setSectionActions(standaloneWorkbenchScope, () => ({ expandAll: newer })));
    await runSectionAction("omnigent.project.expandAll", "expandAll", {});
    expect(newer).toHaveBeenCalledTimes(1);
    expect(older).not.toHaveBeenCalled();
  });

  it("falls through a newer header that doesn't offer the action to an older one", async () => {
    const older = vi.fn();
    disposers.push(setSectionActions(standaloneWorkbenchScope, () => ({ collapseAll: older })));
    disposers.push(setSectionActions(standaloneWorkbenchScope, () => ({ expandAll: vi.fn() })));
    await runSectionAction("omnigent.project.collapseAll", "collapseAll", {});
    expect(older).toHaveBeenCalledTimes(1);
  });

  it("refuses an action the header doesn't offer now", async () => {
    disposers.push(setSectionActions(standaloneWorkbenchScope, () => ({})));
    await expect(
      runSectionAction("omnigent.project.collapseAll", "collapseAll", {}),
    ).rejects.toThrow("not offered here");
  });

  it("passes the sort order to the header's sort", async () => {
    const sortBy = vi.fn();
    disposers.push(setSectionActions(standaloneWorkbenchScope, () => ({ sortBy })));
    await runSectionAction("omnigent.project.sortBy", "sortBy", { order: "manual" });
    expect(sortBy).toHaveBeenCalledWith("manual");
  });

  it("stops offering an action once its header unmounts", async () => {
    const expandAll = vi.fn();
    const remove = setSectionActions(standaloneWorkbenchScope, () => ({ expandAll }));
    remove();
    await expect(runSectionAction("omnigent.project.expandAll", "expandAll", {})).rejects.toThrow(
      "not shown here",
    );
  });
});

describe("registerSectionCommands", () => {
  it("registers the five built-in commands", () => {
    const commands = new CommandRegistry();
    const registration = registerSectionCommands(commands);
    disposers.push(() => registration.dispose());
    for (const id of [
      "omnigent.project.sortBy",
      "omnigent.project.expandAll",
      "omnigent.project.collapseAll",
      "omnigent.project.selectSessions",
      "omnigent.project.newProject",
    ]) {
      expect(commands.has(id)).toBe(true);
    }
  });
});
