// The activity bar (layout plan L4), VS Code's: one item per primary side bar container that has
// a view to show, in the user's order. Clicking an item shows its container in the side bar;
// clicking the active one while the side bar is open hides the side bar. Items carry their
// views' badges and move focus with the arrow keys; their order and hidden items are the settings
// JSON's (`workbench.activityBar.order`, `.hidden`). At `default` it is a vertical bar beside
// the side bar with the Accounts and Manage items at its bottom; at `top` and `bottom` a row
// inside the side bar.

import { useCallback, useEffect, useRef, type KeyboardEvent } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  type ActivityBarLocation,
  orderActivityBarItems,
  useActivityBarItems,
} from "@/workbench/activityBar";
import { type LayoutService, layoutService, Parts, partHook } from "@/workbench/layoutService";
import { useWorkbenchScope } from "@/workbench/workbenchScope";
import type { ViewContainerDescriptor } from "@/workbench/viewContainers";
import {
  type BuiltInViewBadge,
  BuiltInViewBadgeProviders,
  useBuiltInViewBadges,
} from "./builtInViews";
import { DEFAULT_RAIL_VIEW_ICON, railViewIcon } from "./railViewIcons";
import { TAB_BADGE_BASE } from "./railTabs";
import type { RailView, RailViewContribution } from "./railViews";
import { SidebarServerPicker } from "./SidebarServerPicker";
import { useActiveViewContainer, usePartVisible, useWorkbenchPart } from "./useWorkbenchParts";
import { useSideBarContainers } from "./ViewContainerViews";

interface ActivityBarEntry {
  readonly container: ViewContainerDescriptor;
  readonly views: readonly RailViewContribution[];
}

/** The items the bar draws: containers with a view to show, the user's hidden ones left out. */
export function useActivityBarEntries(): {
  readonly shown: readonly ActivityBarEntry[];
  readonly all: readonly ActivityBarEntry[];
  readonly hidden: readonly string[];
} {
  const containers = useSideBarContainers();
  const state = useActivityBarItems();
  // This mount's product order.
  const { productLayout: policy } = useWorkbenchScope();
  const all = orderActivityBarItems(
    containers.map((entry) => ({ ...entry, id: entry.container.id })),
    state,
    policy.get().containerOrder ?? [],
  );
  const shown = all.filter((entry) => !state.hidden.includes(entry.container.id));
  // Hiding every item would leave nothing to switch with: the first stays.
  return { shown: shown.length > 0 ? shown : all.slice(0, 1), all, hidden: state.hidden };
}

/** Clicking an item, as VS Code's: show the container, or hide the side bar for the active one. */
export function activateViewContainer(
  containerId: string,
  active: boolean,
  open: boolean,
  layout: LayoutService = layoutService,
): void {
  if (active && open) layout.setPartHidden(true, Parts.SIDEBAR_PART);
  else layout.openViewContainer(containerId);
}

