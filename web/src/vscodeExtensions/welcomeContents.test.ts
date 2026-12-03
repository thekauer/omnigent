import { describe, expect, it } from "vitest";
import {
  isHostWelcomeId,
  parseWelcomeContents,
  WELCOME_MAX_CHARS,
  WELCOME_MAX_LINE,
  WELCOME_MAX_LINES,
} from "./welcomeContents";

/** The drawn lines as their parts (a button line as its button), for comparing shapes. */
function drawn(contents: string) {
  return parseWelcomeContents(contents).map((line) =>
    line.button
      ? { button: line.button }
      : line.parts.map(({ text, command }) => (command ? { text, command } : { text })),
  );
}

describe("parseWelcomeContents", () => {
  it("draws text paragraphs with inline command links, and a command link alone as a button", () => {
    expect(
      drawn("Hello\nSee [the docs](command:acme.docs.open) first\n[Start](command:acme.start)"),
    ).toEqual([
      [{ text: "Hello" }],
      [{ text: "See " }, { text: "the docs", command: "acme.docs.open" }, { text: " first" }],
      { button: { text: "Start", command: "acme.start" } },
    ]);
  });

  it("drops images, raw HTML and reference definitions", () => {
    expect(
      drawn(
        "![pixel](https://evil.example/p.png)Text <img src=x onerror=alert(1)> <b>bold</b>\n[ref]: https://evil.example\nafter",
      ),
    ).toEqual([[{ text: "Text bold" }], [{ text: "after" }]]);
  });

  it("keeps the text of a link to anything but a command, and drops a malformed command id", () => {
    expect(
      drawn("[site](https://example.com) and [bad](command:acme.x;rm) and [ok](command:acme.ok)"),
    ).toEqual([
      [
        { text: "site" },
        { text: " and " },
        { text: "bad" },
        { text: " and " },
        { text: "ok", command: "acme.ok" },
      ],
    ]);
  });

  it("strips format characters and bidi controls from text and link titles", () => {
    expect(drawn("a‮b​[t‏x](command:acme.go)")).toEqual([
      [{ text: "ab" }, { text: "tx", command: "acme.go" }],
    ]);
  });

  it("caps each text, the lines, and the characters read", () => {
    const [first] = drawn("x".repeat(WELCOME_MAX_LINE + 50));
    expect(first).toEqual([{ text: "x".repeat(WELCOME_MAX_LINE) }]);

    const many = Array.from({ length: WELCOME_MAX_LINES + 10 }, (_, index) => `line ${index}`);
    expect(parseWelcomeContents(many.join("\n"))).toHaveLength(WELCOME_MAX_LINES);

    // Read up to the character cap: the line past it is never read.
    const beyond = `${"a".repeat(WELCOME_MAX_CHARS)}\nnever`;
    expect(drawn(beyond)).toEqual([[{ text: "a".repeat(WELCOME_MAX_LINE) }]]);
  });

  it("numbers the lines and their parts in order, for stable keys", () => {
    const lines = parseWelcomeContents("one [a](command:acme.a)\n\ntwo");
    expect(lines.map((line) => line.id)).toEqual(["0", "1"]);
    expect(lines[0]?.parts.map((part) => part.id)).toEqual(["0.0", "0.1"]);
  });

  it("keeps the keys of several welcomes apart with a prefix", () => {
    const first = parseWelcomeContents("one", "0:");
    const second = parseWelcomeContents("one", "1:");
    expect([...first, ...second].map((line) => line.id)).toEqual(["0:0", "1:0"]);
  });
});

describe("isHostWelcomeId", () => {
  it("accepts the host empty states and nothing else", () => {
    expect(isHostWelcomeId("omnigent.newSession.landing")).toBe(true);
    expect(isHostWelcomeId("omnigent.chat.empty")).toBe(true);
    expect(isHostWelcomeId("omnigent.sideChat.empty")).toBe(true);
    expect(isHostWelcomeId("omnigent.chat")).toBe(false);
    expect(isHostWelcomeId(undefined)).toBe(false);
  });
});
