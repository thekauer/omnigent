// Host empty states' contributed welcome (menus plan MN12): drawn only when an extension
// contributes one, under `when`, the product's `contributions` and `hiddenCommands`, and its links
// run as the extension that contributed them.
import { describe, expect, it, vi } from "vitest";
import { RailViewRegistry } from "@/shell/railViews";
import type { ProductMenusConfig } from "@/menus/productMenus";
import { ContextKeyService } from "./contextKeys";
import { parseContributions } from "./contributions";
import { KeybindingService } from "./keybindings";
import { ContributedHostWelcome } from "./welcomeContents";
import { ViewsService } from "./viewsService";

const LANDING = "omnigent.newSession.landing";

function setup() {
  const contextKeys = new ContextKeyService();
  const executeCommand = vi.fn((_command: string, _args: readonly unknown[], _caller?: unknown) =>
    Promise.resolve(undefined),
  );
  const showError = vi.fn();
  const hostWelcome = new ContributedHostWelcome();
  const keybindings = new KeybindingService({
    contextKeys,
    executeCommand: vi.fn(() => Promise.resolve(undefined)),
    logError: vi.fn(),
    target: new EventTarget() as unknown as Window,
  });
  const views = new ViewsService({
    registry: new RailViewRegistry(),
    contextKeys,
    executeCommand,
    keybindings,
    showError,
    hostWelcome,
  });
  const load = (extensionId: string, contributes: unknown) => {
    const { contributions } = parseContributions(extensionId, contributes);
    views.addExtension(extensionId, contributions, {});
    views.extensionSettled(extensionId);
  };
  return { contextKeys, executeCommand, showError, hostWelcome, load };
}

/** A welcome that declares the commands its links run (a link runs a declared command only). */
const welcome = (contents: string, when?: string, declared: string[] = []) => ({
  commands: declared.map((command) => ({ command, title: command })),
  viewsWelcome: [{ view: LANDING, contents, ...(when ? { when } : {}) }],
});

const NONE: ProductMenusConfig = {};