export function ActivityBar({ location }: { location: Exclude<ActivityBarLocation, "hidden"> }) {
  const { shown, hidden } = useActivityBarEntries();
  // This mount's own layout.
  const layout = useWorkbenchScope().layout;
  const activeId = useActiveViewContainer();
  const sideBarOpen = usePartVisible(Parts.SIDEBAR_PART);
  const vertical = location === "default";
  const listRef = useRef<HTMLDivElement>(null);
  const focusActive = useCallback(() => {
    const items = [...(listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
    (items.find((item) => item.getAttribute("aria-selected") === "true") ?? items[0])?.focus();
  }, []);
  // The bar beside the side bar is the activity bar part; the rows inside it are its placement.
  // At `top` and `bottom` it is in the side bar: on screen only while the side bar is.
  useWorkbenchPart(
    Parts.ACTIVITYBAR_PART,
    { visible: vertical || sideBarOpen, setHidden: () => {}, focus: focusActive },
    true,
  );
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    const next =
      event.key === (vertical ? "ArrowDown" : "ArrowRight")
        ? (index + 1) % items.length
        : event.key === (vertical ? "ArrowUp" : "ArrowLeft")
          ? (index - 1 + items.length) % items.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus();
  };
  const activeShown = shown.some((entry) => entry.container.id === activeId)
    ? activeId
    : shown[0]?.container.id;
  // Hiding the container on screen (in the settings JSON) shows the first one left.
  const firstShown = shown[0]?.container.id;
  const previouslyHidden = useRef(hidden);
  useEffect(() => {
    const before = previouslyHidden.current;
    previouslyHidden.current = hidden;
    if (before.includes(activeId) || !hidden.includes(activeId)) return;
    if (firstShown !== undefined && firstShown !== activeId)
      layout.setActiveViewContainer(firstShown);
  }, [hidden, activeId, firstShown, layout]);
  return (
    <TooltipProvider>
      <div
        data-part={partHook(Parts.ACTIVITYBAR_PART)}
        data-location={location}
        className={cn(
          "activitybar flex shrink-0 select-none",
          vertical
            ? "h-full w-(--ui-activitybar-width,48px) flex-col items-center justify-between border-r border-border bg-sidebar py-2"
            : "items-center",
        )}
      >
        <div
          ref={listRef}
          role="tablist"
          aria-label="Views"
          aria-orientation={vertical ? "vertical" : "horizontal"}
          onKeyDown={onKeyDown}
          className={cn("flex gap-1", vertical ? "flex-col items-center" : "items-center")}
        >
          {shown.map((entry) => {
            const id = entry.container.id;
            const active = id === activeShown && sideBarOpen;
            return (
              <ActivityBarItem
                key={id}
                entry={entry}
                active={active}
                selected={id === activeShown}
                vertical={vertical}
                onClick={() => activateViewContainer(id, id === activeShown, sideBarOpen, layout)}
              />
            );
          })}
        </div>
        <BuiltInViewBadgeProviders />
        {vertical && <SidebarServerPicker placement="activitybar" />}
      </div>
    </TooltipProvider>
  );
}

function ActivityBarItem({
  entry,
  active,
  selected,
  vertical,
  onClick,
}: {
  entry: ActivityBarEntry;
  /** The container is shown in the open side bar. */
  active: boolean;
  /** The container the side bar shows (open or not): the roving tab stop. */
  selected: boolean;
  vertical: boolean;
  onClick: () => void;
}) {
  const { container, views } = entry;
  const Icon = railViewIcon(container.icon) ?? DEFAULT_RAIL_VIEW_ICON;
  // A built-in container's badge counts its own views only: another extension's view stacked
  // in it can't make the host's container claim its count.
  const badge = useContainerBadge(
    container.builtIn ? views.filter((view) => view.extensionId === container.extensionId) : views,
  );
  const label = badge
    ? `${container.title} (${badge.tooltip || badge.label || badge.value})`
    : container.title;
  return (
    <Tooltip delayDuration={500}>
      <TooltipTrigger asChild>
        <button
          type="button"
          role="tab"
          aria-selected={selected}
          aria-label={label}
          tabIndex={selected ? 0 : -1}
          data-view-container={container.id}
          data-active={active || undefined}
          onClick={onClick}
          className={cn(
            "activitybar-item relative flex cursor-pointer items-center justify-center rounded-(--radius-otto-button) text-(--ui-activitybar-foreground) transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
            vertical ? "size-(--ui-activitybar-item-size)" : "size-8",
            active &&
              "bg-(--ui-activitybar-active-background) text-(--ui-activitybar-active-foreground)",
            active &&
              (vertical
                ? "before:absolute before:inset-y-2 before:-left-1 before:w-0.5 before:rounded-full before:bg-(--ui-activitybar-active-border)"
                : "before:absolute before:inset-x-2 before:-bottom-1 before:h-0.5 before:rounded-full before:bg-(--ui-activitybar-active-border)"),
          )}
        >
          <Icon className="ui-icon size-5" aria-hidden />
          {badge && (
            <span
              data-slot="activitybar-badge"
              aria-hidden
              className={cn(
                TAB_BADGE_BASE,
                "absolute top-0.5 right-0.5 bg-(--ui-activitybar-badge-background) text-[0.625rem] font-medium text-(--ui-activitybar-badge-foreground)",
              )}
            >
              {badge.label ?? badgeText(badge.value)}
            </span>
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent side={vertical ? "right" : "bottom"}>{container.title}</TooltipContent>
    </Tooltip>
  );
}

/** A badge's count as drawn: up to 99, then `99+`. */
export function badgeText(value: number): string {
  return value > 99 ? "99+" : String(value);
}

/** The container's badge: its tree views' badges summed, with its built-in views' own. */
function useContainerBadge(views: readonly RailViewContribution[]): BuiltInViewBadge | undefined {
  const builtIn = useBuiltInViewBadges();
  const tree = sumTreeBadges(views);
  let value = tree?.value ?? 0;
  let label: string | undefined;
  let tooltip = tree?.tooltip ?? "";
  for (const view of views) {
    const badge = view.builtInView === undefined ? undefined : builtIn.get(view.builtInView);
    if (!badge) continue;
    value += badge.value;
    label = badge.label;
    tooltip = badge.tooltip;
  }
  return value > 0 || label !== undefined
    ? { value, tooltip, ...(label === undefined ? {} : { label }) }
    : undefined;
}

function sumTreeBadges(views: readonly RailViewContribution[]): BuiltInViewBadge | undefined {
  let value = 0;
  const tooltips: string[] = [];
  for (const view of views) {
    const badge = (view as Partial<RailView>).badge;
    if (!badge || badge.value <= 0) continue;
    value += badge.value;
    if (badge.tooltip) tooltips.push(badge.tooltip);
  }
  return value > 0 ? { value, tooltip: tooltips.join(", ") } : undefined;
}
