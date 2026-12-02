import { QueryClient } from "@tanstack/react-query";
import { standaloneWorkbenchScope } from "@/workbench/workbenchScope";
import { afterEach, describe, expect, it, vi } from "vitest";

import sessionsManifest from "@/builtinExtensions/omnigent.sessions/package.json";
import { MenuRegistry } from "@/menus/menuRegistry";
import { contributedPaletteCommands } from "@/menus/paletteContributions";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { CommandRegistry } from "@/vscodeExtensions/commands";
import {
  registerSessionCommands,
  runSessionAction,
  sessionCommandId,
  sessionForkRefusal,
  sessionIdArg,
  setSessionActions,
  setSessionCommandHost,
  SESSION_ACTION_NAMES,
} from "./sessionCommands";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sessionIdArg", () => {
  it("reads the session id from { sessionId }", () => {
    expect(sessionIdArg("omnigent.session.pin", Object.freeze({ sessionId: "s1" }))).toBe("s1");
  });

  it.each([
    ["no args", undefined],
    ["a string", "s1"],
    ["an array", ["s1"]],
    ["an empty id", { sessionId: "" }],
    ["a non-string id", { sessionId: 7 }],
    ["an over-long id", { sessionId: "x".repeat(501) }],
  ])("refuses %s", (_label, args) => {
    expect(() => sessionIdArg("omnigent.session.pin", args)).toThrow(
      "omnigent.session.pin needs { sessionId }",
    );
  });
});

describe("runSessionAction", () => {
  it("runs the action the session's newest surface offers", async () => {
    const older = vi.fn();
    const newer = vi.fn();
    const removeOlder = setSessionActions("s1", standaloneWorkbenchScope, () => ({ pin: older }));
    const removeNewer = setSessionActions("s1", standaloneWorkbenchScope, () => ({ pin: newer }));
    await runSessionAction("omnigent.session.pin", "pin", { sessionId: "s1" });
    expect(newer).toHaveBeenCalledOnce();
    expect(older).not.toHaveBeenCalled();
    removeNewer();
    await runSessionAction("omnigent.session.pin", "pin", { sessionId: "s1" });
    expect(older).toHaveBeenCalledOnce();
    removeOlder();
  });

  it("reads the surface's current actions at run time", async () => {
    let offered: { rename?: () => void } = { rename: vi.fn() };
    const remove = setSessionActions("s2", standaloneWorkbenchScope, () => offered);
    offered = {};
    const host = vi.fn(async () => {});
    const removeHost = setSessionCommandHost(standaloneWorkbenchScope, host);
    await runSessionAction("omnigent.session.rename", "rename", { sessionId: "s2" });
    expect(host).toHaveBeenCalledWith("s2", "rename");
    remove();
    removeHost();
  });

  it("runs the newest surface that offers the action, falling through to older ones", async () => {
    const older = vi.fn();
    const removeOlder = setSessionActions("s3", standaloneWorkbenchScope, () => ({
      moveUp: older,
      stop: vi.fn(),
    }));
    const newest = vi.fn();
    const removeNewest = setSessionActions("s3", standaloneWorkbenchScope, () => ({
      stop: newest,
    }));
    await runSessionAction("omnigent.session.moveUp", "moveUp", { sessionId: "s3" });
    expect(older).toHaveBeenCalledTimes(1);
    expect(newest).not.toHaveBeenCalled();
    await runSessionAction("omnigent.session.stop", "stop", { sessionId: "s3" });
    expect(newest).toHaveBeenCalledTimes(1);
    removeNewest();
    removeOlder();
  });

  it("refuses an action no surface offers for the session", async () => {
    await expect(
      runSessionAction("omnigent.session.delete", "delete", { sessionId: "nowhere" }),
    ).rejects.toThrow("omnigent.session.delete: the session is not open here");
  });

  it("refuses a session that is not open even when another session is", async () => {
    const pin = vi.fn();
    const remove = setSessionActions("open", standaloneWorkbenchScope, () => ({ pin }));
    await expect(
      runSessionAction("omnigent.session.pin", "pin", { sessionId: "closed" }),
    ).rejects.toThrow("not open here");
    expect(pin).not.toHaveBeenCalled();
    remove();
  });
});

describe("registerSessionCommands", () => {
  it("registers one built-in command per session action, each taking { sessionId }", async () => {
    const commands = new CommandRegistry();
    const removal = registerSessionCommands(commands);
    const archive = vi.fn();
    const remove = setSessionActions("s3", standaloneWorkbenchScope, () => ({ archive }));
    for (const action of SESSION_ACTION_NAMES) {
      expect(commands.has(sessionCommandId(action))).toBe(true);
    }
    await commands.execute(sessionCommandId("archive"), [{ sessionId: "s3" }], () => {});
    expect(archive).toHaveBeenCalledOnce();
    await expect(commands.execute(sessionCommandId("archive"), [{}], () => {})).rejects.toThrow(
      "needs { sessionId }",
    );
    remove();
    removal.dispose();
  });
});

