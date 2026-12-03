import { describe, expect, it, vi } from "vitest";

import { standaloneWorkbenchScope } from "@/workbench/workbenchScope";
import {
  runAccountAction,
  runSwitchServer,
  serverUrlArg,
  setAccountActions,
  SWITCH_SERVER_COMMAND,
} from "./accountCommands";

describe("serverUrlArg", () => {
  it("reads { url }", () => {
    expect(serverUrlArg({ url: "https://a.example.test" })).toBe("https://a.example.test");
  });

  it.each([[undefined], [{}], [{ url: "" }], [{ url: 3 }], [["https://a.example.test"]]])(
    "refuses %o",
    (args) => {
      expect(() => serverUrlArg(args)).toThrow(TypeError);
    },
  );
});

describe("runSwitchServer", () => {
  it("switches to a server the open account menu lists", async () => {
    const switchServer = vi.fn();
    const remove = setAccountActions(standaloneWorkbenchScope, () => ({
      servers: ["https://a.example.test"],
      switchServer,
    }));
    try {
      await runSwitchServer({ url: "https://a.example.test" }, standaloneWorkbenchScope);
      expect(switchServer).toHaveBeenCalledWith("https://a.example.test");
    } finally {
      remove();
    }
  });

  it("refuses a server the menu does not list", async () => {
    const switchServer = vi.fn();
    const remove = setAccountActions(standaloneWorkbenchScope, () => ({
      servers: ["https://a.example.test"],
      switchServer,
    }));
    try {
      await expect(
        runSwitchServer({ url: "https://b.example.test" }, standaloneWorkbenchScope),
      ).rejects.toThrow(new RegExp(`${SWITCH_SERVER_COMMAND}: the server is not listed`));
      expect(switchServer).not.toHaveBeenCalled();
    } finally {
      remove();
    }
  });

  it("refuses with no account menu open", async () => {
    await expect(
      runSwitchServer({ url: "https://a.example.test" }, standaloneWorkbenchScope),
    ).rejects.toThrow(/not listed/);
  });
});

describe("runAccountAction", () => {
  it("runs Connect to new server from the open menu", async () => {
    const addServer = vi.fn();
    const remove = setAccountActions(standaloneWorkbenchScope, () => ({
      servers: [],
      switchServer: () => {},
      addServer,
    }));
    try {
      await runAccountAction("omnigent.addServer", standaloneWorkbenchScope);
      expect(addServer).toHaveBeenCalledOnce();
    } finally {
      remove();
    }
  });

  it("refuses sign out when the open menu does not offer it", async () => {
    const remove = setAccountActions(standaloneWorkbenchScope, () => ({
      servers: [],
      switchServer: () => {},
    }));
    try {
      await expect(runAccountAction("omnigent.signOut", standaloneWorkbenchScope)).rejects.toThrow(
        /omnigent\.signOut/,
      );
    } finally {
      remove();
    }
  });
});
