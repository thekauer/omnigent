import { afterEach, describe, expect, it, vi } from "vitest";

import { CommandRegistry } from "@/vscodeExtensions/commands";
import {
  HOST_CONFIRMATION_COOLDOWN_MS,
  resetHostConfirmationsForTests,
  setHostConfirmation,
} from "@/workbench/hostConfirmation";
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

describe("confirmed row actions (rule 10)", () => {
  const CONFIRMED = rowCommandFamily("omnigent.item.", "itemId", ["open", "delete"] as const, {
    delete: (label, detail) => ({
      title: "Delete item?",
      description: `“${label}” (${detail ?? "none"}) will be deleted.`,
      confirmLabel: "Delete",
      destructive: true,
    }),
  });
  const THIRD_PARTY = { extensionId: "acme.rows" };
  afterEach(() => {
    resetHostConfirmationsForTests();
    vi.useRealTimers();
  });

  function withRow(remove: () => void, run: () => Promise<void>) {
    return run().finally(remove);
  }

  it("asks the mount's dialog for a third party's run, and runs once confirmed", async () => {
    const deleteRow = vi.fn();
    const removeRow = setRowActions(
      CONFIRMED,
      "i1",
      standaloneWorkbenchScope,
      () => ({ delete: deleteRow }),
      () => ({ label: "Report", details: { delete: "draft" } }),
    );
    const open = vi.fn(async () => true);
    const removeDialog = setHostConfirmation(standaloneWorkbenchScope, () => open);
    await withRow(
      () => {
        removeRow();
        removeDialog();
      },
      async () => {
        await runRowCommand(
          CONFIRMED,
          "delete",
          { itemId: "i1" },
          standaloneWorkbenchScope,
          THIRD_PARTY,
        );
        expect(open).toHaveBeenCalledWith({
          title: "Delete item?",
          description: "“Report” (draft) will be deleted.",
          confirmLabel: "Delete",
          destructive: true,
          extensionId: "acme.rows",
        });
        expect(deleteRow).toHaveBeenCalledOnce();
      },
    );
  });

  it("refuses a third party's run the user cancels, or with no dialog in the mount", async () => {
    const deleteRow = vi.fn();
    const removeRow = setRowActions(CONFIRMED, "i1", standaloneWorkbenchScope, () => ({
      delete: deleteRow,
    }));
    try {
      await expect(
        runRowCommand(CONFIRMED, "delete", { itemId: "i1" }, standaloneWorkbenchScope, THIRD_PARTY),
      ).rejects.toThrow(/no confirmation is available/);
      const removeDialog = setHostConfirmation(standaloneWorkbenchScope, () => async () => false);
      try {
        await expect(
          runRowCommand(
            CONFIRMED,
            "delete",
            { itemId: "i1" },
            standaloneWorkbenchScope,
            THIRD_PARTY,
          ),
        ).rejects.toThrow(/cancelled/);
      } finally {
        removeDialog();
      }
      expect(deleteRow).not.toHaveBeenCalled();
    } finally {
      removeRow();
    }
  });

  it("runs the host's own and a built-in extension's runs without asking, as before", async () => {
    const deleteRow = vi.fn();
    const open = vi.fn(async () => true);
    const removeRow = setRowActions(CONFIRMED, "i1", standaloneWorkbenchScope, () => ({
      delete: deleteRow,
    }));
    const removeDialog = setHostConfirmation(standaloneWorkbenchScope, () => open);
    try {
      await runRowCommand(CONFIRMED, "delete", { itemId: "i1" }, standaloneWorkbenchScope);
      await runRowCommand(CONFIRMED, "delete", { itemId: "i1" }, standaloneWorkbenchScope, {
        extensionId: "omnigent.automations",
      });
      expect(deleteRow).toHaveBeenCalledTimes(2);
      expect(open).not.toHaveBeenCalled();
    } finally {
      removeDialog();
      removeRow();
    }
  });

  it("refuses when the row stops offering the action while the dialog is open", async () => {
    let offered = true;
    const deleteRow = vi.fn();
    const removeRow = setRowActions(CONFIRMED, "i1", standaloneWorkbenchScope, () =>
      offered ? { delete: deleteRow } : {},
    );
    const removeDialog = setHostConfirmation(standaloneWorkbenchScope, () => async () => {
      offered = false;
      return true;
    });
    try {
      await expect(
        runRowCommand(CONFIRMED, "delete", { itemId: "i1" }, standaloneWorkbenchScope, THIRD_PARTY),
      ).rejects.toThrow(/doesn't offer it now/);
      expect(deleteRow).not.toHaveBeenCalled();
    } finally {
      removeDialog();
      removeRow();
    }
  });

  it("passes an extension's caller through the registry", async () => {
    const commands = new CommandRegistry();
    const disposable = registerRowCommands(commands, CONFIRMED);
    const deleteRow = vi.fn();
    const removeRow = setRowActions(CONFIRMED, "i1", standaloneWorkbenchScope, () => ({
      delete: deleteRow,
    }));
    try {
      await expect(
        commands.execute("omnigent.item.delete", [{ itemId: "i1" }], () => {}, THIRD_PARTY),
      ).rejects.toThrow(/no confirmation is available/);
      await commands.execute("omnigent.item.delete", [{ itemId: "i1" }], () => {});
      expect(deleteRow).toHaveBeenCalledOnce();
    } finally {
      removeRow();
      disposable.dispose();
    }
  });

  it("refuses when the confirmed detail changed while the dialog was open", async () => {
    let paused = false;
    const toggle = vi.fn();
    const removeRow = setRowActions(
      CONFIRMED,
      "i1",
      standaloneWorkbenchScope,
      () => ({ delete: toggle }),
      () => ({ label: "Report", details: { delete: paused ? "resume" : "pause" } }),
    );
    const removeDialog = setHostConfirmation(standaloneWorkbenchScope, () => async () => {
      paused = true;
      return true;
    });
    try {
      await expect(
        runRowCommand(CONFIRMED, "delete", { itemId: "i1" }, standaloneWorkbenchScope, THIRD_PARTY),
      ).rejects.toThrow(/changed while it was being confirmed/);
      expect(toggle).not.toHaveBeenCalled();
    } finally {
      removeDialog();
      removeRow();
    }
  });

  it("refuses the extension's requests for a while after the user cancels one", async () => {
    vi.useFakeTimers();
    const open = vi.fn(async () => false);
    const removeRow = setRowActions(CONFIRMED, "i1", standaloneWorkbenchScope, () => ({
      delete: vi.fn(),
    }));
    const removeDialog = setHostConfirmation(standaloneWorkbenchScope, () => open);
    const run = (caller: { extensionId: string }) =>
      runRowCommand(CONFIRMED, "delete", { itemId: "i1" }, standaloneWorkbenchScope, caller);
    try {
      await expect(run(THIRD_PARTY)).rejects.toThrow(/cancelled it/);
      await expect(run({ extensionId: "ACME.rows" })).rejects.toThrow(/just cancelled/);
      // Another extension still asks.
      await expect(run({ extensionId: "acme.other" })).rejects.toThrow(/cancelled it/);
      expect(open).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(HOST_CONFIRMATION_COOLDOWN_MS + 1);
      await expect(run(THIRD_PARTY)).rejects.toThrow(/cancelled it/);
      expect(open).toHaveBeenCalledTimes(3);
    } finally {
      removeDialog();
      removeRow();
    }
  });
});
