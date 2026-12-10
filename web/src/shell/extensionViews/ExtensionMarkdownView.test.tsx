// The host-drawn Markdown view: hostile Markdown renders inert, entries and the input box.
import type * as omnigent from "omnigent";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RailView } from "../railViews";
import { ExtensionMarkdownView } from "./ExtensionMarkdownView";
import { extensionLinkKind } from "./extensionMarkdown";

// The `@` menu's data: sessions and files come from the composer's hooks, faked here. The rows
// show only while a token is open, as the real listing does.
vi.mock("@/hooks/useMentionListings", () => ({
  useMentionListings: ({ mention }: { mention: { query: string } | null }) => ({
    mentionDir: "",
    mentionFilter: mention?.query ?? "",
    mentionEntries: [],
    sessionEntries: mention ? [{ id: "sess-fix", title: "Fix CI", isSubagent: false }] : [],
    mentionListingPending: false,
  }),
}));
vi.mock("@/hooks/useChildSessions", () => ({ useChildSessions: () => ({ children: [] }) }));
vi.mock("@/hooks/useWorkspaceChangedFiles", () => ({
  useWorkspaceEnvironment: () => ({ isLoading: false }),
}));
vi.mock("@/lib/agentLabels", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useFileMentionHarnesses: () => new Set<string>(),
}));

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

  it("keeps a draft per input, so another document's box starts empty", () => {
    const input = (name: string): omnigent.MarkdownViewInput => ({
      placeholder: "Add",
      submit: { command: "pub.md.comment", arguments: ["conv", name, 1] },
      draftKey: `conv/${name}`,
    });
    const first = viewWith({ kind: "markdown", markdown: "A", input: input("a") }).view;
    const { rerender } = render(
      <ExtensionMarkdownView view={first} conversationId="conv-drafts" />,
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "for A" } });
    const loading = { ...first, markdown: { kind: "loading" } } as unknown as RailView;
    rerender(<ExtensionMarkdownView view={loading} conversationId="conv-drafts" />);
    const second = {
      ...first,
      markdown: { kind: "markdown", markdown: "B", input: input("b") },
    } as unknown as RailView;
    rerender(<ExtensionMarkdownView view={second} conversationId="conv-drafts" />);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("");
    const again = {
      ...first,
      markdown: { kind: "markdown", markdown: "A", input: input("a") },
    } as unknown as RailView;
    rerender(<ExtensionMarkdownView view={again} conversationId="conv-drafts" />);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("for A");
  });

  it("opens a link in a new tab and never navigates the app when the popup is refused", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { view } = viewWith({
      kind: "markdown",
      markdown: "[web](https://example.com/page)",
      entries: [
        { id: "1", author: "A", markdown: "[js](javascript:alert(1)) [ok](https://example.com/e)" },
      ],
    });
    render(<ExtensionMarkdownView view={view} conversationId="conv-links" />);
    const before = window.location.href;
    const link = screen.getByRole("link", { name: "web" });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledWith("about:blank", "_blank");
    expect(window.location.href).toBe(before);
    expect(screen.getByText("js").tagName).toBe("SPAN");
    expect(screen.getByRole("link", { name: "ok" }).getAttribute("rel")).toBe(
      "noopener noreferrer",
    );
    open.mockRestore();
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

  it("tags a session with @ in the comment box and submits the tag after the text", async () => {
    const run = vi.fn(async (): Promise<{ ok: boolean; value?: unknown }> => ({
      ok: true,
      value: undefined,
    }));
    const { view } = viewWith(
      {
        kind: "markdown",
        markdown: "",
        input: {
          placeholder: "Comment",
          submitTitle: "Comment",
          submit: { command: "pub.md.comment", arguments: ["brief", 1] },
          mentions: { sessions: true },
        },
      },
      run,
    );
    render(<ExtensionMarkdownView view={view} conversationId="conv-mention" />);
    const box = screen.getByRole("textbox", { name: "Comment" }) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "@Fi" } });
    // The typed "Fi" is tinted inside the title, so the row is found by its accessible text.
    await act(async () => fireEvent.mouseDown(screen.getByRole("option", { name: /Fix CI/ })));
    await act(async () => fireEvent.click(screen.getByRole("option", { name: /Fix CI/ })));
    expect(box.value).toBe("@Fix CI ");
    fireEvent.change(box, { target: { value: `${box.value}please look` } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Comment" })));
    expect(run).toHaveBeenLastCalledWith("pub.md.comment", [
      "brief",
      1,
      "@Fix CI please look",
      [{ kind: "session", id: "sess-fix", title: "Fix CI", token: "@Fix CI", subagent: false }],
    ]);
  });

  it("keeps the plain comment box, with no @ menu and the old arguments, when mentions are not asked for", async () => {
    const run = vi.fn(async (): Promise<{ ok: boolean; value?: unknown }> => ({
      ok: true,
      value: undefined,
    }));
    const { view } = viewWith(
      {
        kind: "markdown",
        markdown: "",
        input: {
          placeholder: "Comment",
          submit: { command: "pub.md.comment", arguments: ["brief"] },
        },
      },
      run,
    );
    render(<ExtensionMarkdownView view={view} conversationId="conv-plain" />);
    const box = screen.getByRole("textbox", { name: "Comment" }) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "@Fi" } });
    expect(screen.queryByText("Fix CI")).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send" })));
    expect(run).toHaveBeenLastCalledWith("pub.md.comment", ["brief", "@Fi"]);
  });

  it("draws an entry's mention tokens as mentions, outside code", () => {
    const { view } = viewWith({
      kind: "markdown",
      markdown: "",
      entries: [
        {
          id: "c1",
          author: "You",
          authorKind: "You",
          markdown: "Ask @Fix CI about `@Fix CI` and @Fix CI.",
          mentionTokens: ["@Fix CI"],
        },
      ],
    });
    const { container } = render(<ExtensionMarkdownView view={view} conversationId="conv-entry" />);
    const marks = [...container.querySelectorAll("li span.text-brand-accent")].map(
      (node) => node.textContent,
    );
    expect(marks).toEqual(["@Fix CI", "@Fix CI"]);
    expect(container.querySelector("li code")?.textContent).toBe("@Fix CI");
  });
});
