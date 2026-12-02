// A code block's strip follows the menu registry: a third party's entry that is contributed after
// the block first drew (an extension that activates later) appears in its strip without a remount.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MessageResponse } from "@/components/ai-elements/message";
import { MenuIds } from "@/menus/menuItems";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { startExtensionHost } from "@/vscodeExtensions/extensionHost";

import { CodeBlockMessageScope } from "./codeBlockStripMenu";

const runtime = startExtensionHost();
const MESSAGE = { sessionId: "sess_live", messageId: "msg_live" };

let removeContributions: (() => void) | undefined;
let disposeCommands: { dispose: () => void }[] = [];

afterEach(() => {
  cleanup();
  for (const disposable of disposeCommands) disposable.dispose();
  disposeCommands = [];
  removeContributions?.();
  removeContributions = undefined;
  vi.restoreAllMocks();
});

describe("a code block's strip follows the registry", () => {
  it("draws an entry contributed after the block first drew", async () => {
    render(
      <CodeBlockMessageScope sessionId={MESSAGE.sessionId} messageId={MESSAGE.messageId}>
        <MessageResponse>{"```python\nprint('hi')\n```"}</MessageResponse>
      </CodeBlockMessageScope>,
    );
    expect(screen.queryByRole("button", { name: "Tag later" })).toBeNull();

    const tagged = vi.fn();
    const { contributions, warnings } = parseContributions("acme.late", {
      commands: [{ command: "acme.late.tag", title: "Tag later" }],
      menus: { [MenuIds.chatCodeBlockTitle]: [{ command: "acme.late.tag", group: "acme@0" }] },
    });
    expect(warnings).toEqual([]);
    disposeCommands = [runtime.commands.register("acme.late", "acme.late.tag", tagged)];
    act(() => {
      removeContributions = runtime.menus.addExtension("acme.late", contributions);
    });

    expect(await screen.findByRole("button", { name: "Tag later" })).toBeInTheDocument();
  });
});
