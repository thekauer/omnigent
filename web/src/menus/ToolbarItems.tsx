// A surface's toolbar rows (menus plan MN7): the built-in items through the surface's own markup
// (`renderBuiltIn`), in their order; a third party's entries draw inline up to two, the rest in
// the "..." menu, and only when one contributes (stock draws no "...").
import { Fragment, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { type MenuViewEntry, OverflowMenu } from "@/menus/MenuView";
import { thirdPartyEntries } from "@/menus/builtInMenuList";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import { railViewIcon } from "@/shell/railViewIcons";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";
import { MAX_THIRD_PARTY_INLINE_ITEMS } from "@/vscodeExtensions/viewsService";

/** A third party's inline button: its icon, its title as the name. */
function InlineEntry({
  entry,
  keepSelection,
}: {
  entry: MenuViewEntry;
  keepSelection: boolean;
}): ReactNode {
  const Icon = railViewIcon(entry.icon);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xxs"
      aria-label={entry.title}
      title={entry.title}
      data-menu-item={entry.id}
      disabled={entry.enabled === false}
      onMouseDown={keepSelection ? preventDefault : undefined}
      onClick={(event) => {
        event.stopPropagation();
        void entry.run();
      }}
      className="max-md:size-8 text-muted-foreground hover:text-foreground"
    >
      {Icon ? <Icon size={14} /> : null}
    </Button>
  );
}

function preventDefault(event: ReactMouseEvent): void {
  event.preventDefault();
}

/**
 * A toolbar's rows: the built-in items through `renderBuiltIn`, then a third party's entries, two
 * inline at most and the rest in the "..." menu, each run with the surface's args. Third-party
 * entries draw only when `contributable` (the surface knows its args).
 */
export function ToolbarItems({
  menuId,
  items,
  args,
  overrides,
  renderBuiltIn,
  overflowLabel,
  contributable = true,
  keepSelection = false,
}: {
  menuId: string;
  items: readonly ResolvedMenuItem[];
  args: object;
  overrides: Readonly<Record<string, ContextKeyValue>>;
  renderBuiltIn: (item: ResolvedMenuItem) => ReactNode;
  overflowLabel: string;
  contributable?: boolean;
  /** Keeps the text selection when a third party's button is pressed (a selection popup). */
  keepSelection?: boolean;
}): ReactNode {
  const builtIn = items.filter((item) => item.builtIn);
  const contributed = contributable ? items.filter((item) => !item.builtIn) : [];
  const entries = thirdPartyEntries(menuId, contributed, args, overrides);
  return (
    <>
      {builtIn.map((item) => (
        <Fragment key={item.id}>{renderBuiltIn(item)}</Fragment>
      ))}
      {entries.slice(0, MAX_THIRD_PARTY_INLINE_ITEMS).map((entry) => (
        <InlineEntry key={entry.id} entry={entry} keepSelection={keepSelection} />
      ))}
      <OverflowMenu
        menuId={menuId}
        entries={entries.slice(MAX_THIRD_PARTY_INLINE_ITEMS)}
        label={overflowLabel}
        onTriggerMouseDown={keepSelection ? preventDefault : undefined}
      />
    </>
  );
}
