// `window.createMarkdownView`: the content check (plain texts, caps, own commands) and the
// view's life in the views service.
import type * as omnigent from "omnigent";
import { describe, expect, it, vi } from "vitest";
import { RailViewRegistry } from "@/shell/railViews";
import { createExtensionApi } from "./api";
import { CommandRegistry } from "./commands";
import { parseContributions } from "./contributions";
import {
  MAX_ENTRIES,
  MAX_ENTRY_MARKDOWN,
  MAX_INPUT_LENGTH,
  MAX_MARKDOWN,
  markdownViewContentOf,
} from "./markdownViewContent";
import { TRUNCATED_MARKER } from "./planContent";
import { hostServices, testViewsService } from "./testServices";

type Content = Extract<omnigent.MarkdownViewContent, { kind: "markdown" }>;
const check = (value: unknown) => markdownViewContentOf(value, "pub.md") as Content;

describe("markdownViewContentOf", () => {
  it("keeps plain one-line texts, without bidi controls or format characters", () => {
    const content = check({
      kind: "markdown",
      sessionId: "conv",
      title: "Brief‮ evil\n\nsecond line",
      description: "Version 3​, by agent",
      markdown: "# Hello",
      back: { title: "All artifacts", command: { command: "pub.md.back" } },
      message: {
        text: "Changed",
        severity: "warning",
        action: { title: "Reload", command: { command: "pub.md.reload", arguments: ["brief"] } },
      },
      entriesTitle: "Comments",
      entriesEmpty: "No comments yet",
    });
    expect(content).toMatchObject({
      kind: "markdown",
      sessionId: "conv",
      title: "Brief evil second line",
      description: "Version 3, by agent",
      markdown: "# Hello",
      back: { title: "All artifacts", command: { command: "pub.md.back", arguments: [] } },
      message: {
        text: "Changed",
        severity: "warning",
        action: { title: "Reload", command: { command: "pub.md.reload", arguments: ["brief"] } },
      },
      entriesTitle: "Comments",
      entriesEmpty: "No comments yet",
      entries: [],
    });
    expect(Object.isFrozen(content)).toBe(true);
  });

  it("caps the document and the entries, cutting Markdown at a block boundary", () => {
    const big = `${"para\n\n".repeat(MAX_MARKDOWN / 4)}`;
    const content = check({
      kind: "markdown",
      markdown: big,
      entries: Array.from({ length: MAX_ENTRIES + 20 }, (_, index) => ({
        id: `c${index}`,
        author: "user@example.com",
        markdown: index === 0 ? "x\n\n".repeat(MAX_ENTRY_MARKDOWN) : `comment ${index}`,
        timestamp: "2026-12-04T10:00:00Z",
      })),
    });
    expect(content.markdown.length).toBeLessThanOrEqual(MAX_MARKDOWN);
    expect(content.markdown.endsWith(TRUNCATED_MARKER)).toBe(true);
    expect(content.entries).toHaveLength(MAX_ENTRIES);
    expect(content.entries![0].markdown.length).toBeLessThanOrEqual(MAX_ENTRY_MARKDOWN);
  });

  it("drops malformed entries, duplicate ids and bad timestamps", () => {
    const content = check({
      kind: "markdown",
      markdown: "",
      entries: [
        {
          id: "a",
          author: "A",
          markdown: "one",
          timestamp: "not a time",
          badge: "New",
          authorKind: "Agent",
        },
        { id: "a", author: "B", markdown: "dup" },
        { id: "b", author: "", markdown: "no author" },
        { id: "c", author: "C" },
        null,
        { id: "d", author: "D", markdown: "ok", timestamp: 1_700_000_000_000 },
      ],
    });
    expect(content.entries).toEqual([
      { id: "a", author: "A", markdown: "one", badge: "New", authorKind: "Agent" },
      { id: "d", author: "D", markdown: "ok", timestamp: 1_700_000_000_000 },
    ]);
  });

  it("takes an input only with a submit command of the extension's own", () => {
    const logError = vi.fn();
    const own = markdownViewContentOf(
      {
        kind: "markdown",
        markdown: "",
        input: {
          placeholder: "Comment",
          submit: { command: "pub.md.comment", arguments: ["brief"] },
          maxLength: 99_999,
        },
      },
      "pub.md",
      logError,
    ) as Content;
    expect(own.input).toEqual({
      placeholder: "Comment",
      submit: { command: "pub.md.comment", arguments: ["brief"] },
      maxLength: MAX_INPUT_LENGTH,
      disabled: false,
      busy: false,
    });
    for (const command of ["omnigent.newSession", "pub.mdx.comment", "other.ext.run", "bad id!"]) {
      const other = markdownViewContentOf(
        { kind: "markdown", markdown: "", input: { submit: { command } } },
        "pub.md",
        logError,
      ) as Content;
      expect(other.input).toBeUndefined();
    }
    expect(logError).toHaveBeenCalledWith(expect.stringMatching(/own/));
  });

  it("shows anything unreadable as loading", () => {
    const logError = vi.fn();
    expect(markdownViewContentOf({ kind: "markdown" }, "pub.md", logError)).toEqual({
      kind: "loading",
    });
    expect(markdownViewContentOf("text", "pub.md", logError)).toEqual({ kind: "loading" });
    const trap = new Proxy(
      {},
      {
        get: () => {
          throw new Error("trap");
        },
      },
    );
    expect(markdownViewContentOf(trap, "pub.md", logError)).toEqual({ kind: "loading" });
    expect(markdownViewContentOf({ kind: "loading", label: "Opening‮" }, "pub.md")).toEqual({
      kind: "loading",
      label: "Opening",
    });
  });
});

