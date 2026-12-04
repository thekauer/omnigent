// The host-drawn Markdown view: hostile Markdown renders inert, entries and the input box.
import type * as omnigent from "omnigent";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RailView } from "../railViews";
import { ExtensionMarkdownView } from "./ExtensionMarkdownView";
import { extensionLinkKind } from "./extensionMarkdown";

afterEach(cleanup);

function viewWith(
  content: omnigent.MarkdownViewContent,
  runCommandForResult = vi.fn(async (): Promise<{ ok: boolean; value?: unknown }> => ({
    ok: true,
    value: undefined,
  })),
) {
  const runCommand = vi.fn();
  const view = {
    id: "pub.md.view",
    host: { runCommand, runCommandForResult },
    markdown: content,
    markdownBySession: new Map(),
  } as unknown as RailView;
  return { view, runCommand, runCommandForResult };
}

const HOSTILE = `# Title

<script>window.hacked = 1</script>
<img src="https://tracker.example.com/pixel.png" onerror="window.hacked = 2">
<a href="javascript:alert(1)">raw link</a>
<div style="position:fixed;inset:0" id="root">overlay</div>

[js link](javascript:alert(1)) [data link](data:text/html,x) [vb](vbscript:x)
[relative](/c/other) [hash](#root) [web](https://example.com/page) [mail](mailto:a@example.com)

![remote image](https://tracker.example.com/img.png)

Footnote[^1].

[^1]: The note.

- [x] done task

| a | b |
|:--|--:|
| 1 | 2 |

\`\`\`js
console.log(1)
\`\`\`
`;

