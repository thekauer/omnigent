// A workspace tab's right-click menu (menus plan MN9): the tab's built-in rows (close, close
// others, pin, move, reopen) as the `editor/title/context` menu's `omnigent.workspace` items, in
// their groups, with third parties' entries after them. The rows are offered to the tab commands
// while the menu is open.
import { useEffect, useRef } from "react";

import workspaceManifest from "@/builtinExtensions/omnigent.workspace/package.json";
import { BuiltInMenuRows, resolveBuiltInMenu, useMountProductMenus } from "@/menus/builtInMenuList";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";
import { useWorkbenchScope } from "@/workbench/workbenchScope";
import {
  setWorkspaceTabMenu,
  WORKSPACE_COMMAND_PREFIX,
  WORKSPACE_TAB_COMMANDS,
} from "@/workbench/workspaceTabCommands";
import { type StripTabMenuItem, StripTabMenu } from "./WorkspaceStripTab";

const WORKSPACE_SOURCE = {
  extensionId: "omnigent.workspace",
  contributes: workspaceManifest.contributes,
};

export function WorkspaceTabMenu({
  tabId,
  items,
  pinned,
}: {
  tabId: string;
  items: readonly StripTabMenuItem[];
  pinned: boolean;
}) {
  const mount = useWorkbenchScope();
  const product = useMountProductMenus();
  const latest = useRef(items);
  latest.current = items;
  useEffect(() => setWorkspaceTabMenu(tabId, mount, () => latest.current), [tabId, mount]);

  // The rows this menu has now: the menu's `when` reads them, so the built-in ones follow the tab.
  const keys: Record<string, ContextKeyValue> = { "omnigent.tabPinned": pinned };
  for (const { row, key } of WORKSPACE_TAB_COMMANDS) {
    keys[key] = items.some((item) => item.id === row);
  }
  const entries = resolveBuiltInMenu("editor/title/context", WORKSPACE_SOURCE, keys, product);
  const args = Object.freeze({ tabId });
  return (
    <BuiltInMenuRows
      menuId="editor/title/context"
      items={entries}
      args={args}
      overrides={keys}
      family="context"
      renderBuiltIn={(item) => {
        const command = WORKSPACE_TAB_COMMANDS.find(
          ({ name }) => `${WORKSPACE_COMMAND_PREFIX}${name}` === item.id,
        );
        const row = items.find((candidate) => candidate.id === command?.row);
        // The separators are the menu's groups; the row's own separator would draw a second one.
        if (!row) return null;
        return <StripTabMenu items={[{ ...row, separatorBefore: false }]} />;
      }}
    />
  );
}
