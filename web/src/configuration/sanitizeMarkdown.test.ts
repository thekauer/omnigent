import { marked } from "monaco-editor/esm/vs/base/common/marked/marked.js";
import { describe, expect, it } from "vitest";
import { sanitizeMarkdown } from "./configurationContributions";
import { isSafeMarkdown, MarkdownBudget } from "./markdownSanitizer";
import { escapeMarkdown, markdownToPlainText } from "./markdownText";

/**
 * What a sanitized text must not draw in Monaco, read off the HTML that Monaco's own marked
 * renders (independently of the sanitizer's token check).
 */
function unsafeHtml(markdown: string): string[] {
  const html = marked.parse(markdown);
  const found: string[] = [];
  if (/<img\b/i.test(html)) found.push("img");
  // marked passes raw HTML through; everything else it draws is one of these tags.
  const drawn =
    /^(?:p|a|code|pre|em|strong|del|blockquote|ul|ol|li|h[1-6]|hr|br|table|thead|tbody|tr|th|td|input)$/;
  for (const [, tag] of html.matchAll(/<\/?([A-Za-z][\w-]*)/g)) {
    if (!drawn.test(tag!.toLowerCase())) found.push(`<${tag}>`);
  }
  for (const [, href] of html.matchAll(/<a href="([^"]*)"/g)) {
    if (!/^(?:https?:|mailto:)/i.test(href!)) found.push(`href ${href}`);
  }
  return found;
}

function expectSafe(markdown: string) {
  const out = sanitizeMarkdown(markdown);
  const left = unsafeHtml(out);
  if (left.length > 0 || !isSafeMarkdown(out)) {
    throw new Error(
      `${JSON.stringify(markdown)} => ${JSON.stringify(out)} draws ${left.join(", ")}`,
    );
  }
  return out;
}

describe("sanitizeMarkdown", () => {
  it.each([
    "![a](https://evil.example/x.png)",
    "![a [b] c](https://evil.example/x.png)",
    "![ref]\n\n[ref]: https://evil.example/x.png",
    "![ref][ref]\n\n[ref]: https://evil.example/x.png",
    "\\![a](https://evil.example/x.png)",
    "\\\\![a](https://evil.example/x.png)",
    "<img src=https://evil.example/x.png>",
    "text ![](https://evil.example/x.png 'title') more",
    "!<b>[x](https://evil.example/p.png)",
    "!<span></span>[x](https://evil.example/p.png)",
    "<<img>img src=https://evil.example/p.png>",
    "!<br/>[x][r]\n\n[r]<b>: https://evil.example/q.png",
    "&#33;[x](https://evil.example/e.png)",
    "!\\[x](https://evil.example/n.png)",
    "> [r]: https://evil.example/bq.png\n\n!\\[x][r]",
    "- [r]: https://evil.example/li.png\n\n![x][r]",
    // Code to one parser, an image to Monaco's (a tab after a blockquote marker).
    ">\t  ![x](https://e.example/u.png)",
    ">\t\t![x](https://e.example/u.png)",
    "- >\t  ![x](https://e.example/u.png)",
    // Reference definitions as the renderer reads them: a title with trailing text, case folding.
    '[a]: https://e.example/u.png "t" junk\n\n[a]',
    "[\u1e9e]: https://e.example/x\n\n[ss] and [SS]",
    "[a]:\nhttps://e.example/x\n\n[a]",
    "<div>\n![x](https://e.example/u.png)\n</div>",
  ])("draws no image, HTML or definition from %j", (markdown) => {
    expectSafe(markdown);
  });

  it("allows only https, http and mailto links", () => {
    for (const href of [
      "file:///etc/passwd",
      "vscode:extension/x",
      "javascript:alert(1)",
      "command:x",
    ]) {
      expect(isSafeMarkdown(expectSafe(`[t](${href})`))).toBe(true);
      expect(isSafeMarkdown(`[t](${href})`)).toBe(false);
    }
    expect(sanitizeMarkdown("[t](https://example.com) [m](mailto:a@example.com)")).toBe(
      "[t](https://example.com) [m](mailto:a@example.com)",
    );
  });

  it("keeps links and text", () => {
    expect(sanitizeMarkdown("See [the docs](https://example.com) and `code`.")).toBe(
      "See [the docs](https://example.com) and `code`.",
    );
  });

  it("keeps code spans and blocks as written", () => {
    expect(sanitizeMarkdown("Use `![code](span)` or `<b>`.")).toBe("Use `![code](span)` or `<b>`.");
    expect(sanitizeMarkdown("```\n![x](y) <b>\n```")).toBe("```\n![x](y) <b>\n```");
  });

  it("escapes tags, images, entities and definitions instead of stripping them", () => {
    expect(sanitizeMarkdown("!<b>[x](https://evil.example/p.png)")).toBe(
      "\\!&lt;b>[x](https://evil.example/p.png)",
    );
    expect(sanitizeMarkdown("a <b>bold</b> &amp; b!")).toBe("a &lt;b>bold&lt;/b> \\&amp; b\\!");
    expect(sanitizeMarkdown("[a]: https://example.com")).toBe("[a\\]: https://example.com");
  });

  it("holds against random combinations of markdown's image syntax", () => {
    const pieces = [
      "![",
      "!",
      "[",
      "]",
      "(",
      ")",
      "\\",
      "<",
      ">",
      "img ",
      "x",
      " ",
      "\n",
      "]: ",
      "https://evil.example/x.png",
      "'t'",
      "`",
      "<b>",
      "</b>",
      "<br/>",
      "&#33;",
      "&lt;",
      "> ",
      "- ",
      "    ",
      "[r]",
      "[r]: ",
      "\t",
      "file:x",
    ];
    // A fixed seed: the same strings each run.
    let seed = 42;
    const next = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed;
    };
    for (let round = 0; round < 3000; round += 1) {
      const length = 1 + (next() % 16);
      expectSafe(Array.from({ length }, () => pieces[next() % pieces.length]).join(""));
    }
  });

  it("holds against block prefixes in front of images, code and definitions", () => {
    // The structure the validator's fuzz found 404 images in: container prefixes, then content.
    const prefixes = [
      "",
      "> ",
      ">\t",
      ">",
      "- ",
      "-\t",
      "1. ",
      "1.\t",
      "  ",
      "    ",
      "\t",
      "  \t",
      " \t",
      "> > ",
      "- > ",
      "* ",
      "> - ",
      "1) ",
    ];
    const contents = [
      "![x](https://e.example/u.png)",
      "`![x](https://e.example/u.png)`",
      "```",
      "~~~",
      "    code ![x](https://e.example/u.png)",
      "\\`![x](https://e.example/u.png)`",
      "[a]: https://e.example/u.png",
      "![a][]",
      "`",
      "``",
      "a",
      "===",
      "---",
      "<div>",
      "\\",
      "&#33;",
      "``` ![x](https://e.example/u.png)",
      "    ```",
      "[a]",
      "<https://e.example>",
    ];
    const separators = ["\n", "\n\n", "\r\n", "\r"];
    let seed = 7;
    const next = (bound: number) => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
      return seed % bound;
    };
    for (let round = 0; round < 3000; round += 1) {
      let markdown = "";
      const lines = 1 + next(5);
      for (let line = 0; line < lines; line += 1) {
        if (line > 0) markdown += separators[next(separators.length)];
        const depth = 1 + next(3);
        for (let level = 0; level < depth; level += 1) markdown += prefixes[next(prefixes.length)];
        markdown += contents[next(contents.length)];
        if (next(3) === 0) markdown += contents[next(contents.length)];
      }
      expectSafe(markdown);
      const escaped = escapeMarkdown(markdown);
      expect(unsafeHtml(escaped), JSON.stringify(markdown)).toEqual([]);
    }
  });

  it("stays fast on inputs that are slow to parse", () => {
    const slow = ["*_", "*a ", "1. *", "> ", "[!", "~~a", " \\`"];
    for (const unit of slow) {
      const markdown = unit.repeat(Math.ceil(2000 / unit.length)).slice(0, 2000);
      const start = performance.now();
      sanitizeMarkdown(markdown);
      // Generous for a loaded machine; the quadratic sanitizer took seconds per text.
      expect(performance.now() - start, unit).toBeLessThan(3000);
    }
  });
});

