// The "+" new tab control's right-click menu (menus plan MN10, `workspace/newTab`). The New tab
// page's rows are not menu items, so stock has no menu here: the menu draws only when a third
// party contributes to `workspace/newTab`, and a stock right-click keeps the browser's own.
import { type MouseEvent as ReactMouseEvent, type ReactNode, useState } from "react";

import { resolveBuiltInMenu, useMountProductMenus } from "@/menus/builtInMenuList";
import { ContributedMenuAt } from "@/menus/ContributedMenuAt";

const NO_ARGS: object = Object.freeze({});
const NO_KEYS = Object.freeze({});
/** No built-in source: the menu holds only third parties' entries. */
const NO_BUILT_IN_SOURCE = Object.freeze({ extensionId: "omnigent.newTab", contributes: {} });

export function NewTabContributions({ children }: { children: ReactNode }) {
  const product = useMountProductMenus();
  const entries = resolveBuiltInMenu("workspace/newTab", NO_BUILT_IN_SOURCE, NO_KEYS, product);
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const drawn = point !== null && entries.length > 0;
  return (
    <span
      className="contents"
      onContextMenu={(event: ReactMouseEvent<HTMLSpanElement>) => {
        if (entries.length === 0) return;
        event.preventDefault();
        setPoint({ x: event.clientX, y: event.clientY });
      }}
    >
      {children}
      {drawn && (
        <ContributedMenuAt
          menuId="workspace/newTab"
          point={point}
          onClose={() => setPoint(null)}
          items={entries}
          args={NO_ARGS}
          overrides={NO_KEYS}
        />
      )}
    </span>
  );
}
