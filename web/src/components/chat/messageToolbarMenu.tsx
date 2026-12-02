// A message's hover toolbar and the error notice's actions (menus plan MN7): the
// `chat/message/title` entries for one role. The built-in items draw with the surface's own markup
// (`renderBuiltIn`), in their order; a third party's entries draw inline up to two, the rest in
// the "..." menu, and only when it contributes (stock draws no "...").
import { type ReactNode, useLayoutEffect, useRef } from "react";

import chatManifest from "@/builtinExtensions/omnigent.chat/package.json";
import { resolveBuiltInMenu, type BuiltInMenuSource } from "@/menus/builtInMenuList";
import { CHAT_MESSAGE_LABELS, MenuIds } from "@/menus/menuItems";
import { ToolbarItems } from "@/menus/ToolbarItems";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import type { ProductMenusConfig } from "@/menus/productMenus";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";
import { type MessageActions, type MessageRole, setMessageActions } from "@/workbench/chatCommands";
import { useWorkbenchScope } from "@/workbench/workbenchScope";

const CHAT_SOURCE: BuiltInMenuSource = {
  extensionId: "omnigent.chat",
  contributes: chatManifest.contributes,
};

/** What a message's toolbar may draw, each a `omnigent.chat.*` context key the menu's `when` reads. */
export interface MessageToolbarFacts {
  role: MessageRole;
  pending: boolean;
  canCopy: boolean;
  canEdit: boolean;
  canFork: boolean;
  canRetry: boolean;
}

/** The message toolbar's context keys for one message. */
export function messageToolbarKeys(
  facts: MessageToolbarFacts,
): Readonly<Record<string, ContextKeyValue>> {
  return {
    chatMessageRole: facts.role,
    chatMessagePending: facts.pending,
    "omnigent.chat.canCopy": facts.canCopy,
    "omnigent.chat.canEdit": facts.canEdit,
    "omnigent.chat.canFork": facts.canFork,
    "omnigent.chat.canRetry": facts.canRetry,
  };
}

/** The toolbar's entries for one message, built-in and third-party, in order. */
export function resolveMessageToolbar(
  facts: MessageToolbarFacts,
  product?: ProductMenusConfig,
): readonly ResolvedMenuItem[] {
  return resolveBuiltInMenu(
    MenuIds.chatMessageTitle,
    CHAT_SOURCE,
    messageToolbarKeys(facts),
    product,
  );
}

/**
 * A message toolbar's rows: the built-in items through `renderBuiltIn`, then a third party's
 * entries (two inline at most, the rest in the "..." menu), each run with the message's args.
 */
export function MessageToolbarItems({
  items,
  args,
  overrides,
  renderBuiltIn,
}: {
  items: readonly ResolvedMenuItem[];
  args: { sessionId: string | null; messageId: string; role: MessageRole };
  overrides: Readonly<Record<string, ContextKeyValue>>;
  renderBuiltIn: (item: ResolvedMenuItem) => ReactNode;
}): ReactNode {
  return (
    <ToolbarItems
      menuId={MenuIds.chatMessageTitle}
      items={items}
      args={args}
      overrides={overrides}
      renderBuiltIn={renderBuiltIn}
      overflowLabel={CHAT_MESSAGE_LABELS.moreActions}
      // Their args need the message's session: a pending one draws no third-party entries.
      contributable={args.sessionId !== null}
    />
  );
}

/** Offers a message's actions as its `omnigent.chat.*` commands while it is drawn (no markup). */
export function MessageCommandOffers({
  messageId,
  sessionId,
  actions,
}: {
  messageId: string;
  /** The message's session; no session (a pending one) offers nothing, as its commands refuse. */
  sessionId: string | null;
  actions: MessageActions;
}): null {
  useMessageCommandActions(messageId, sessionId, actions);
  return null;
}

/**
 * Offers `actions` as the message's `omnigent.chat.*` commands while it is drawn. The latest
 * actions are read at run time, so the message need not re-register on each render.
 */
export function useMessageCommandActions(
  messageId: string,
  sessionId: string | null,
  actions: MessageActions,
): void {
  const mount = useWorkbenchScope().id;
  const latest = useRef(actions);
  latest.current = actions;
  useLayoutEffect(() => {
    if (sessionId === null) return undefined;
    return setMessageActions(messageId, sessionId, () => latest.current, mount);
  }, [messageId, sessionId, mount]);
}
