// An extension tree row's menu (menus plan MN9): `view/item/context`, keyed by the row's
// `contextValue`. Stock has no such menu, so a row draws nothing extra until a third party
// contributes an entry for it: its `inline` entries sit on the row (on hover or focus), the rest
// open at the right-click. A row without entries is drawn as it always was.
import { useState, type MouseEvent, type ReactNode } from "react";

import { ContributedMenuAt } from "@/menus/ContributedMenuAt";
import { resolveBuiltInMenu } from "@/menus/builtInMenuList";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import { ToolbarItems } from "@/menus/ToolbarItems";
import type { ProductMenusConfig } from "@/menus/productMenus";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";
import type { RailTreeNode, RailView } from "../railViews";

/** A row's menu has no built-in items: only the extensions' entries (`resolveBuiltInMenu`'s source). */
const VIEW_ITEM_SOURCE = { extensionId: "omnigent.views", contributes: {} };

/** The `view/item/context` args for a row: `{ view, item: { id, label, contextValue, resourceUri } }`. */
export function viewItemArgs(view: RailView, node: RailTreeNode): object {
  return Object.freeze({
    view: view.id,
    item: Object.freeze({
      id: node.handle,
      label: node.label,
      contextValue: node.contextValue ?? null,
      resourceUri: node.resourcePath ?? null,
    }),
  });
}

/** Wraps one tree row: its contributed `view/item/context` entries, when a third party adds any. */
export function ViewItemRow({
  view,
  node,
  product,
  children,
}: {
  view: RailView;
  node: RailTreeNode;
  /** The mount's product menus policy, the entries resolve under it. */
  product: ProductMenusConfig;
  children: ReactNode;
}) {
  const keys: Record<string, ContextKeyValue> = {
    view: view.id,
    viewItem: node.contextValue ?? "",
  };
  const items = resolveBuiltInMenu("view/item/context", VIEW_ITEM_SOURCE, keys, product);
  if (items.length === 0) return children;
  return (
    <ContributedViewItem view={view} node={node} items={items} keys={keys}>
      {children}
    </ContributedViewItem>
  );
}

function ContributedViewItem({
  view,
  node,
  items,
  keys,
  children,
}: {
  view: RailView;
  node: RailTreeNode;
  items: readonly ResolvedMenuItem[];
  keys: Readonly<Record<string, ContextKeyValue>>;
  children: ReactNode;
}) {
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const args = viewItemArgs(view, node);
  const inline = items.filter((item) => item.groupName === "inline");
  const menu = items.filter((item) => item.groupName !== "inline");
  return (
    <div
      className="group relative"
      onContextMenu={(event: MouseEvent<HTMLDivElement>) => {
        if (menu.length === 0) return;
        event.preventDefault();
        setPoint({ x: event.clientX, y: event.clientY });
      }}
    >
      {children}
      {inline.length > 0 && (
        <div className="absolute top-0.5 right-1 hidden items-center gap-0.5 bg-background group-focus-within:flex group-hover:flex">
          <ToolbarItems
            menuId="view/item/context"
            items={inline}
            args={args}
            overrides={keys}
            renderBuiltIn={() => null}
            overflowLabel="More item actions"
          />
        </div>
      )}
      {point && menu.length > 0 && (
        <ContributedMenuAt
          menuId="view/item/context"
          point={point}
          onClose={() => setPoint(null)}
          items={menu}
          args={args}
          overrides={keys}
        />
      )}
    </div>
  );
}
