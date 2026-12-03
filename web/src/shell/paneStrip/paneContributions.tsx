// A pane strip's third-party menu entries (menus plan MN10, `terminal/title/context`). The
// pane's own items stay in the strip's menu (held back for a later pass: the Move Pane and Swap
// lists are dynamic), so a third party's entries follow them after a separator, and a row with
// no third-party entry draws nothing new.
import type { ReactNode } from "react";

import { BuiltInMenuRows, resolveBuiltInMenu, useMountProductMenus } from "@/menus/builtInMenuList";

/** No built-in source: the menu's built-in items are the strip's own, drawn in its markup. */
const PANE_SOURCE = Object.freeze({ extensionId: "omnigent.panes", contributes: {} });

/** The third-party rows of a pane's menu, or nothing. Args `{ paneId }`. */
export function useContributedPaneMenu(
  paneKey: string,
  primary: boolean,
  zoomed: boolean,
): ReactNode {
  const product = useMountProductMenus();
  const keys = { "omnigent.pane.primary": primary, "omnigent.pane.zoomed": zoomed };
  const entries = resolveBuiltInMenu("terminal/title/context", PANE_SOURCE, keys, product).filter(
    (item) => !item.builtIn,
  );
  if (entries.length === 0) return null;
  return (
    <BuiltInMenuRows
      menuId="terminal/title/context"
      items={entries}
      args={Object.freeze({ paneId: paneKey })}
      overrides={keys}
      family="context"
      renderBuiltIn={() => null}
    />
  );
}
