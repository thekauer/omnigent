// A terminal's right-click menu (menus plan MN10, `terminal/context`). Stock has no menu here, and
// its Copy, Paste and Clear are held back (they are new UI): the menu draws, and the browser's own
// right-click gives way, only when a third party contributes to `terminal/context`.
import { type MouseEvent as ReactMouseEvent, useMemo, useState } from "react";

import { resolveBuiltInMenu, useMountProductMenus } from "@/menus/builtInMenuList";
import { ContributedMenuAt } from "@/menus/ContributedMenuAt";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";

/** No built-in items: the terminal's menu holds only third parties' entries in stock. */
const TERMINAL_SOURCE = Object.freeze({ extensionId: "omnigent.terminal", contributes: {} });

interface OpenTerminalMenu {
  point: { x: number; y: number };
  items: readonly ResolvedMenuItem[];
  keys: Readonly<Record<string, ContextKeyValue>>;
}

/**
 * The terminal's right-click handler and menu: `onContextMenu` goes on the terminal's root and
 * `menu` renders inside it. The entries are resolved at the click, so a click with nothing to
 * draw leaves the browser's menu as it is.
 */
export function useTerminalContextMenu(terminalId: string) {
  const product = useMountProductMenus();
  const [open, setOpen] = useState<OpenTerminalMenu | null>(null);
  const args = useMemo(() => Object.freeze({ terminalId }), [terminalId]);
  const onContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    const keys = { terminalFocus: event.currentTarget.contains(document.activeElement) };
    const items = resolveBuiltInMenu("terminal/context", TERMINAL_SOURCE, keys, product);
    if (items.length === 0) return;
    event.preventDefault();
    setOpen({ point: { x: event.clientX, y: event.clientY }, items, keys });
  };
  const menu = open ? (
    <ContributedMenuAt
      menuId="terminal/context"
      point={open.point}
      onClose={() => setOpen(null)}
      items={open.items}
      args={args}
      overrides={open.keys}
    />
  ) : null;
  return { onContextMenu, menu };
}
