// The chat header's actions (menus plan MN7, `chat/title`). The built-in items come from the
// `omnigent.sessions` manifest and draw with the header's own markup (`renderBuiltIn`). A third
// party's entries draw inline on the desktop cluster (two at most, the rest in "..."), and fold
// into the phone menu after the session's own items.
import type { ReactNode } from "react";

import { DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MENU_BUNDLES, MenuEntries, useAltKey } from "@/menus/MenuView";
import {
  resolveBuiltInMenu,
  thirdPartyEntries,
  useMountProductMenus,
} from "@/menus/builtInMenuList";
import { MenuIds } from "@/menus/menuItems";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import type { ProductMenusConfig } from "@/menus/productMenus";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";

import { SESSIONS_SOURCE } from "./sessionMenuList";

/** What the header's actions read, each a `omnigent.session.*` key the menu's `when` clauses use. */
export interface ChatTitleFacts {
  /** The viewer owns the session (the header's breadcrumb menu is drawn). */
  owner: boolean;
  /** The session is archived. */
  archived: boolean;
  /** The Share button is drawn (not pending, and sharing is offered). */
  canShare: boolean;
  /** The desktop Fork kebab is drawn (a session that is not owner-managed). */
  canFork: boolean;
}

/** The `chat/title` context keys for the header (`omnigent.sessionMenu` is `header`). */
export function chatTitleKeys(facts: ChatTitleFacts): Readonly<Record<string, ContextKeyValue>> {
  return {
    "omnigent.sessionMenu": "header",
    "omnigent.session.owner": facts.owner,
    "omnigent.session.archived": facts.archived,
    "omnigent.session.canShare": facts.canShare,
    "omnigent.session.canFork": facts.canFork,
  };
}

/** The header's `chat/title` entries, built-in and third-party, in order. */
export function resolveChatTitle(
  facts: ChatTitleFacts,
  product?: ProductMenusConfig,
): readonly ResolvedMenuItem[] {
  return resolveBuiltInMenu(MenuIds.chatTitle, SESSIONS_SOURCE, chatTitleKeys(facts), product);
}

/** Whether a built-in item of `chat/title` is offered (the header draws it only then). */
export function chatTitleBuiltInOffered(items: readonly ResolvedMenuItem[], id: string): boolean {
  return items.some((item) => item.builtIn && item.id === id);
}

/** The third-party entries of `chat/title` (the built-in ones draw with the header's markup). */
export function chatTitleThirdParty(
  items: readonly ResolvedMenuItem[],
): readonly ResolvedMenuItem[] {
  return items.filter((item) => !item.builtIn);
}

/**
 * The phone menu's fold of the third-party `chat/title` entries, after a separator; each runs with
 * `{ sessionId }`. Draws nothing when no third party contributes.
 */
export function ChatTitlePhoneItems({
  items,
  sessionId,
  overrides,
}: {
  items: readonly ResolvedMenuItem[];
  sessionId: string;
  overrides: Readonly<Record<string, ContextKeyValue>>;
}): ReactNode {
  const altHeld = useAltKey();
  const product = useMountProductMenus();
  if (items.length === 0) return null;
  const bundle = MENU_BUNDLES.dropdown;
  return (
    <>
      <DropdownMenuSeparator />
      <MenuEntries
        entries={thirdPartyEntries(MenuIds.chatTitle, items, { sessionId }, overrides, product)}
        bundle={bundle}
        altHeld={altHeld}
      />
    </>
  );
}