describe("window.createMarkdownView", () => {
  const VIEWS = {
    views: {
      "omnigent.rightPanel": [1, 2, 3, 4, 5].map((index) => ({
        id: `pub.md.view${index}`,
        name: `Doc ${index}`,
      })),
    },
  };

  function setup() {
    const registry = new RailViewRegistry();
    const commands = new CommandRegistry();
    const views = testViewsService(commands, { registry });
    const { contributions, warnings } = parseContributions("pub.md", VIEWS);
    expect(warnings).toEqual([]);
    views.addExtension("pub.md", contributions);
    views.extensionSettled("pub.md");
    const logError = vi.fn();
    const handle = createExtensionApi("pub.md", hostServices({ commands, views }), logError);
    return { registry, commands, api: handle.api, deactivate: handle.dispose, logError };
  }

  it("gives the host checked content, only for the extension's own views", () => {
    const { registry, api } = setup();
    expect(() => api.window.createMarkdownView("pub.other.view")).toThrow(/no view/);
    const view = api.window.createMarkdownView("pub.md.view1");
    expect(registry.get("pub.md.view1")?.markdown).toEqual({ kind: "loading" });
    expect(() => api.window.createMarkdownView("pub.md.view1")).toThrow(/already has/);
    expect(() => api.window.createPlanView("pub.md.view1")).toThrow(/already has/);
    view.content = { kind: "markdown", sessionId: "a", markdown: "**a**" };
    view.content = { kind: "markdown", sessionId: "b", markdown: "**b**" };
    const drawn = registry.get("pub.md.view1")!;
    expect(drawn.markdown).toMatchObject({ sessionId: "b", markdown: "**b**" });
    expect([...drawn.markdownBySession!.keys()]).toEqual(["a", "b"]);
    view.dispose();
    expect(registry.get("pub.md.view1")?.markdown).toBeUndefined();
  });

  it("takes an input's submit only from the extension's own namespace", () => {
    const { registry, api } = setup();
    const view = api.window.createMarkdownView("pub.md.view1");
    view.content = {
      kind: "markdown",
      markdown: "",
      input: { submit: { command: "pub.md.comment" } },
    };
    expect(registry.get("pub.md.view1")?.markdown).toHaveProperty("input");
    view.content = {
      kind: "markdown",
      markdown: "",
      input: { submit: { command: "omnigent.newSession" } },
    };
    expect(registry.get("pub.md.view1")?.markdown).not.toHaveProperty("input");
  });

  it("resets the count when the extension's views go", () => {
    const registry = new RailViewRegistry();
    const commands = new CommandRegistry();
    const views = testViewsService(commands, { registry });
    const { contributions } = parseContributions("pub.md", VIEWS);
    const remove = views.addExtension("pub.md", contributions);
    views.extensionSettled("pub.md");
    for (const index of [1, 2, 3, 4])
      views.createMarkdownView("pub.md", `pub.md.view${index}`, vi.fn());
    remove();
    views.addExtension("pub.md", contributions);
    views.extensionSettled("pub.md");
    expect(() => views.createMarkdownView("pub.md", "pub.md.view1", vi.fn())).not.toThrow();
  });

  it("caps an extension at four Markdown views", () => {
    const { api } = setup();
    const made = [1, 2, 3, 4].map((index) => api.window.createMarkdownView(`pub.md.view${index}`));
    expect(() => api.window.createMarkdownView("pub.md.view5")).toThrow(/4 Markdown views/);
    made[0].dispose();
    expect(() => api.window.createMarkdownView("pub.md.view5")).not.toThrow();
  });

  it("runs the input's command with the text appended and reports how it went", async () => {
    const { registry, api } = setup();
    const handler = vi.fn((_artifact: string, text: string) =>
      text === "refuse" ? false : { id: 1 },
    );
    api.commands.registerCommand("pub.md.comment", handler);
    api.commands.registerCommand("pub.md.fail", () => {
      throw new Error("nope");
    });
    api.window.createMarkdownView("pub.md.view1");
    const host = registry.get("pub.md.view1")!.host!;
    await expect(host.runCommandForResult!("pub.md.comment", ["brief", "hello"])).resolves.toEqual({
      ok: true,
      value: { id: 1 },
    });
    expect(handler).toHaveBeenCalledWith("brief", "hello");
    await expect(host.runCommandForResult!("pub.md.comment", ["brief", "refuse"])).resolves.toEqual(
      { ok: true, value: false },
    );
    await expect(host.runCommandForResult!("pub.md.fail", [])).resolves.toEqual({ ok: false });
  });

  it("leaves with the extension", () => {
    const { registry, api, deactivate } = setup();
    const view = api.window.createMarkdownView("pub.md.view1");
    view.content = { kind: "markdown", markdown: "x" };
    deactivate();
    expect(registry.get("pub.md.view1")?.markdown).toBeUndefined();
    const late = api.window.createMarkdownView("pub.md.view2");
    expect(late.content).toEqual({ kind: "loading" });
  });

  it("takes the @ menu flags only as true booleans, and an entry's mention tokens capped", () => {
    const own = markdownViewContentOf(
      {
        kind: "markdown",
        markdown: "",
        entries: [
          {
            id: "c1",
            author: "You",
            markdown: "@Fix CI",
            mentionTokens: ["@Fix CI", 7, "", "x".repeat(400)],
          },
          { id: "c2", author: "You", markdown: "plain", mentionTokens: "@Fix CI" },
        ],
        input: {
          submit: { command: "pub.md.comment" },
          mentions: { sessions: true, files: "yes" },
        },
      },
      "pub.md",
    ) as Content;
    expect(own.input?.mentions).toEqual({ sessions: true });
    expect(own.entries?.[0]?.mentionTokens).toEqual(["@Fix CI", "x".repeat(300)]);
    expect(own.entries?.[1]).not.toHaveProperty("mentionTokens");
    const none = markdownViewContentOf(
      {
        kind: "markdown",
        markdown: "",
        input: { submit: { command: "pub.md.comment" }, mentions: { files: false } },
      },
      "pub.md",
    ) as Content;
    expect(none.input).not.toHaveProperty("mentions");
  });
});