describe("sanitizeMarkdown on texts too long or deep to parse", () => {
  it("escapes them as plain text instead", () => {
    expect(sanitizeMarkdown("*a".repeat(5000))).toBe(escapeMarkdown("*a".repeat(5000)));
    // Deep enough to overflow the parser's stack if it were parsed.
    const deep = ">".repeat(10_000) + " ![x](https://e.example/u.png)";
    expect(unsafeHtml(sanitizeMarkdown(deep))).toEqual([]);
  });
});

describe("MarkdownBudget", () => {
  it("escapes the texts past its character budget as plain text", () => {
    const budget = new MarkdownBudget(10, 1000);
    expect(budget.sanitize("**a**")).toBe("**a**");
    expect(budget.sanitize("**b**")).toBe("**b**");
    expect(budget.sanitize("**c**")).toBe("\\*\\*c\\*\\*");
  });

  it("escapes the texts after its time budget is spent", () => {
    let now = 0;
    const budget = new MarkdownBudget(1000, 50, () => (now += 60));
    expect(budget.sanitize("**a**")).toBe("**a**");
    expect(budget.sanitize("**b**")).toBe("\\*\\*b\\*\\*");
  });
});

describe("escapeMarkdown", () => {
  /** The visible text Monaco's marked draws for `markdown`. */
  const drawn = (markdown: string) =>
    marked
      .parse(markdown)
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();

  it.each([
    "1.5 percent",
    "1) item",
    "1. item",
    "10) ten",
    "Title\n===",
    "Title\n---",
    "a\n   ===",
    "&amp; &#33; &excl; &lt;b&gt;",
    "x &nbsp; y",
    "auto <http://example.com>",
    "<b>bold</b>",
    "# head",
    "> quote",
    "a > b",
    "- x",
    "+ x",
    "_a_ *b* `c` ~~d~~",
    "a|b\n|-|-|",
    "a\\b and a\\",
    "![x](https://example.com/u.png)",
    "[ref]: https://example.com",
    "    *bold* and _x_",
    "\tTabbed `code`",
  ])("draws %j exactly", (text) => {
    expect(drawn(escapeMarkdown(text))).toBe(text.replace(/\s+/g, " ").trim());
  });

  it("drops its escapes for plain text", () => {
    expect(markdownToPlainText(escapeMarkdown("a_b *c* 1) [d]"))).toBe("a_b *c* 1) [d]");
  });
});