describe("host welcome contributions", () => {
  it("draws at most three blocks per extension on one host id", () => {
    const { hostWelcome, load } = setup();
    load("acme.welcome", {
      viewsWelcome: [
        ...["One", "Two", "Three", "Four"].map((contents) => ({ view: LANDING, contents })),
        { view: "omnigent.chat.empty", contents: "Chat" },
      ],
    });
    load("acme.other", { viewsWelcome: [{ view: LANDING, contents: "Other" }] });
    const blocks = hostWelcome.snapshotFor(NONE);
    expect(
      blocks.map((block) => [block.extensionId, block.hostId, block.lines[0]?.parts[0]?.text]),
    ).toEqual([
      ["acme.welcome", LANDING, "One"],
      ["acme.welcome", LANDING, "Two"],
      ["acme.welcome", LANDING, "Three"],
      ["acme.welcome", "omnigent.chat.empty", "Chat"],
      ["acme.other", LANDING, "Other"],
    ]);
  });

  it("draws nothing for a stock window (no contribution)", () => {
    const { hostWelcome } = setup();
    expect(hostWelcome.snapshotFor(NONE)).toEqual([]);
  });

  it("draws the block of a contributed host id, with its extension", () => {
    const { hostWelcome, load } = setup();
    load(
      "acme.welcome",
      welcome("Welcome to Acme\n[Start](command:acme.welcome.start)", undefined, [
        "acme.welcome.start",
      ]),
    );
    const [block] = hostWelcome.snapshotFor(NONE);
    expect(block).toMatchObject({ hostId: LANDING, extensionId: "acme.welcome" });
    expect(block?.lines.map((line) => (line.button ? "button" : "text"))).toEqual([
      "text",
      "button",
    ]);
  });

  it("follows its `when` clause with the context keys", () => {
    const { hostWelcome, load, contextKeys } = setup();
    load("acme.welcome", welcome("Ready", "omnigent.ready"));
    expect(hostWelcome.snapshotFor(NONE)).toEqual([]);
    // A key change refreshes the resolved entries (the views service listens to the keys).
    contextKeys.set("omnigent.ready", true);
    expect(hostWelcome.snapshotFor(NONE)).toHaveLength(1);
    contextKeys.set("omnigent.ready", undefined);
    expect(hostWelcome.snapshotFor(NONE)).toEqual([]);
  });

  it("runs only a command the extension declares; a link to any other keeps its text", () => {
    const { hostWelcome, load } = setup();
    load("acme.welcome", {
      commands: [{ command: "acme.welcome.start", title: "Start" }],
      viewsWelcome: [
        {
          view: LANDING,
          contents: "[Start](command:acme.welcome.start)\nSee [docs](command:acme.nope) now",
        },
      ],
    });
    const [block] = hostWelcome.snapshotFor(NONE);
    expect(block?.lines).toMatchObject([
      { button: { command: "acme.welcome.start" } },
      { parts: [{ text: "See " }, { text: "docs" }, { text: " now" }] },
    ]);
  });

  it("draws a link to a command the product replaces, as the replacement", () => {
    const { hostWelcome, load } = setup();
    load(
      "acme.welcome",
      welcome("[Go](command:acme.welcome.go)", undefined, [
        "acme.welcome.go",
        "acme.welcome.other",
      ]),
    );
    const [block] = hostWelcome.snapshotFor({
      replace: { "acme.welcome.go": "acme.welcome.other" },
    });
    expect(block?.lines[0]?.button).toEqual({ text: "Go", command: "acme.welcome.other" });
  });

  it("is not drawn in a host id that isn't an empty state", () => {
    const { hostWelcome, load } = setup();
    load("acme.welcome", { viewsWelcome: [{ view: "omnigent.chat", contents: "Nope" }] });
    expect(hostWelcome.snapshotFor(NONE)).toEqual([]);
  });

  it("drops the links the product hides and keeps their text", () => {
    const { hostWelcome, load } = setup();
    load(
      "acme.welcome",
      welcome(
        "See [Open](command:acme.welcome.open) or [Gone](command:acme.welcome.hidden)\n[Hidden](command:acme.welcome.hidden)",
        undefined,
        ["acme.welcome.open", "acme.welcome.hidden"],
      ),
    );
    const [block] = hostWelcome.snapshotFor({ hiddenCommands: ["acme.welcome.hidden"] });
    // The hidden button line goes; the hidden inline link keeps its text.
    expect(block?.lines.map((line) => line.parts.map((part) => part.command ?? part.text))).toEqual(
      [["See ", "acme.welcome.open", " or ", "Gone"]],
    );
  });

  it("is denied by the product's contributions for the welcome's id", () => {
    const { hostWelcome, load } = setup();
    load("acme.welcome", welcome("Hi"));
    const denied: ProductMenusConfig = {
      contributions: { [LANDING]: { deny: ["acme.*"] } },
    };
    expect(hostWelcome.snapshotFor(denied)).toEqual([]);
    const allowed: ProductMenusConfig = {
      contributions: { [LANDING]: { allow: ["other.*"] } },
    };
    expect(hostWelcome.snapshotFor(allowed)).toEqual([]);
  });

  it("runs a link as the extension that contributed it, and reports a failure", async () => {
    const { hostWelcome, load, executeCommand, showError } = setup();
    load("acme.welcome", welcome("[Go](command:acme.welcome.go)", undefined, ["acme.welcome.go"]));
    const [block] = hostWelcome.snapshotFor(NONE);
    block?.run("acme.welcome.go");
    expect(executeCommand).toHaveBeenCalledWith("acme.welcome.go", [], {
      extensionId: "acme.welcome",
    });
    executeCommand.mockImplementationOnce(() => Promise.reject(new Error("no")));
    block?.run("acme.welcome.go");
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(showError).toHaveBeenCalledWith("acme.welcome.go: no");
  });
});
