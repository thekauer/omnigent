// Characterization of the chat code block strip (menus plan MN7): the Wrap, Open in a new shell,
// Copy and Download controls, their order, labels, icons, disabled states and DOM attributes,
// captured from the code before its items move to the `chat/codeBlock/title` menu. The snapshots
// must stay equal.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CODE_BLOCK_WORD_WRAP_STORAGE_KEY } from "@/lib/codeWrapPreferences";
import { ShellCommandContext } from "@/shell/ShellCommandContext";

import { MessageResponse } from "./message";

afterEach(() => {
  localStorage.removeItem(CODE_BLOCK_WORD_WRAP_STORAGE_KEY);
  cleanup();
  vi.restoreAllMocks();
});

const BASH = "```bash\nprintf 'hello\\n'\npwd\n```";
const PYTHON = "```python\nprint('hi')\n```";

/** The strip: the overlay row of controls over one code block. */
function stripHtml(container: HTMLElement): string {
  const block = container.querySelector(".chat-code-block");
  expect(block).not.toBeNull();
  const strip = block!.querySelector(":scope > div.absolute");
  expect(strip).not.toBeNull();
  return strip!.outerHTML;
}

/** The Streamdown header row and the native download button, outside the strip. */
function headerHtml(container: HTMLElement): string {
  const header = container.querySelector('[data-streamdown="code-block-header"]');
  expect(header).not.toBeNull();
  return header!.outerHTML;
}

describe("code block strip (characterization)", () => {
  it("a shell block with the shell action: Wrap, Open in a new shell, Copy (Download is Streamdown's header button, outside the strip)", async () => {
    const { container } = render(
      <ShellCommandContext.Provider value={{ open: vi.fn(), disabled: false }}>
        <MessageResponse allowShellCommands>{BASH}</MessageResponse>
      </ShellCommandContext.Provider>,
    );
    await screen.findByRole("button", { name: "Open in a new shell" });
    expect(stripHtml(container)).toMatchSnapshot();
    expect(headerHtml(container)).toMatchSnapshot();
    expect(container.querySelector(".chat-code-block")).toHaveClass(
      "[&_[data-streamdown=code-block-header]]:pr-32",
    );
  });

  it("a shell block with the shell action disabled while streaming: the action greyed", async () => {
    const { container } = render(
      <ShellCommandContext.Provider value={{ open: vi.fn(), disabled: false }}>
        <MessageResponse allowShellCommands isStreaming mode="static">
          {BASH}
        </MessageResponse>
      </ShellCommandContext.Provider>,
    );
    const shell = await screen.findByRole("button", { name: "Open in a new shell" });
    expect(shell).toBeDisabled();
    expect(stripHtml(container)).toMatchSnapshot();
  });

  it("a non-shell block: Wrap and Copy, no shell action (Download stays in the header)", async () => {
    const { container } = render(<MessageResponse>{PYTHON}</MessageResponse>);
    await screen.findByRole("button", { name: "Copy Code" });
    expect(screen.queryByRole("button", { name: "Open in a new shell" })).toBeNull();
    expect(stripHtml(container)).toMatchSnapshot();
    expect(headerHtml(container)).toMatchSnapshot();
  });

  it("the wrap toggle when word wrap is off: aria-pressed false and the other title", async () => {
    localStorage.setItem(CODE_BLOCK_WORD_WRAP_STORAGE_KEY, "false");
    const { container } = render(<MessageResponse>{PYTHON}</MessageResponse>);
    const toggle = await screen.findByRole("button", { name: "Toggle word wrap" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(stripHtml(container)).toMatchSnapshot();
  });
});
