import { describe, expect, it, vi } from "vitest";
import { registerBuiltInCommands, SET_CONTEXT_COMMAND } from "./builtinCommands";
import { CommandRegistry } from "./commands";
import { ContextKeyService, contextKeyWriteProblem } from "./contextKeys";
import { WorkspaceBridge } from "@/shell/workspaceBridge";

describe("context key ownership (menus plan rule 9)", () => {
  it("lets an extension write only keys under its own id that the host doesn't set", () => {
    expect(contextKeyWriteProblem("acme.tools", "acme.tools.on", [], false)).toBeUndefined();
    expect(contextKeyWriteProblem("acme.tools", "other.ext.on", [], false)).toMatch(/own id/);
    expect(contextKeyWriteProblem("acme.tools", "acme.toolsx", [], false)).toMatch(/own id/);
    expect(contextKeyWriteProblem("acme.tools", "acme.tools.on", [], true)).toMatch(/host sets it/);
    expect(contextKeyWriteProblem("config.foo", "config.foo.bar", [], false)).toMatch(
      /host sets it/,
    );
    expect(
      contextKeyWriteProblem("acme.tools", "acme.tools.admin.on", ["acme.tools.admin"], false),
    ).toMatch(/acme.tools.admin's id/);
  });

  it("refuses host and other extensions' keys from setContext, leaving them as they were", async () => {
    const commands = new CommandRegistry();
    const contextKeys = new ContextKeyService();
    contextKeys.setExtensionIds(() => ["acme.tools", "other.ext"]);
    const registration = registerBuiltInCommands(commands, {
      contextKeys,
      workspace: new WorkspaceBridge(),
    });
    contextKeys.setHost("config.workbench.sideBar.location", "left");
    contextKeys.setHost("omnigent.session.hasWorkspace", true);
    contextKeys.set("other.ext.on", true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const asTools = (key: string, value: unknown) =>
      commands.execute(SET_CONTEXT_COMMAND, [key, value], () => {}, { extensionId: "acme.tools" });
    try {
      const keys = [
        "config.workbench.sideBar.location",
        "omnigent.session.hasWorkspace",
        "view.omnigent.files.visible",
        "other.ext.on",
      ];
      await Promise.all(
        keys.flatMap((key) => [
          expect(asTools(key, undefined)).rejects.toThrow(key),
          expect(asTools(key, "taken")).rejects.toThrow(/is not acme.tools's/),
        ]),
      );
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("setContext refused"));
    } finally {
      warn.mockRestore();
    }
    expect(contextKeys.get("config.workbench.sideBar.location")).toBe("left");
    expect(contextKeys.get("omnigent.session.hasWorkspace")).toBe(true);
    expect(contextKeys.get("other.ext.on")).toBe(true);
    await asTools("acme.tools.ready", true);
    expect(contextKeys.get("acme.tools.ready")).toBe(true);
    // Arguments cross as JSON: `undefined` arrives as null.
    await asTools("acme.tools.ready", undefined);
    expect(contextKeys.get("acme.tools.ready")).toBeNull();
    registration.dispose();
  });

  it("lets built-ins write their own keys, compares ids case-insensitively, and fails closed", () => {
    expect(
      contextKeyWriteProblem("omnigent.files", "omnigent.files.hasHiddenFiles", [], false),
    ).toBeUndefined();
    expect(
      contextKeyWriteProblem("omnigent", "omnigent.signedIn", ["omnigent.files"], false),
    ).toMatch(/host sets it/);
    expect(contextKeyWriteProblem("acme", "acme.tools.x", ["acme.Tools"], false)).toMatch(
      /acme.Tools's id/,
    );
    expect(contextKeyWriteProblem("Acme.Tools", "acme.tools.on", [], false)).toBeUndefined();
    // No registry of the loaded extensions: no extension writes at all.
    const bare = new ContextKeyService();
    expect(() => bare.setForExtension("acme.tools", "acme.tools.on", true)).toThrow(
      /no extension registry/,
    );
    expect(bare.get("acme.tools.on")).toBeUndefined();
  });

  it("refuses setContext from the shell's bridge and from a caller without an id", async () => {
    const commands = new CommandRegistry();
    const contextKeys = new ContextKeyService();
    contextKeys.setExtensionIds(() => []);
    registerBuiltInCommands(commands, { contextKeys, workspace: new WorkspaceBridge() });
    await expect(
      commands.executeBuiltIn(SET_CONTEXT_COMMAND, ["omnigent.x", true]),
    ).rejects.toThrow(/bridge/);
    await expect(
      commands.execute(SET_CONTEXT_COMMAND, ["acme.tools.on", true], () => {}, {
        extensionId: "",
      }),
    ).rejects.toThrow(/unknown caller/);
    expect(contextKeys.get("omnigent.x")).toBeUndefined();
  });

  it("never lets setContext overwrite or delete a host key (layout keys among them)", async () => {
    const commands = new CommandRegistry();
    const contextKeys = new ContextKeyService();
    contextKeys.setExtensionIds(() => ["acme.tools"]);
    registerBuiltInCommands(commands, { contextKeys, workspace: new WorkspaceBridge() });
    contextKeys.setHost("omnigent.layoutWidth", "desktop");
    contextKeys.setHost("sideBarFocus", true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const run = (key: string, value: unknown, extensionId?: string) =>
        commands.execute(
          SET_CONTEXT_COMMAND,
          [key, value],
          () => {},
          extensionId === undefined ? undefined : { extensionId },
        );
      await expect(run("omnigent.layoutWidth", "phone", "acme.tools")).rejects.toThrow(
        /omnigent.layoutWidth/,
      );
      await expect(run("sideBarFocus", undefined, "acme.tools")).rejects.toThrow(/sideBarFocus/);
      // Not through a call for no extension either: host keys are written with setHost.
      await expect(run("omnigent.layoutWidth", "phone")).rejects.toThrow(/set by the host/);
      expect(() => contextKeys.set("sideBarFocus", undefined)).toThrow(/set by the host/);
    } finally {
      warn.mockRestore();
    }
    expect(contextKeys.get("omnigent.layoutWidth")).toBe("desktop");
    expect(contextKeys.get("sideBarFocus")).toBe(true);
  });

  it("passes the caller only to handlers that ask for it", async () => {
    const commands = new CommandRegistry();
    const plain = vi.fn();
    const withCaller = vi.fn();
    commands.register("acme.tools", "acme.tools.plain", plain);
    commands.register("omnigent", "omnigent.withCaller", withCaller, {
      builtIn: true,
      receivesCaller: true,
    });
    await commands.execute("acme.tools.plain", [1], () => {}, { extensionId: "acme.tools" });
    await commands.execute("omnigent.withCaller", [1], () => {}, { extensionId: "acme.tools" });
    await commands.execute("omnigent.withCaller", [2], () => {});
    expect(plain).toHaveBeenCalledWith(1);
    expect(withCaller.mock.calls).toEqual([
      [{ extensionId: "acme.tools" }, 1],
      [undefined, 2],
    ]);
  });
});

describe("context keys under declared extension ids (menus plan rule 9)", () => {
  it("refuses a shorter id's key under a longer id the registry lists before it loads", () => {
    const keys = new ContextKeyService();
    keys.setExtensionIds(() => ["acme.x", "acme.x.y"]);
    expect(() => keys.setForExtension("acme.x", "acme.x.y.flag", true)).toThrow(
      /under acme\.x\.y's id/,
    );
    expect(() => keys.setForExtension("acme.x.y", "acme.x.y.flag", true)).not.toThrow();
  });
});
