import { describe, expect, it, vi } from "vitest";
import { CommandRegistry } from "@/vscodeExtensions/commands";
import { routeProductCommand } from "@/menus/productMenuRules";
import {
  HOST_TOAST_COMMANDS,
  hostToastAction,
  registerHostToastCommand,
  registerHostToastCommands,
  RETRY_RESUME_COMMAND,
  UNDO_UNPIN_COMMAND,
} from "./hostToastCommands";

describe("host toast commands", () => {
  it("lists the host's toast buttons as omnigent.toast.* commands", () => {
    expect(HOST_TOAST_COMMANDS).toEqual([
      "omnigent.toast.undoArchive",
      "omnigent.toast.viewArchived",
      "omnigent.toast.undoUnpin",
      "omnigent.toast.openClone",
      "omnigent.toast.retryResume",
    ]);
  });

  it("runs the handler a button's action names, with the arguments it was given", () => {
    const run = vi.fn();
    const stop = registerHostToastCommand(UNDO_UNPIN_COMMAND, run);
    const action = hostToastAction("Undo", UNDO_UNPIN_COMMAND, { sessionId: "s1" });
    expect(action.label).toBe("Undo");
    action.onClick();
    expect(run).toHaveBeenCalledWith({ sessionId: "s1" });
    stop();
    // A toast whose handler is gone does nothing.
    action.onClick();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("refuses to register a handler for a command that is not a host toast command", () => {
    expect(() => registerHostToastCommand("acme.toast.go", () => {})).toThrow(/not a host toast/);
  });

  it("registers each as a built-in command, run through the registry", async () => {
    const commands = new CommandRegistry();
    const run = vi.fn();
    const stop = registerHostToastCommand("omnigent.toast.openClone", run);
    const registered = registerHostToastCommands(commands);
    await commands.execute("omnigent.toast.openClone", [{ forkId: "f1" }], () => {});
    expect(run).toHaveBeenCalledWith({ forkId: "f1" });
    registered.dispose();
    stop();
    await expect(commands.execute("omnigent.toast.openClone", [], () => {})).rejects.toThrow();
  });

  it("is refused for an extension's call, and runs for the host's own", async () => {
    const commands = new CommandRegistry();
    const run = vi.fn();
    const stop = registerHostToastCommand(UNDO_UNPIN_COMMAND, run);
    const registered = registerHostToastCommands(commands);
    await expect(
      commands.execute(UNDO_UNPIN_COMMAND, [{ sessionId: "s1" }], () => {}, {
        extensionId: "acme.tools",
      }),
    ).rejects.toThrow(/host's own toasts only/);
    expect(run).not.toHaveBeenCalled();
    await commands.execute(UNDO_UNPIN_COMMAND, [{ sessionId: "s1" }], () => {});
    expect(run).toHaveBeenCalledWith({ sessionId: "s1" });
    registered.dispose();
    stop();
  });

  it("is refused for an extension's run when the product hides it", async () => {
    const commands = new CommandRegistry();
    const run = vi.fn();
    const stop = registerHostToastCommand(RETRY_RESUME_COMMAND, run);
    const registered = registerHostToastCommands(commands);
    commands.setGate((id) => routeProductCommand({ hiddenCommands: ["omnigent.toast.*"] }, id));
    await expect(
      commands.execute(RETRY_RESUME_COMMAND, [{ sessionId: "s1" }], () => {}, {
        extensionId: "acme.tools",
      }),
    ).rejects.toThrow(/hidden by the product/);
    expect(run).not.toHaveBeenCalled();
    registered.dispose();
    stop();
  });
});
