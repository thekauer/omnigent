// The chat menus under each mount's product menus policy (menus plan, "Product control", MN7):
// `hidden`, `hiddenCommands`, `replace` (in place), `lock` and `contributions` deny reach the
// selection popup, the code block strip, the message toolbar and the chat header, and two mounts
// with two policies draw their own menus.
import type * as ExtensionHostModule from "@/vscodeExtensions/extensionHost";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import chatManifest from "@/builtinExtensions/omnigent.chat/package.json";
import sessionsManifest from "@/builtinExtensions/omnigent.sessions/package.json";
import { MenuIds } from "@/menus/menuItems";
import type { MenuCustomizations, MenuIdRule } from "@/menus/menuCustomizations";
import { MenuRegistry } from "@/menus/menuRegistry";
import type { ProductMenusConfig } from "@/menus/productMenus";
import { resolveChatTitle } from "@/shell/chatTitleMenu";
import { resolveMessageToolbar } from "./messageToolbarMenu";
import { resolveCodeBlockStrip, CodeBlockStripItems } from "./codeBlockStripMenu";
import { SelectionPopup } from "./SelectionPopup";
import { CommandRegistry } from "@/vscodeExtensions/commands";
import { ContextKeyService } from "@/vscodeExtensions/contextKeys";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { createWorkbenchScope, WorkbenchScopeProvider } from "@/workbench/workbenchScope";

const runtime = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@/vscodeExtensions/extensionHost", async (importOriginal) => ({
  ...(await importOriginal<typeof ExtensionHostModule>()),
  currentExtensionHost: () => runtime.current,
}));

const TOOLS = "acme.tools";
const NOTE = "acme.tools.note";
const RULE = (pattern: string): MenuIdRule => ({ pattern }) as MenuIdRule;

/** A runtime with the built-in chat and session extensions and a third party in every chat menu. */
function startRuntime(): MenuRegistry {
  const menus = new MenuRegistry();
  menus.addExtension(
    "omnigent.chat",
    parseContributions("omnigent.chat", chatManifest.contributes, { builtIn: true }).contributions,
    { builtIn: true },
  );
  menus.addExtension(
    "omnigent.sessions",
    parseContributions("omnigent.sessions", sessionsManifest.contributes, { builtIn: true })
      .contributions,
    { builtIn: true },
  );
  const chatMenus = {
    [MenuIds.chatSelection]: [{ command: NOTE }],
    [MenuIds.chatCodeBlockTitle]: [{ command: NOTE }],
    [MenuIds.chatMessageTitle]: [{ command: NOTE }],
    [MenuIds.chatTitle]: [{ command: NOTE }],
  };
  menus.addExtension(
    TOOLS,
    parseContributions(TOOLS, {
      commands: [{ command: NOTE, title: "Note" }],
      menus: chatMenus,
    }).contributions,
  );
  // A replacement must be a registered command (an unregistered target closes the item).
  const commands = new CommandRegistry();
  commands.register(TOOLS, NOTE, vi.fn());
  runtime.current = {
    menus,
    commands,
    contextKeys: new ContextKeyService(),
    isCommandEnabled: () => true,
  };
  return menus;
}

afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
  runtime.current = undefined;
});

const ids = (items: readonly { id: string }[]) => items.map((item) => item.id);

const CHAT_FACTS = {
  owner: true,
  archived: false,
  canShare: true,
  canFork: true,
};
const MESSAGE_FACTS = {
  role: "assistant" as const,
  pending: false,
  canCopy: true,
  canEdit: false,
  canFork: true,
  canRetry: false,
};
const CODE_FACTS = { language: "ts", canRunInShell: true, wrap: false };

