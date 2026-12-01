// The recovery items' commands (menus plan, "Validation 1 rules"): built-in commands that ask the
// mount that runs them to open its Settings or its Command Palette.
import { beforeEach, describe, expect, it } from "vitest";
import { CommandRegistry } from "@/vscodeExtensions/commands";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import { activeWorkbenchScope } from "./workbenchScope";
import { useMountRequests } from "./mountRequests";
import {
  OPEN_SETTINGS_COMMAND,
  registerRecoveryCommands,
  SHOW_COMMANDS_COMMAND,
} from "./recoveryCommands";

beforeEach(() => useMountRequests.setState({ request: null }));

describe("the recovery commands", () => {
  it("are built-in commands that ask the active mount for Settings and the Command Palette", async () => {
    const commands = new CommandRegistry();
    const registration = registerRecoveryCommands(commands);
    expect(commands.isBuiltIn(OPEN_SETTINGS_COMMAND)).toBe(true);
    expect(commands.isBuiltIn(SHOW_COMMANDS_COMMAND)).toBe(true);
    expect(OPEN_SETTINGS_COMMAND.startsWith(BUILT_IN_COMMAND_OWNER)).toBe(true);

    await commands.execute(OPEN_SETTINGS_COMMAND, [], () => {});
    const settings = useMountRequests.getState().request;
    expect(settings).toMatchObject({ mountId: activeWorkbenchScope().id, action: "openSettings" });

    await commands.execute(SHOW_COMMANDS_COMMAND, [], () => {});
    const palette = useMountRequests.getState().request;
    expect(palette).toMatchObject({
      mountId: activeWorkbenchScope().id,
      action: "showCommandPalette",
    });
    expect(palette!.sequence).toBeGreaterThan(settings!.sequence);

    registration.dispose();
    expect(commands.isBuiltIn(OPEN_SETTINGS_COMMAND)).toBe(false);
  });
});
