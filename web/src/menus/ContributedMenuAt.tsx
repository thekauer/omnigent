// A menu of contributed entries only, open at a point (menus plan MN9): a surface with no
// right-click menu of its own draws one only when a third party contributes to it.
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";
import { BuiltInMenuRows } from "./builtInMenuList";
import type { ResolvedMenuItem } from "./menuRegistry";

const noBuiltIns = () => null;

export function ContributedMenuAt({
  menuId,
  point,
  onClose,
  items,
  args,
  overrides,
  renderBuiltIn,
}: {
  menuId: string;
  point: { x: number; y: number };
  onClose: () => void;
  items: readonly ResolvedMenuItem[];
  args: object;
  overrides: Readonly<Record<string, ContextKeyValue>>;
  /** The surface's markup for a built-in item, when the menu has one. */
  renderBuiltIn?: (item: ResolvedMenuItem) => ReactNode;
}) {
  return createPortal(
    <DropdownMenu open modal={false} onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuTrigger asChild>
        <span className="fixed" style={{ left: point.x, top: point.y }} />
      </DropdownMenuTrigger>
      {/* A right-click inside the open menu is the menu's, not the surface's (the portal bubbles React events). */}
      <DropdownMenuContent align="start" onContextMenu={(event) => event.stopPropagation()}>
        <BuiltInMenuRows
          menuId={menuId}
          items={items}
          args={args}
          overrides={overrides}
          family="dropdown"
          renderBuiltIn={renderBuiltIn ?? noBuiltIns}
        />
      </DropdownMenuContent>
    </DropdownMenu>,
    document.body,
  );
}