describe("chat menus under a product policy (resolved)", () => {
  it("draws every chat menu's built-in items without a policy", () => {
    startRuntime();
    expect(ids(resolveChatTitle(CHAT_FACTS))).toEqual(
      expect.arrayContaining(["omnigent.session.share", "omnigent.session.fork"]),
    );
    expect(ids(resolveMessageToolbar(MESSAGE_FACTS))).toContain("omnigent.chat.forkFromHere");
    expect(ids(resolveCodeBlockStrip(CODE_FACTS))).toContain("omnigent.chat.copyCode");
  });

  it.each<[string, ProductMenusConfig, string]>([
    ["hidden", { hidden: ["chat/title:omnigent.session.share"] }, "omnigent.session.share"],
    ["hiddenCommands", { hiddenCommands: ["omnigent.session.share"] }, "omnigent.session.share"],
  ])("hides a chat header item through %s", (_name, product, hidden) => {
    startRuntime();
    expect(ids(resolveChatTitle(CHAT_FACTS, product))).not.toContain(hidden);
    expect(ids(resolveChatTitle(CHAT_FACTS, product))).toContain("omnigent.session.fork");
  });

  it("hides a message toolbar item and a code block item by their menu", () => {
    startRuntime();
    const message: ProductMenusConfig = {
      hidden: ["chat/message/title:omnigent.chat.copyMessage"],
    };
    expect(ids(resolveMessageToolbar(MESSAGE_FACTS, message))).not.toContain(
      "omnigent.chat.copyMessage",
    );
    const code: ProductMenusConfig = { hiddenCommands: ["omnigent.chat.copyCode"] };
    expect(ids(resolveCodeBlockStrip(CODE_FACTS, code))).not.toContain("omnigent.chat.copyCode");
    // The hide names one menu: the same command stays in the other menus it is offered in.
    expect(ids(resolveCodeBlockStrip(CODE_FACTS, message))).toContain("omnigent.chat.copyCode");
  });

  it("replaces a built-in item in place with the product's command", () => {
    startRuntime();
    const product: ProductMenusConfig = { replace: { "omnigent.session.fork": NOTE } };
    const items = resolveChatTitle(CHAT_FACTS, product);
    const replaced = items.find((item) => item.id === NOTE);
    expect(replaced).toBeDefined();
    expect(replaced?.builtIn).toBeFalsy();
    expect(ids(items).indexOf(NOTE)).toBe(
      ids(resolveChatTitle(CHAT_FACTS)).indexOf("omnigent.session.fork"),
    );
  });

  it("denies a third party's entries in a menu the product's contributions name", () => {
    startRuntime();
    const product: ProductMenusConfig = {
      contributions: { "chat/message/title": { deny: [TOOLS] } },
    };
    expect(ids(resolveMessageToolbar(MESSAGE_FACTS))).toContain(NOTE);
    expect(ids(resolveMessageToolbar(MESSAGE_FACTS, product))).not.toContain(NOTE);
    expect(ids(resolveMessageToolbar(MESSAGE_FACTS, product))).toContain(
      "omnigent.chat.copyMessage",
    );
    expect(ids(resolveChatTitle(CHAT_FACTS, product))).toContain(NOTE);
  });

  it("keeps a menu the product locks from the user's hiding", () => {
    const menus = startRuntime();
    const userHides: MenuCustomizations = new Map([
      [MenuIds.chatCodeBlockTitle, { hidden: [RULE("omnigent.chat.copyCode")], order: new Map() }],
    ]);
    menus.setCustomizations(userHides, new Map());
    expect(ids(resolveCodeBlockStrip(CODE_FACTS))).not.toContain("omnigent.chat.copyCode");
    expect(
      ids(resolveCodeBlockStrip(CODE_FACTS, { lock: [MenuIds.chatCodeBlockTitle] })),
    ).toContain("omnigent.chat.copyCode");
  });
});

describe("the selection popup under two mounts' policies", () => {
  function renderPopup(product: ProductMenusConfig) {
    const scope = createWorkbenchScope(`/selection-${Math.random()}`, "selection");
    scope.productMenus.set(product);
    scope.overlayRoot.set(document.body);
    const containerRef = createRef<HTMLDivElement>();
    const view = render(
      <WorkbenchScopeProvider scope={scope}>
        <div ref={containerRef}>Selected message</div>
        <SelectionPopup containerRef={containerRef} sessionId="session-1" onReply={vi.fn()} />
      </WorkbenchScopeProvider>,
    );
    const range = document.createRange();
    range.selectNodeContents(containerRef.current!);
    range.getBoundingClientRect = () => new DOMRect(10, 30, 80, 20);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    fireEvent(document, new Event("selectionchange"));
    return view;
  }

  it("hides Reply in the mount whose policy hides it, and keeps it in the other", () => {
    startRuntime();
    const hiding = renderPopup({ hidden: ["chat/selection:omnigent.chat.reply"] });
    expect(screen.queryByRole("button", { name: /Reply/ })).toBeNull();
    hiding.unmount();
    renderPopup({});
    expect(screen.getByRole("button", { name: /Reply/ })).not.toBeNull();
  });

  it("replaces Reply in place and denies the third party's Note in a mount that denies it", () => {
    startRuntime();
    renderPopup({ replace: { "omnigent.chat.reply": NOTE } });
    expect(screen.getByRole("button", { name: "Note" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: /Reply/ })).toBeNull();
    cleanup();
    renderPopup({ contributions: { "chat/selection": { deny: [TOOLS] } } });
    expect(screen.queryByRole("button", { name: "Note" })).toBeNull();
    expect(screen.getByRole("button", { name: /Reply/ })).not.toBeNull();
  });

  it("draws the built-in Reply when no policy is set (stock)", () => {
    startRuntime();
    renderPopup({});
    expect(screen.getByRole("button", { name: /Reply/ })).not.toBeNull();
  });
});

describe("the code block strip under a product policy", () => {
  it("hides a built-in item in one mount and keeps it in another", () => {
    startRuntime();
    const renderStrip = (product: ProductMenusConfig) => {
      const scope = createWorkbenchScope(`/strip-${Math.random()}`, "strip");
      scope.productMenus.set(product);
      return render(
        <WorkbenchScopeProvider scope={scope}>
          <CodeBlockStripItems
            code="const a = 1;"
            language="ts"
            canRunInShell
            wrap={false}
            renderBuiltIn={(item) => <button type="button">{item.title}</button>}
          />
        </WorkbenchScopeProvider>,
      );
    };
    const hiding = renderStrip({ hiddenCommands: ["omnigent.chat.copyCode"] });
    expect(screen.queryByRole("button", { name: "Copy Code" })).toBeNull();
    hiding.unmount();
    renderStrip({});
    expect(screen.getByRole("button", { name: "Copy Code" })).not.toBeNull();
  });
});
