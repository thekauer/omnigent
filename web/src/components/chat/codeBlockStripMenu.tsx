// A chat code block's strip (menus plan MN7): the `chat/codeBlock/title` entries. The built-in
// controls draw with the code block's own markup (`renderBuiltIn`); a third party's entries draw
// only where the block sits in a message, since their args need its session and message ids.
import { createContext, type ReactNode, useContext, useLayoutEffect, useMemo, useRef } from "react";

import chatManifest from "@/builtinExtensions/omnigent.chat/package.json";
import {
  resolveBuiltInMenu,
  type BuiltInMenuSource,
  useMountProductMenus,
} from "@/menus/builtInMenuList";
import { CODE_BLOCK_LABELS, MenuIds } from "@/menus/menuItems";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import type { ProductMenusConfig } from "@/menus/productMenus";
import { ToolbarItems } from "@/menus/ToolbarItems";
import { type CodeBlockActions, setCodeBlockActions } from "@/workbench/chatCommands";
import { useWorkbenchScope } from "@/workbench/workbenchScope";

const CHAT_SOURCE: BuiltInMenuSource = {
  extensionId: "omnigent.chat",
  contributes: chatManifest.contributes,
};

/** The message a code block is drawn in; null outside a message (no third-party entries). */
export interface CodeBlockMessage {
  readonly sessionId: string;
  readonly messageId: string;
}

export const CodeBlockMessageContext = createContext<CodeBlockMessage | null>(null);

/** Provides the message a bubble's code blocks are drawn in; no session means no third-party entries. */
export function CodeBlockMessageScope({
  sessionId,
  messageId,
  children,
}: {
  sessionId: string | null | undefined;
  messageId: string;
  children: ReactNode;
}): ReactNode {
  const message = useMemo(
    () => (sessionId ? { sessionId, messageId } : null),
    [sessionId, messageId],
  );
  return (
    <CodeBlockMessageContext.Provider value={message}>{children}</CodeBlockMessageContext.Provider>
  );
}

/** The strip's entries for one block, built-in and third-party, in order. */
export function resolveCodeBlockStrip(
  facts: {
    language: string;
    canRunInShell: boolean;
    wrap: boolean;
  },
  product?: ProductMenusConfig,
): readonly ResolvedMenuItem[] {
  return resolveBuiltInMenu(
    MenuIds.chatCodeBlockTitle,
    CHAT_SOURCE,
    {
      chatCodeBlockLanguage: facts.language,
      "omnigent.chat.canRunInShell": facts.canRunInShell,
      "omnigent.chat.codeWrap": facts.wrap,
    },
    product,
  );
}

/**
 * Offers a code block's actions as its `omnigent.chat.*` commands while it is drawn. Only a block
 * inside a message is offered, as its commands need the message's ids.
 */
export function useCodeBlockCommandActions(
  message: CodeBlockMessage | null,
  code: string,
  actions: CodeBlockActions,
): void {
  const mount = useWorkbenchScope().id;
  const latest = useRef(actions);
  latest.current = actions;
  const messageId = message?.messageId ?? null;
  const sessionId = message?.sessionId ?? null;
  useLayoutEffect(() => {
    if (messageId === null || sessionId === null) return undefined;
    return setCodeBlockActions(messageId, sessionId, code, () => latest.current, mount);
  }, [messageId, sessionId, code, mount]);
}

/** The strip's controls: the built-in items through `renderBuiltIn`, then third-party entries. */
export function CodeBlockStripItems({
  code,
  language,
  canRunInShell,
  wrap,
  renderBuiltIn,
}: {
  code: string;
  language: string;
  canRunInShell: boolean;
  wrap: boolean;
  renderBuiltIn: (item: ResolvedMenuItem) => ReactNode;
}): ReactNode {
  const message = useContext(CodeBlockMessageContext);
  const product = useMountProductMenus();
  const items = resolveCodeBlockStrip({ language, canRunInShell, wrap }, product);
  return (
    <ToolbarItems
      menuId={MenuIds.chatCodeBlockTitle}
      items={items}
      args={{
        sessionId: message?.sessionId ?? null,
        messageId: message?.messageId ?? null,
        language,
        code,
      }}
      overrides={{
        chatCodeBlockLanguage: language,
        "omnigent.chat.canRunInShell": canRunInShell,
        "omnigent.chat.codeWrap": wrap,
      }}
      renderBuiltIn={renderBuiltIn}
      overflowLabel={CODE_BLOCK_LABELS.moreActions}
      contributable={message !== null}
    />
  );
}
