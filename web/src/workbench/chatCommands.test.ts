import { describe, expect, it, vi } from "vitest";

import { CommandRegistry } from "@/vscodeExtensions/commands";
import {
  chatCommandId,
  MESSAGE_ACTION_NAMES,
  messageArgs,
  registerChatCommands,
  runChatInputAction,
  runCodeBlockAction,
  runMessageAction,
  runSelectionAction,
  setChatInputActions,
  setCodeBlockActions,
  setMessageActions,
  setSelectionActions,
} from "./chatCommands";

const ARGS = { sessionId: "sess_1", messageId: "msg_1", role: "user" };
/** The standalone app's mount: the one the window's commands reach when no embed is active. */
const WINDOW = "window";

describe("message args", () => {
  it("returns a frozen { sessionId, messageId, role } copy", () => {
    const args = messageArgs("omnigent.chat.copyMessage", { ...ARGS, extra: 1 });
    expect(args).toEqual(ARGS);
    expect(Object.isFrozen(args)).toBe(true);
  });

  it.each([
    ["no record", undefined],
    ["a missing messageId", { sessionId: "s", role: "user" }],
    ["an unknown role", { ...ARGS, role: "system" }],
    ["an empty sessionId", { ...ARGS, sessionId: "" }],
  ])("refuses %s", (_name, args) => {
    expect(() => messageArgs("omnigent.chat.copyMessage", args)).toThrow(
      "omnigent.chat.copyMessage needs { sessionId, messageId, role }",
    );
  });
});

describe("message commands", () => {
  it("runs the action the newest mounted surface offers for the message", async () => {
    const older = vi.fn();
    const newer = vi.fn();
    const stopOlder = setMessageActions("msg_1", "sess_1", () => ({ copyMessage: older }), WINDOW);
    const stopNewer = setMessageActions("msg_1", "sess_1", () => ({ copyMessage: newer }), WINDOW);
    await runMessageAction("omnigent.chat.copyMessage", "copyMessage", ARGS);
    expect(newer).toHaveBeenCalledOnce();
    expect(older).not.toHaveBeenCalled();
    stopNewer();
    await runMessageAction("omnigent.chat.copyMessage", "copyMessage", ARGS);
    expect(older).toHaveBeenCalledOnce();
    stopOlder();
  });

  it("refuses an action no mounted message offers", async () => {
    const stop = setMessageActions("msg_2", "sess_1", () => ({ copyMessage: vi.fn() }), WINDOW);
    await expect(
      runMessageAction("omnigent.chat.retry", "retry", { ...ARGS, messageId: "msg_2" }),
    ).rejects.toThrow("omnigent.chat.retry: the message is not open here");
    stop();
  });

  it("refuses a sessionId that is not the one the message is offered in", async () => {
    const run = vi.fn();
    const stop = setMessageActions("msg_4", "sess_1", () => ({ forkFromHere: run }), WINDOW);
    await expect(
      runMessageAction("omnigent.chat.forkFromHere", "forkFromHere", {
        ...ARGS,
        sessionId: "sess_other",
        messageId: "msg_4",
      }),
    ).rejects.toThrow("the message is not open here");
    expect(run).not.toHaveBeenCalled();
    stop();
  });

  it("refuses a message offered by another mount (rule 13)", async () => {
    const run = vi.fn();
    const stop = setMessageActions("msg_5", "sess_1", () => ({ retry: run }), "embed-b");
    await expect(
      runMessageAction("omnigent.chat.retry", "retry", { ...ARGS, messageId: "msg_5" }),
    ).rejects.toThrow("the message is not open here");
    expect(run).not.toHaveBeenCalled();
    stop();
  });

  it("registers every action as a built-in command that takes the args", async () => {
    const commands = new CommandRegistry();
    const registration = registerChatCommands(commands);
    const run = vi.fn();
    const stop = setMessageActions("msg_3", "sess_1", () => ({ copyMessageLink: run }), WINDOW);
    expect(MESSAGE_ACTION_NAMES).toHaveLength(5);
    expect(commands.has(chatCommandId("copyMessageLink"))).toBe(true);
    await commands.executeBuiltIn(chatCommandId("copyMessageLink"), [
      { ...ARGS, messageId: "msg_3" },
    ]);
    expect(run).toHaveBeenCalledOnce();
    stop();
    registration.dispose();
  });
});

const CODE = { sessionId: "sess_1", messageId: "msg_c", language: "sh", code: "ls -la" };

