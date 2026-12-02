// The session menus' list (menus plan MN5): the `session/context` entries that the sidebar row's
// right-click and "...", the kanban card and the chat header's session menu draw. The built-in
// items come from the `omnigent.sessions` manifest; each place draws its own markup per item
// (`renderBuiltIn`), third-party entries through the shared renderer and `menuRunner`.
import { type ReactNode, useLayoutEffect, useRef } from "react";

import sessionsManifest from "@/builtinExtensions/omnigent.sessions/package.json";
import {
  BuiltInMenuRows,
  type BuiltInMenuSource,
  resolveBuiltInMenu,
} from "@/menus/builtInMenuList";
import { MenuIds } from "@/menus/menuItems";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";
import { type SessionActions, setSessionActions } from "@/workbench/sessionCommands";
import type { ProductMenusConfig } from "@/menus/productMenus";
import { useWorkbenchScope } from "@/workbench/workbenchScope";

/** Where a session's menu is drawn: `omnigent.sessionMenu`. */
export type SessionMenuPlace = "sidebar" | "header" | "kanban";

/**
 * The facts a place's session menu reads, each a `omnigent.session.<name>` context key (the
 * menu's `when` clauses and `enablement`s). A place sets them already gated for its own rules
 * (the kanban card's, the header's), so one `when` serves every place.
 */
export interface SessionMenuFacts {
  place: SessionMenuPlace;
  /** The session is archived. */
  archived: boolean;
  /** The session is pinned. */
  pinned: boolean;
  /** The viewer owns the session. */
  owner: boolean;
  /** The session can be stopped here (its runner isn't known offline). */
  running: boolean;
  /** "Add nested agent" is offered. */
  canAddAgent: boolean;
  /** "Open in grid" is offered (its list of splits is the host's). */
  canOpenInGrid: boolean;
  /** Pin / Unpin is offered. */
  canPin: boolean;
  /** Pin is disabled (a pin write is saving, or the pin limit is reached). */
  pinBlocked: boolean;
  /** Share is offered. */
  canShare: boolean;
  /** Share is disabled. */
  shareBlocked: boolean;
  /** Fork is offered. */
  canFork: boolean;
  /** Fork is disabled (the session's details can't tell yet). */
  forkBlocked: boolean;
  /** Export is offered (the chat header). */
  canExport: boolean;
  /** "Agent info" is offered (the chat header). */
  canShowAgentInfo: boolean;
  /** Mute / Unmute is offered. */
  canMute: boolean;
  /** The session can be flagged unread (not muted). */
  canFlagUnread: boolean;
  /** The surface offers "Mark as unread" (a row that isn't already unread). */
  canMarkUnread: boolean;
  /** The surface offers "Mark as read" (a row showing the unread dot). */
  canMarkRead: boolean;
  /** "Create automation" is offered. */
  canCreateAutomation: boolean;
  /** Move up / Move down are offered (the row's place in a custom order). */
  canReorder: boolean;
  /** There is an item above the session to swap with. */
  hasPrevious: boolean;
  /** There is an item below the session to swap with. */
  hasNext: boolean;
  /** "Move to project" is offered. */
  canMoveToProject: boolean;
  /** Delete is offered (the owner's, or single-user mode); otherwise Leave. */
  canDelete: boolean;
  /** The chat header's mode items (mobile Chat / Terminal) are drawn. */
  viewItems: boolean;
  /** The chat header's workspace items (mobile) are drawn. */
  workspaceItems: boolean;
}

/** The session menu's context keys for one surface (`omnigent.sessionMenu`, `omnigent.session.*`). */
export function sessionMenuKeys(
  facts: SessionMenuFacts,
): Readonly<Record<string, ContextKeyValue>> {
  const { place, ...state } = facts;
  const keys: Record<string, ContextKeyValue> = { "omnigent.sessionMenu": place };
  for (const [name, value] of Object.entries(state)) keys[`omnigent.session.${name}`] = value;
  return keys;
}

export const SESSIONS_SOURCE: BuiltInMenuSource = {
  extensionId: "omnigent.sessions",
  contributes: sessionsManifest.contributes,
};

/** The session menu's entries for one surface, resolved: built-in and third-party, in order. */
export function resolveSessionMenu(
  facts: SessionMenuFacts,
  product?: ProductMenusConfig,
): readonly ResolvedMenuItem[] {
  return resolveBuiltInMenu(
    MenuIds.sessionContext,
    SESSIONS_SOURCE,
    sessionMenuKeys(facts),
    product,
  );
}

/**
 * A session menu's rows (`BuiltInMenuRows`); third-party entries run with `{ sessionId }`.
 */
export function SessionMenuRows({
  items,
  sessionId,
  overrides,
  family,
  renderBuiltIn,
}: {
  items: readonly ResolvedMenuItem[];
  sessionId: string;
  overrides: Readonly<Record<string, ContextKeyValue>>;
  /** The Radix family the menu is drawn with. */
  family: "dropdown" | "context";
  /** The markup of a built-in item, by its id; the surface's own. */
  renderBuiltIn: (item: ResolvedMenuItem) => ReactNode;
}): ReactNode {
  return (
    <BuiltInMenuRows
      menuId={MenuIds.sessionContext}
      items={items}
      args={{ sessionId }}
      overrides={overrides}
      family={family}
      renderBuiltIn={renderBuiltIn}
    />
  );
}

/**
 * Offers `actions` as the session's `omnigent.session.*` commands while the surface is mounted.
 * The latest actions are read at run time, so the surface need not re-register on each render.
 */
export function useSessionCommandActions(sessionId: string, actions: SessionActions): void {
  const latest = useRef(actions);
  latest.current = actions;
  const mount = useWorkbenchScope();
  useLayoutEffect(
    () => setSessionActions(sessionId, mount, () => latest.current),
    [sessionId, mount],
  );
}
