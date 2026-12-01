// @vitest-environment node
// `workbench.action.quickOpen` and `workbench.action.showCommands` ask the active mount's shell to
// open ⌘K (with Quick Open's query); `parseQuickAccess` reads the `>` prefix.

import { afterEach, describe, expect, it } from "vitest";

import { WorkspaceBridge } from "@/shell/workspaceBridge";
import { parseQuickAccess } from "@/shell/quickAccess";
import { useMountRequests } from "@/workbench/mountRequests";
import { registerRecoveryCommands, SHOW_COMMANDS_COMMAND } from "@/workbench/recoveryCommands";

import { QUICK_OPEN_COMMAND, registerBuiltInCommands } from "./builtinCommands";
import { CommandRegistry } from "./commands";
import { ContextKeyService } from "./contextKeys";

function setup() {
  const commands = new CommandRegistry();
  registerBuiltInCommands(commands, {
    contextKeys: new ContextKeyService(),
    workspace: new WorkspaceBridge(),
  });
  registerRecoveryCommands(commands);
  return commands;
}

afterEach(() => useMountRequests.setState({ request: null }));

describe("Quick Open commands", () => {
  it("are VS Code's ids", () => {
    expect(QUICK_OPEN_COMMAND).toBe("workbench.action.quickOpen");
    expect(SHOW_COMMANDS_COMMAND).toBe("workbench.action.showCommands");
  });

  it("quickOpen asks the active mount to open ⌘K with its query or none", async () => {
    const commands = setup();
    await commands.execute(QUICK_OPEN_COMMAND, [], () => {});
    const first = useMountRequests.getState().request;
    expect(first).toMatchObject({ mountId: "window", action: "quickOpen", query: "" });
    await commands.execute(QUICK_OPEN_COMMAND, [">"], () => {}, { extensionId: "acme.tools" });
    const second = useMountRequests.getState().request;
    expect(second).toMatchObject({ mountId: "window", action: "quickOpen", query: ">" });
    expect(second!.sequence).toBeGreaterThan(first!.sequence);
  });

  it.each([[42], ["x".repeat(257)], ["two\nlines"], ["bidi\u202Eoverride"]])(
    "quickOpen refuses %j",
    async (query) => {
      const commands = setup();
      await expect(commands.execute(QUICK_OPEN_COMMAND, [query], () => {})).rejects.toThrow(
        /short line of text/,
      );
      expect(useMountRequests.getState().request).toBeNull();
    },
  );

  it("showCommands asks the active mount for ⌘K (the shell adds `>` in command mode)", async () => {
    await setup().execute(SHOW_COMMANDS_COMMAND, [], () => {});
    expect(useMountRequests.getState().request).toMatchObject({
      mountId: "window",
      action: "showCommandPalette",
    });
  });
});

describe("parseQuickAccess", () => {
  it("leaves every query to the default list while the prefixes are off", () => {
    expect(parseQuickAccess(">theme", false)).toEqual({ mode: "default", text: ">theme" });
  });

  it("reads `>` as commands, the rest as the filter", () => {
    expect(parseQuickAccess(">", true)).toEqual({ mode: "commands", text: "" });
    expect(parseQuickAccess("> color theme", true)).toEqual({
      mode: "commands",
      text: "color theme",
    });
    expect(parseQuickAccess("theme >", true)).toEqual({ mode: "default", text: "theme >" });
    expect(parseQuickAccess(" >theme", true)).toEqual({ mode: "default", text: " >theme" });
  });
});
