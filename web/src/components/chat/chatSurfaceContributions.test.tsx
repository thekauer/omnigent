// Third-party entries on the message toolbar, the code block strip and the selection popup
// (menus plan MN7): each entry is drawn in its surface and runs with the surface's args, the
// settings hide a built-in entry through the same registry, and the built-in commands run what
// the drawn surface offers.
import { createRef } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MessageResponse } from "@/components/ai-elements/message";
import { NO_MENU_CUSTOMIZATIONS, type MenuCustomization } from "@/menus/menuCustomizations";
import { runMenuEntry } from "@/menus/menuRunner";
import { MenuIds } from "@/menus/menuItems";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { startExtensionHost } from "@/vscodeExtensions/extensionHost";
import { readCodeBlockWordWrap, CODE_BLOCK_WORD_WRAP_STORAGE_KEY } from "@/lib/codeWrapPreferences";
import { chatCommandId, runCodeBlockAction } from "@/workbench/chatCommands";

import { CodeBlockMessageScope } from "./codeBlockStripMenu";
import {
  MessageToolbarItems,
  messageToolbarKeys,
  resolveMessageToolbar,
} from "./messageToolbarMenu";
import { SelectionPopup } from "./SelectionPopup";

const runtime = startExtensionHost();
const tagged = vi.fn();
const MESSAGE = { sessionId: "sess_chat", messageId: "msg_chat" };
const TOOLBAR_FACTS = {
  role: "user" as const,
  pending: false,
  canCopy: true,
  canEdit: false,
  canFork: false,
  canRetry: false,
};

let removeContributions: (() => void) | undefined;
let disposeCommands: { dispose: () => void }[] = [];

beforeEach(() => {
  tagged.mockClear();
  const { contributions, warnings } = parseContributions("acme.chat", {
    commands: [{ command: "acme.chat.tag", title: "Tag message" }],
    menus: {
      [MenuIds.chatMessageTitle]: [{ command: "acme.chat.tag", group: "acme@0" }],
      [MenuIds.chatCodeBlockTitle]: [{ command: "acme.chat.tag", group: "acme@0" }],
      [MenuIds.chatSelection]: [{ command: "acme.chat.tag", group: "acme@0" }],
    },
  });
  expect(warnings).toEqual([]);
  removeContributions = runtime.menus.addExtension("acme.chat", contributions);
  disposeCommands = [runtime.commands.register("acme.chat", "acme.chat.tag", tagged)];
});

afterEach(() => {
  cleanup();
  for (const disposable of disposeCommands) disposable.dispose();
  removeContributions?.();
  runtime.menus.setCustomizations(NO_MENU_CUSTOMIZATIONS);
  localStorage.removeItem(CODE_BLOCK_WORD_WRAP_STORAGE_KEY);
  window.getSelection()?.removeAllRanges();
  vi.restoreAllMocks();
});

