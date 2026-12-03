import { describe, expect, it, vi } from "vitest";

import { CommandRegistry } from "@/vscodeExtensions/commands";
import { standaloneWorkbenchScope } from "@/workbench/workbenchScope";
import {
  registerRowCommands,
  rowCommandFamily,
  rowCommandId,
  rowIdArg,
  runRowCommand,
  setRowActions,
} from "./rowCommands";

const FAMILY = rowCommandFamily("omnigent.thing.", "thingId", ["open", "delete"] as const);

describe("rowIdArg", () => {
  it("reads the family's id argument", () => {
    expect(rowIdArg("omnigent.thing.open", "thingId", { thingId: "t1" })).toBe("t1");
  });

  it.each([[undefined], [{}], [{ thingId: "" }], [{ thingId: 7 }], [{ other: "t1" }]])(
    "refuses %o",
    (args) => {
      expect(() => rowIdArg("omnigent.thing.open", "thingId", args)).toThrow(TypeError);
    },
  );
});

describe("runRowCommand", () => {
  it("runs the action the open row offers for its id", async () => {
    const open = vi.fn();
    const remove = setRowActions(FAMILY, "t1", standaloneWorkbenchScope, () => ({ open }));
    try {
      await runRowCommand(FAMILY, "open", { thingId: "t1" });
      expect(open).toHaveBeenCalledOnce();
    } finally {
      remove();
    }
  });

  it("refuses an action the row does not offer now", async () => {
    const remove = setRowActions(FAMILY, "t1", standaloneWorkbenchScope, () => ({}));
    try {
      await expect(runRowCommand(FAMILY, "delete", { thingId: "t1" })).rejects.toThrow(
        /not open here, or doesn't offer it now/,
      );
    } finally {
      remove();
    }
  });

  it("refuses a row id with no open row", async () => {
    await expect(runRowCommand(FAMILY, "open", { thingId: "missing" })).rejects.toThrow(
      /not open here/,
    );
  });

  it("runs the newest open row that offers the action", async () => {
    const older = vi.fn();
    const newer = vi.fn();
    const removeOlder = setRowActions(FAMILY, "t1", standaloneWorkbenchScope, () => ({
      open: older,
    }));
    const removeNewer = setRowActions(FAMILY, "t1", standaloneWorkbenchScope, () => ({
      open: newer,
    }));
    try {
      await runRowCommand(FAMILY, "open", { thingId: "t1" });
      expect(newer).toHaveBeenCalledOnce();
      expect(older).not.toHaveBeenCalled();
    } finally {
      removeNewer();
      removeOlder();
    }
  });

  it("refuses an id argument that is missing", async () => {
    await expect(runRowCommand(FAMILY, "open", {})).rejects.toThrow(TypeError);
  });
});

describe("registerRowCommands", () => {
  it("registers each action as a built-in command with the family's prefix", async () => {
    const commands = new CommandRegistry();
    const disposable = registerRowCommands(commands, FAMILY);
    try {
      expect(rowCommandId(FAMILY, "delete")).toBe("omnigent.thing.delete");
      const open = vi.fn();
      const remove = setRowActions(FAMILY, "t1", standaloneWorkbenchScope, () => ({ open }));
      try {
        await commands.execute("omnigent.thing.open", [{ thingId: "t1" }], () => {});
        expect(open).toHaveBeenCalledOnce();
      } finally {
        remove();
      }
    } finally {
      disposable.dispose();
    }
  });
});