describe("the host path", () => {
  it("runs the action through the host when no surface is mounted", async () => {
    const host = vi.fn(async () => {});
    const remove = setSessionCommandHost(standaloneWorkbenchScope, host);
    await runSessionAction("omnigent.session.mute", "mute", { sessionId: "hosted" });
    expect(host).toHaveBeenCalledWith("hosted", "mute");
    remove();
  });

  it("refuses when neither a surface nor a host is present", async () => {
    await expect(
      runSessionAction("omnigent.session.leave", "leave", { sessionId: "lonely" }),
    ).rejects.toThrow("omnigent.session.leave: the session is not open here");
  });

  it("hands an action no mounted surface offers to the host", async () => {
    const host = vi.fn(async () => {});
    const removeHost = setSessionCommandHost(standaloneWorkbenchScope, host);
    const removeSurface = setSessionActions("row", standaloneWorkbenchScope, () => ({
      pin: vi.fn(),
    }));
    await runSessionAction("omnigent.session.stop", "stop", { sessionId: "row" });
    expect(host).toHaveBeenCalledWith("row", "stop");
    removeSurface();
    removeHost();
  });

  it("keeps the host installed until its own removal runs", async () => {
    const first = vi.fn(async () => {});
    const removeFirst = setSessionCommandHost(standaloneWorkbenchScope, first);
    const removeSecond = setSessionCommandHost(
      standaloneWorkbenchScope,
      vi.fn(async () => {}),
    );
    removeSecond();
    removeFirst();
    await expect(
      runSessionAction("omnigent.session.pin", "pin", { sessionId: "gone" }),
    ).rejects.toThrow("not open here");
  });
});

describe("sessionForkRefusal", () => {
  it("refuses while the session's details load, then allows", () => {
    const queryClient = new QueryClient();
    expect(sessionForkRefusal(queryClient, "fork-me")).toMatch(/Checking session/);
    queryClient.setQueryData(["session", "fork-me"], { id: "fork-me" });
    expect(sessionForkRefusal(queryClient, "fork-me")).toBeUndefined();
  });

  it("refuses as unavailable when the details failed to load", async () => {
    const queryClient = new QueryClient();
    await queryClient
      .fetchQuery({
        queryKey: ["session", "broken"],
        queryFn: () => Promise.reject(new Error("offline")),
        retry: false,
      })
      .catch(() => undefined);
    expect(sessionForkRefusal(queryClient, "broken")).toMatch(/Unable to check/);
  });
});

describe("palette rows", () => {
  it("adds no Command Palette rows for the session commands, the built-ins' menus included", () => {
    const commands = new CommandRegistry();
    const removal = registerSessionCommands(commands);
    // The sessions extension's own contributions, as the host registers them.
    const { contributions } = parseContributions(
      "omnigent.sessions",
      sessionsManifest.contributes,
      { builtIn: true },
    );
    const menus = new MenuRegistry();
    menus.addExtension("omnigent.sessions", contributions, { builtIn: true });
    const rows = contributedPaletteCommands(
      menus,
      () => undefined,
      undefined,
      () => true,
    );
    for (const action of SESSION_ACTION_NAMES) {
      expect(rows.some((row) => row.command === sessionCommandId(action))).toBe(false);
    }
    removal.dispose();
  });

  it("declares every session command in the sessions manifest with its args", () => {
    const declared = new Map(
      (
        sessionsManifest.contributes.commands as {
          command: string;
          "omnigent.requiresArgs"?: boolean;
        }[]
      ).map((entry) => [entry.command, entry["omnigent.requiresArgs"] === true]),
    );
    for (const action of SESSION_ACTION_NAMES) {
      expect(declared.get(sessionCommandId(action))).toBe(true);
    }
  });
});

describe("the session command hosts, per mount", () => {
  it("runs an action in the mount it is run in, and only there", async () => {
    const mountA = {};
    const mountB = {};
    const hostA = vi.fn(async () => {});
    const hostB = vi.fn(async () => {});
    const removeA = setSessionCommandHost(mountA, hostA);
    const removeB = setSessionCommandHost(mountB, hostB);
    await runSessionAction("omnigent.session.mute", "mute", { sessionId: "s1" }, mountB);
    expect(hostB).toHaveBeenCalledWith("s1", "mute");
    expect(hostA).not.toHaveBeenCalled();
    removeA();
    removeB();
  });

  it("refuses in a mount with no host, even when another mount has one", async () => {
    const hostA = vi.fn(async () => {});
    const removeA = setSessionCommandHost({}, hostA);
    await expect(
      runSessionAction("omnigent.session.mute", "mute", { sessionId: "s1" }, {}),
    ).rejects.toThrow("omnigent.session.mute: the session is not open here");
    expect(hostA).not.toHaveBeenCalled();
    removeA();
  });

  it("a surface of one mount never runs for another", async () => {
    const mountA = {};
    const mountB = {};
    const pin = vi.fn();
    const removeSurface = setSessionActions("s2", mountA, () => ({ pin }));
    await expect(
      runSessionAction("omnigent.session.pin", "pin", { sessionId: "s2" }, mountB),
    ).rejects.toThrow("not open here");
    expect(pin).not.toHaveBeenCalled();
    await runSessionAction("omnigent.session.pin", "pin", { sessionId: "s2" }, mountA);
    expect(pin).toHaveBeenCalledOnce();
    removeSurface();
  });
});