describe("third-party entries on the chat surfaces", () => {
  it("runs a message toolbar entry with the message's args", async () => {
    render(
      <MessageToolbarItems
        items={resolveMessageToolbar(TOOLBAR_FACTS)}
        args={{ ...MESSAGE, role: "user" }}
        overrides={messageToolbarKeys(TOOLBAR_FACTS)}
        renderBuiltIn={() => null}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Tag message" }));
    await vi.waitFor(() => expect(tagged).toHaveBeenCalledTimes(1));
    expect(tagged).toHaveBeenCalledWith({ ...MESSAGE, role: "user" });
  });

  it("runs a code block entry with the block's session, message, language and code", async () => {
    render(
      <CodeBlockMessageScope sessionId={MESSAGE.sessionId} messageId={MESSAGE.messageId}>
        <MessageResponse>{"```python\nprint('hi')\n```"}</MessageResponse>
      </CodeBlockMessageScope>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Tag message" }));
    await vi.waitFor(() => expect(tagged).toHaveBeenCalledTimes(1));
    expect(tagged).toHaveBeenCalledWith({
      sessionId: MESSAGE.sessionId,
      messageId: MESSAGE.messageId,
      language: "python",
      code: expect.stringContaining("print('hi')") as unknown,
    });
  });

  it("draws no code block entry outside a message, where its args have no ids", () => {
    render(<MessageResponse>{"```python\nprint('hi')\n```"}</MessageResponse>);
    expect(screen.queryByRole("button", { name: "Tag message" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copy Code" })).toBeInTheDocument();
  });

  it("offers no code block command for a block outside a message", async () => {
    render(<MessageResponse>{"```python\nprint('hi')\n```"}</MessageResponse>);
    await expect(
      runCodeBlockAction("omnigent.chat.copyCode", "copyCode", {
        ...MESSAGE,
        language: "python",
        code: "print('hi')",
      }),
    ).rejects.toThrow("the code block is not open here");
  });

  it("passes a message entry's args to its command frozen, as the menu runner hands them over", async () => {
    const seen: unknown[] = [];
    const execute = vi.fn(async (_command: string, args: readonly unknown[]) => {
      seen.push(...args);
    });
    await runMenuEntry(
      runtime.menus,
      { menuId: MenuIds.chatMessageTitle, path: ["acme.chat.tag"] },
      { lookup: () => undefined },
      { ...MESSAGE, role: "user" },
      execute,
    );
    expect(execute).toHaveBeenCalledOnce();
    expect(Object.isFrozen(seen[0])).toBe(true);
    expect(seen[0]).toEqual({ ...MESSAGE, role: "user" });
  });

  it("draws no third-party selection entry for a popup with no session (a pending side chat)", () => {
    const containerRef = createRef<HTMLDivElement>();
    render(
      <>
        <div ref={containerRef}>Selected words</div>
        <SelectionPopup containerRef={containerRef} sessionId={null} onReply={vi.fn()} />
      </>,
    );
    const range = document.createRange();
    range.selectNodeContents(containerRef.current!);
    range.getBoundingClientRect = () => new DOMRect(10, 30, 80, 20);
    window.getSelection()!.addRange(range);
    fireEvent(document, new Event("selectionchange"));

    expect(screen.getByRole("button", { name: "Reply ↵" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tag message" })).toBeNull();
  });

  it("runs a selection entry with the session and the selected text", async () => {
    const containerRef = createRef<HTMLDivElement>();
    render(
      <>
        <div ref={containerRef}>Selected words</div>
        <SelectionPopup
          containerRef={containerRef}
          sessionId={MESSAGE.sessionId}
          onReply={vi.fn()}
        />
      </>,
    );
    const range = document.createRange();
    range.selectNodeContents(containerRef.current!);
    range.getBoundingClientRect = () => new DOMRect(10, 30, 80, 20);
    window.getSelection()!.addRange(range);
    fireEvent(document, new Event("selectionchange"));

    fireEvent.click(screen.getByRole("button", { name: "Tag message" }));
    await vi.waitFor(() => expect(tagged).toHaveBeenCalledTimes(1));
    expect(tagged).toHaveBeenCalledWith({ sessionId: MESSAGE.sessionId, text: "Selected words" });
  });
});

describe("workbench.menus.customizations on the code block strip", () => {
  it("hides a built-in strip control through the registry, and the others stay", () => {
    const hideCopy: MenuCustomization = {
      hidden: [{ pattern: chatCommandId("copyCode") }],
      order: new Map(),
    };
    runtime.menus.setCustomizations(new Map([[MenuIds.chatCodeBlockTitle, hideCopy]]));
    render(
      <CodeBlockMessageScope sessionId={MESSAGE.sessionId} messageId={MESSAGE.messageId}>
        <MessageResponse>{"```python\nprint('hi')\n```"}</MessageResponse>
      </CodeBlockMessageScope>,
    );
    expect(screen.queryByRole("button", { name: "Copy Code" })).toBeNull();
    expect(screen.getByRole("button", { name: "Toggle word wrap" })).toBeInTheDocument();
  });
});

describe("built-in chat commands for code blocks and the selection", () => {
  it("toggles word wrap through omnigent.chat.toggleCodeWrap for an open block", async () => {
    render(
      <CodeBlockMessageScope sessionId={MESSAGE.sessionId} messageId={MESSAGE.messageId}>
        <MessageResponse>{"```python\nprint('hi')\n```"}</MessageResponse>
      </CodeBlockMessageScope>,
    );
    const before = readCodeBlockWordWrap();
    await runtime.commands.execute(
      chatCommandId("toggleCodeWrap"),
      [{ ...MESSAGE, language: "python", code: "print('hi')\n" }],
      () => {},
    );
    expect(readCodeBlockWordWrap()).toBe(!before);
  });

  it("refuses a code block command for a block that is not open", async () => {
    await expect(
      runtime.commands.execute(
        chatCommandId("copyCode"),
        [{ ...MESSAGE, language: "", code: "closed" }],
        () => {},
      ),
    ).rejects.toThrow("the code block is not open here");
  });

  it("refuses a selection command when no popup is shown", async () => {
    await expect(
      runtime.commands.execute(
        chatCommandId("reply"),
        [{ sessionId: MESSAGE.sessionId, text: "nothing selected" }],
        () => {},
      ),
    ).rejects.toThrow("the selection is not open here");
  });
});