describe("code block commands", () => {
  it("runs the action for the block with the same code in the same session", async () => {
    const copy = vi.fn();
    const stop = setCodeBlockActions(
      "msg_c",
      "sess_1",
      "ls -la",
      () => ({ copyCode: copy }),
      WINDOW,
    );
    await runCodeBlockAction("omnigent.chat.copyCode", "copyCode", CODE);
    expect(copy).toHaveBeenCalledOnce();
    stop();
  });

  it("refuses a code mismatch: the args' code is not the block's", async () => {
    const copy = vi.fn();
    const stop = setCodeBlockActions(
      "msg_c",
      "sess_1",
      "ls -la",
      () => ({ copyCode: copy }),
      WINDOW,
    );
    await expect(
      runCodeBlockAction("omnigent.chat.copyCode", "copyCode", { ...CODE, code: "rm -rf /" }),
    ).rejects.toThrow("omnigent.chat.copyCode: the code block is not open here");
    expect(copy).not.toHaveBeenCalled();
    stop();
  });

  it("refuses a sessionId mismatch on a code block", async () => {
    const copy = vi.fn();
    const stop = setCodeBlockActions(
      "msg_c",
      "sess_1",
      "ls -la",
      () => ({ copyCode: copy }),
      WINDOW,
    );
    await expect(
      runCodeBlockAction("omnigent.chat.copyCode", "copyCode", { ...CODE, sessionId: "sess_2" }),
    ).rejects.toThrow("the code block is not open here");
    expect(copy).not.toHaveBeenCalled();
    stop();
  });

  it("refuses a code block offered by another mount (rule 13)", async () => {
    const copy = vi.fn();
    const stop = setCodeBlockActions(
      "msg_c",
      "sess_1",
      "ls -la",
      () => ({ copyCode: copy }),
      "embed-b",
    );
    await expect(runCodeBlockAction("omnigent.chat.copyCode", "copyCode", CODE)).rejects.toThrow(
      "the code block is not open here",
    );
    expect(copy).not.toHaveBeenCalled();
    stop();
  });
});

const SELECTION = { sessionId: "sess_1", text: "the picked words" };

describe("selection commands", () => {
  it("runs the action on the text the popup shows", async () => {
    const reply = vi.fn();
    const stop = setSelectionActions("sess_1", "the picked words", () => ({ reply }), WINDOW);
    await runSelectionAction("omnigent.chat.reply", "reply", SELECTION);
    expect(reply).toHaveBeenCalledWith("the picked words");
    stop();
  });

  it("refuses text the popup never showed", async () => {
    const reply = vi.fn();
    const stop = setSelectionActions("sess_1", "the picked words", () => ({ reply }), WINDOW);
    await expect(
      runSelectionAction("omnigent.chat.reply", "reply", { ...SELECTION, text: "injected" }),
    ).rejects.toThrow("omnigent.chat.reply: the selection is not open here");
    expect(reply).not.toHaveBeenCalled();
    stop();
  });

  it("refuses a sessionId mismatch on a selection", async () => {
    const reply = vi.fn();
    const stop = setSelectionActions("sess_1", "the picked words", () => ({ reply }), WINDOW);
    await expect(
      runSelectionAction("omnigent.chat.reply", "reply", { ...SELECTION, sessionId: "sess_2" }),
    ).rejects.toThrow("the selection is not open here");
    expect(reply).not.toHaveBeenCalled();
    stop();
  });
});

describe("composer commands", () => {
  it("runs the action the session's composer offers, from its mount", () => {
    const attach = vi.fn();
    const stop = setChatInputActions("sess_1", () => ({ attach }), WINDOW);
    runChatInputAction("omnigent.chat.attach", "attach", { sessionId: "sess_1" });
    expect(attach).toHaveBeenCalledTimes(1);
    stop();
  });

  it("refuses a composer offered by another mount (rule 13)", () => {
    const attach = vi.fn();
    const stop = setChatInputActions("sess_1", () => ({ attach }), "embed-b");
    expect(() =>
      runChatInputAction("omnigent.chat.attach", "attach", { sessionId: "sess_1" }),
    ).toThrow("the composer is not open here");
    expect(attach).not.toHaveBeenCalled();
    stop();
  });

  it("keeps a new chat's composer apart from a session's", () => {
    const newChat = vi.fn();
    const stop = setChatInputActions(undefined, () => ({ togglePlanMode: newChat }), WINDOW);
    runChatInputAction("omnigent.chat.togglePlanMode", "togglePlanMode", {});
    expect(newChat).toHaveBeenCalledTimes(1);
    expect(() =>
      runChatInputAction("omnigent.chat.togglePlanMode", "togglePlanMode", { sessionId: "sess_1" }),
    ).toThrow("the composer is not open here");
    stop();
  });

  it("refuses a session id that is the new chat's key", () => {
    expect(() =>
      runChatInputAction("omnigent.chat.attach", "attach", { sessionId: ":new" }),
    ).toThrow(TypeError);
  });
});