describe("ExtensionMarkdownView", () => {
  it("renders Markdown strictly: no raw HTML, no images, safe links only, no ids", () => {
    const { view } = viewWith({ kind: "markdown", markdown: HOSTILE });
    const { container } = render(<ExtensionMarkdownView view={view} conversationId="conv" />);
    const doc = container.querySelector('[data-slot="extension-markdown-document"]')!;
    expect(doc.querySelector("h1")?.textContent).toBe("Title");
    expect(doc.querySelectorAll("script, img, iframe, style, div[style], [onerror]")).toHaveLength(
      0,
    );
    expect(doc.innerHTML).not.toMatch(/javascript:|data:text|vbscript:|onerror|tracker\.example/);
    expect(
      doc.firstElementChild!.querySelectorAll("[id], [name], [class]:not(code):not(ul):not(li)"),
    ).toHaveLength(0);
    // The only style is the one react-markdown writes for a column's alignment.
    for (const styled of doc.querySelectorAll("[style]")) {
      expect(["TH", "TD"]).toContain(styled.tagName);
      expect(styled.getAttribute("style")).toMatch(/^text-align: (left|right|center);$/);
    }
    expect(doc.textContent).not.toContain("overlay");
    expect(doc.textContent).toContain("[remote image]");
    const links = [...doc.querySelectorAll("a")].map((link) => [
      link.textContent,
      link.getAttribute("href"),
      link.getAttribute("target"),
      link.getAttribute("rel"),
    ]);
    expect(links).toEqual([
      ["web", "https://example.com/page", "_blank", "noopener noreferrer"],
      ["mail", "mailto:a@example.com", null, "noopener noreferrer"],
    ]);
    // Unsafe and relative links are text.
    for (const text of ["js link", "data link", "vb", "relative", "hash"]) {
      expect(screen.getByText(text).tagName).toBe("SPAN");
    }
    expect(doc.querySelector('input[type="checkbox"]')).toHaveProperty("disabled", true);
    expect(doc.querySelector("table")).not.toBeNull();
    expect(doc.querySelector("pre code")?.textContent).toContain("console.log(1)");
    expect((window as { hacked?: number }).hacked).toBeUndefined();
  });

  it("classifies link schemes", () => {
    expect(extensionLinkKind("https://x.example")).toBe("web");
    expect(extensionLinkKind("HTTP://x.example")).toBe("web");
    expect(extensionLinkKind("mailto:a@example.com")).toBe("mail");
    for (const href of ["javascript:x", "//x.example", "/x", "#x", "ftp://x", undefined]) {
      expect(extensionLinkKind(href)).toBeUndefined();
    }
  });

  it("draws the title, back link, message action and entries", () => {
    const { view, runCommand } = viewWith({
      kind: "markdown",
      title: "Brief",
      description: "Version 3",
      back: { title: "All artifacts", command: { command: "pub.md.back", arguments: [] } },
      message: {
        text: "Changed meanwhile",
        severity: "warning",
        action: { title: "Reload", command: { command: "pub.md.reload", arguments: ["brief"] } },
      },
      markdown: "Body",
      entriesTitle: "Comments",
      entries: [
        {
          id: "1",
          author: "agent:claude",
          authorKind: "Agent",
          markdown: "**bold** <b>raw</b>",
          badge: "New",
          timestamp: "2026-12-04T10:00:00Z",
        },
        { id: "2", author: "me@example.com", authorKind: "You", markdown: "plain" },
      ],
    });
    const { container } = render(<ExtensionMarkdownView view={view} conversationId="conv" />);
    expect(screen.getByRole("heading", { name: "Brief" })).toBeTruthy();
    expect(screen.getByText("Version 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /All artifacts/ }));
    expect(runCommand).toHaveBeenLastCalledWith("pub.md.back", []);
    expect(screen.getByRole("alert").textContent).toContain("Changed meanwhile");
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(runCommand).toHaveBeenLastCalledWith("pub.md.reload", ["brief"]);
    const entries = container.querySelectorAll('[data-slot="extension-markdown-entry"]');
    expect(entries).toHaveLength(2);
    expect(entries[0].textContent).toContain("New");
    expect(entries[0].querySelector("strong")?.textContent).toBe("bold");
    expect(entries[0].querySelector("b")).toBeNull();
    expect(entries[0].querySelector("time")).not.toBeNull();
  });

  it("submits the input with the text appended, clears it on success and keeps it on refusal", async () => {
    let answer: { ok: boolean; value?: unknown } = { ok: true, value: false };
    const run = vi.fn(async () => answer);
    const { view } = viewWith(
      {
        kind: "markdown",
        markdown: "",
        input: {
          placeholder: "Add a comment",
          submitTitle: "Comment",
          submit: { command: "pub.md.comment", arguments: ["brief"] },
          maxLength: 20,
        },
      },
      run,
    );
    render(<ExtensionMarkdownView view={view} conversationId="conv-input" />);
    const box = screen.getByRole("textbox", { name: "Add a comment" }) as HTMLTextAreaElement;
    const button = screen.getByRole("button", { name: "Comment" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(box, { target: { value: "x".repeat(30) } });
    expect(box.value).toHaveLength(20);
    fireEvent.change(box, { target: { value: "first" } });
    await act(async () => fireEvent.click(button));
    expect(run).toHaveBeenLastCalledWith("pub.md.comment", ["brief", "first"]);
    expect(box.value).toBe("first");
    answer = { ok: false };
    await act(async () => fireEvent.keyDown(box, { key: "Enter", ctrlKey: true }));
    expect(box.value).toBe("first");
    answer = { ok: true, value: { id: 3 } };
    await act(async () => fireEvent.click(button));
    await waitFor(() => expect(box.value).toBe(""));
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("disables the input while busy or disabled", () => {
    const { view } = viewWith({
      kind: "markdown",
      markdown: "",
      input: { placeholder: "Add", submit: { command: "pub.md.comment" }, busy: true },
    });
    render(<ExtensionMarkdownView view={view} conversationId="conv-busy" />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "hi" } });
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("draws loading, and another session's snapshot in a grid cell", () => {
    const view = {
      id: "pub.md.view",
      host: { runCommand: vi.fn() },
      markdown: { kind: "markdown", sessionId: "a", markdown: "Doc of A" },
      markdownBySession: new Map([
        ["b", { kind: "markdown", sessionId: "b", markdown: "Doc of B" }],
      ]),
    } as unknown as RailView;
    render(<ExtensionMarkdownView view={view} conversationId="b" />);
    expect(screen.getByText("Doc of B")).toBeTruthy();
    cleanup();
    render(<ExtensionMarkdownView view={view} conversationId="c" />);
    expect(screen.queryByText(/Doc of/)).toBeNull();
  });
});
