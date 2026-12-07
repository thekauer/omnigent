// How the composer's extension items fit the workspace bar (pure; the drawing measures). Items
// lay out in display order; when they don't fit, whole groups collapse into their summary (the
// group's icon and item count), lowest top priority first; items without a group hide by
// priority, as VS Code's status bar does; then the summaries keep their icon only; then they hide.

export interface LayoutItem {
  readonly key: string;
  readonly priority: number;
  /** A declared group's id, or undefined. */
  readonly group: string | undefined;
  readonly width: number;
}

export interface LayoutSummaryWidths {
  /** The summary with its count. */
  readonly full: number;
  /** The summary with its icon only. */
  readonly icon: number;
}

export type LayoutUnit =
  | { readonly kind: "item"; readonly key: string }
  | {
      readonly kind: "summary";
      readonly group: string;
      /** The collapsed items, in display order. */
      readonly keys: readonly string[];
      readonly iconOnly: boolean;
    };

export interface ComposerItemsPlan {
  /** In display order; a summary stands where its group's first item would. */
  readonly units: readonly LayoutUnit[];
  /** Items drawn nowhere (not even in a summary). */
  readonly hidden: readonly string[];
}

export function planComposerItems(
  items: readonly LayoutItem[],
  summaries: ReadonlyMap<string, LayoutSummaryWidths>,
  available: number,
  gap: number,
): ComposerItemsPlan {
  const collapsed = new Set<string>();
  const hiddenItems = new Set<string>();
  const hiddenSummaries = new Set<string>();
  let iconOnly = false;

  const build = (): LayoutUnit[] => {
    const units: LayoutUnit[] = [];
    const placed = new Set<string>();
    for (const item of items) {
      if (item.group !== undefined && collapsed.has(item.group)) {
        if (placed.has(item.group) || hiddenSummaries.has(item.group)) continue;
        placed.add(item.group);
        units.push({
          kind: "summary",
          group: item.group,
          keys: items.filter((other) => other.group === item.group).map((other) => other.key),
          iconOnly,
        });
      } else if (!hiddenItems.has(item.key)) {
        units.push({ kind: "item", key: item.key });
      }
    }
    return units;
  };
  const widthOf = (units: readonly LayoutUnit[]): number =>
    units.reduce((total, unit, index) => {
      const width =
        unit.kind === "item"
          ? (items.find((item) => item.key === unit.key)?.width ?? 0)
          : (() => {
              const summary = summaries.get(unit.group);
              return (unit.iconOnly ? summary?.icon : summary?.full) ?? 0;
            })();
      return total + width + (index > 0 ? gap : 0);
    }, 0);
  const topPriority = (group: string) =>
    Math.max(...items.filter((item) => item.group === group).map((item) => item.priority));

  let units = build();
  while (widthOf(units) > available) {
    const groups = [...new Set(items.map((item) => item.group))].filter(
      (group): group is string => group !== undefined && !collapsed.has(group),
    );
    if (groups.length > 0) {
      groups.sort((a, b) => topPriority(a) - topPriority(b));
      collapsed.add(groups[0]!);
    } else {
      const loose = items.filter((item) => item.group === undefined && !hiddenItems.has(item.key));
      if (loose.length > 0) {
        // Lowest priority first; among equals, the last drawn.
        const lowest = loose.reduce((low, item) => (item.priority <= low.priority ? item : low));
        hiddenItems.add(lowest.key);
      } else if (!iconOnly && collapsed.size > 0) {
        iconOnly = true;
      } else {
        const shown = [...collapsed].filter((group) => !hiddenSummaries.has(group));
        if (shown.length === 0) break;
        shown.sort((a, b) => topPriority(a) - topPriority(b));
        hiddenSummaries.add(shown[0]!);
      }
    }
    units = build();
  }
  const hidden = items
    .filter(
      (item) =>
        hiddenItems.has(item.key) || (item.group !== undefined && hiddenSummaries.has(item.group)),
    )
    .map((item) => item.key);
  return { units, hidden };
}
