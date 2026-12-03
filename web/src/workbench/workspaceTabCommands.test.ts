import { afterEach, describe, expect, it, vi } from "vitest";

import { CommandRegistry } from "@/vscodeExtensions/commands";
import { standaloneWorkbenchScope } from "@/workbench/workbenchScope";
import {
  registerWorkspaceTabCommands,
  runWorkspaceTabCommand,
  setWorkspaceTabMenu,
  workspaceTabIdArg,
} from "./workspaceTabCommands";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("workspaceTabIdArg", () => {
  it("reads { tabId }", () => {
    expect(workspaceTabIdArg("omnigent.workspace.close", { tabId: "t1" })).toBe("t1");
  });

  it.each([[undefined], [{}], [{ tabId: "" }], [{ tabId: 7 }]])("refuses %o", (args) => {
    expect(() => workspaceTabIdArg("omnigent.workspace.close", args)).toThrow(TypeError);
  });
});

describe("runWorkspaceTabCommand", () => {
  it("runs the row the tab's open menu offers", () => {
    const onSelect = vi.fn();
    const remove = setWorkspaceTabMenu("t1", standaloneWorkbenchScope, () => [
      { id: "close", disabled: false, onSelect },
    ]);
    try {
      runWorkspaceTabCommand("omnigent.workspace.close", "close", { tabId: "t1" });
      expect(onSelect).toHaveBeenCalledOnce();
    } finally {
      remove();
    }
  });

  it("refuses a row that is disabled now", () => {
    const onSelect = vi.fn();
    const remove = setWorkspaceTabMenu("t1", standaloneWorkbenchScope, () => [
      { id: "move-left", disabled: true, onSelect },
    ]);
    try {
      expect(() =>
        runWorkspaceTabCommand("omnigent.workspace.moveLeft", "moveLeft", { tabId: "t1" }),
      ).toThrow(/can't do this now/);
      expect(onSelect).not.toHaveBeenCalled();
    } finally {
      remove();
    }
  });

  it("refuses a tab whose menu is closed, and a row it doesn't offer", () => {
    expect(() =>
      runWorkspaceTabCommand("omnigent.workspace.reopen", "reopen", { tabId: "t9" }),
    ).toThrow(/not open here/);
    const remove = setWorkspaceTabMenu("t2", standaloneWorkbenchScope, () => [
      { id: "close", disabled: false, onSelect: () => {} },
    ]);
    try {
      expect(() =>
        runWorkspaceTabCommand("omnigent.workspace.reopen", "reopen", { tabId: "t2" }),
      ).toThrow(/not open here/);
    } finally {
      remove();
    }
  });

  it("registers each tab command as a built-in", () => {
    const commands = new CommandRegistry();
    const disposable = registerWorkspaceTabCommands(commands);
    expect(commands.has("omnigent.workspace.togglePin")).toBe(true);
    expect(commands.has("omnigent.workspace.reopen")).toBe(true);
    disposable.dispose();
  });
});
