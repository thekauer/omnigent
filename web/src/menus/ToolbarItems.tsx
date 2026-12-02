// A surface's toolbar rows (menus plan MN7): the built-in items through the surface's own markup
// (`renderBuiltIn`), in their order; a third party's entries draw inline up to two, the rest in
// the "..." menu, and only when one contributes (stock draws no "...").
import { Fragment, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { entryTooltip, type MenuViewEntry, OverflowMenu } from "@/menus/MenuView";
import { thirdPartyEntries, useMountProductMenus } from "@/menus/builtInMenuList";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import { railViewIcon } from "@/shell/railViewIcons";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";
import { MAX_THIRD_PARTY_INLINE_ITEMS } from "@/vscodeExtensions/viewsService";

/** A third party's inline button: its icon, its title as the name, its provenance as the tooltip. */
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
      title={entryTooltip(entry.title, entry.provenance)}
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

/** The entries with the surface disabled: each one disabled, and a click on it runs nothing. */
function gated(entries: readonly MenuViewEntry[], disabled: boolean): MenuViewEntry[] {
  if (!disabled) return [...entries];
  return entries.map((entry) => ({ ...entry, enabled: false, run: () => {} }));
}

/**
 * A toolbar's rows: the built-in items through `renderBuiltIn`, then a third party's entries, two
 * inline at most and the rest in the "..." menu, each run with the surface's args. A built-in the
 * product replaced draws in its place, inline, as a third party's entry does (it doesn't count
 * against the two). Third-party entries draw only when `contributable` (the surface knows its
 * args), and are disabled while the surface is `disabled`, as the host's own controls are.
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
  disabled = false,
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
  /** The surface is disabled (the composer while it is): its third-party entries are too. */
  disabled?: boolean;
}): ReactNode {
  // The mount's own policy: the entries' clicks re-check under the policy that drew them.
  const product = useMountProductMenus();
  const toEntries = (list: readonly ResolvedMenuItem[]) =>
    gated(thirdPartyEntries(menuId, list, args, overrides, product), disabled);
  // A replacement sits in its built-in's place, and needs the args a third party's entry does.
  const inPlace = items.filter(
    (item) => item.builtIn || (contributable && item.replacesBuiltIn === true),
  );
  const contributed = contributable
    ? items.filter((item) => !item.builtIn && item.replacesBuiltIn !== true)
    : [];
  const entries = toEntries(contributed);
  return (
    <>
      {inPlace.map((item) =>
        item.builtIn ? (
          <Fragment key={item.id}>{renderBuiltIn(item)}</Fragment>
        ) : (
          toEntries([item]).map((entry) => (
            <InlineEntry key={entry.id} entry={entry} keepSelection={keepSelection} />
          ))
        ),
      )}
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
