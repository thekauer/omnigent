// The activity bar's settings (layout plan L4): where it sits (`workbench.activityBar.location`)
// and the user's order and hidden items (`workbench.activityBar.order`, `.hidden`), all in the
// settings JSON. Plain data, plus the React reads.

import { useCallback, useSyncExternalStore } from "react";
import {
  type ConfigurationService,
  configurationService,
} from "@/configuration/configurationService";
import { useConfigurationValue } from "@/configuration/useConfiguration";
import { type LayoutStateStore, layoutState } from "./layoutState";
import {
  ACTIVITY_BAR_HIDDEN_SETTING,
  ACTIVITY_BAR_ORDER_SETTING,
  type ActivityBarChoices,
  readActivityBarChoices,
} from "./layoutSettings";
import { LayoutTokens, readLengthToken } from "./layoutTokens";
import { matchesIdPattern, productLayout, useProductHidesPart } from "./productLayout";
import type { LayoutService } from "./layoutService";
import { createStableSnapshot } from "./stableSnapshot";
import { useWorkbenchScope } from "./workbenchScope";

export const ACTIVITY_BAR_LOCATION_SETTING = "workbench.activityBar.location";

export type ActivityBarLocation = "default" | "top" | "bottom" | "hidden";

/** The bar's width beside the side bar, as the mount reserves it (`ui-activitybar-width`). */
export function activityBarWidthPx(layout: LayoutService): number {
  return readLengthToken(LayoutTokens.activityBarWidth, () => 48, layout);
}

const LOCATIONS: readonly ActivityBarLocation[] = ["default", "top", "bottom", "hidden"];

export function activityBarLocationOf(value: unknown): ActivityBarLocation {
  return LOCATIONS.includes(value as ActivityBarLocation)
    ? (value as ActivityBarLocation)
    : "hidden";
}

/** The setting's value; `hidden` (today's look) when nothing sets it. */
export function useActivityBarLocation(
  service: ConfigurationService = configurationService,
): ActivityBarLocation {
  const location = activityBarLocationOf(
    useConfigurationValue(ACTIVITY_BAR_LOCATION_SETTING, service),
  );
  // A product that hides the part removes it wherever the setting puts it.
  const { productLayout: policy } = useWorkbenchScope();
  return useProductHidesPart("workbench.parts.activitybar", policy) ? "hidden" : location;
}

/** VS Code's toggle: a hidden bar comes back at `default`, any other location hides it. */
export function toggleActivityBarVisibility(
  service: ConfigurationService = configurationService,
): void {
  const location = activityBarLocationOf(service.getValue(ACTIVITY_BAR_LOCATION_SETTING));
  service.update(ACTIVITY_BAR_LOCATION_SETTING, location === "hidden" ? "default" : "hidden");
}

/** The user's order and hidden items (`workbench.activityBar.order` and `.hidden`). */
export type ActivityBarItemsState = ActivityBarChoices;

const EMPTY: ActivityBarItemsState = Object.freeze({ order: [], hidden: [] });

/** The user's order and hidden items, with the layout state's not migrated yet. */
export function readActivityBarItems(
  store: LayoutStateStore = layoutState,
  service: ConfigurationService = configurationService,
): ActivityBarItemsState {
  return readActivityBarChoices(store, service);
}

/** `ids` in the user's order: the stored ones first, as stored, then the rest as they came. */
export function orderActivityBarItems<T extends { readonly id: string }>(
  items: readonly T[],
  state: ActivityBarItemsState,
  productOrder: readonly string[] = productLayout.get().containerOrder ?? [],
): T[] {
  const rank = new Map(state.order.map((id, index) => [id, index]));
  // The product's order (ids or `*` patterns) is the default the user's moves start from.
  const productRank = (id: string) => {
    const index = productOrder.findIndex((pattern) => matchesIdPattern(id, [pattern]));
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  };
  const byProduct = items
    .map((item, index) => ({ item, index }))
    .sort(
      (left, right) =>
        productRank(left.item.id) - productRank(right.item.id) || left.index - right.index,
    )
    .map(({ item }) => item);
  return byProduct
    .map((item, index) => ({ item, index }))
    .sort(
      (left, right) =>
        (rank.get(left.item.id) ?? Number.MAX_SAFE_INTEGER) -
          (rank.get(right.item.id) ?? Number.MAX_SAFE_INTEGER) || left.index - right.index,
    )
    .map(({ item }) => item);
}

const snapshot = createStableSnapshot<ActivityBarItemsState>();

export function useActivityBarItems(
  given?: LayoutStateStore,
  service: ConfigurationService = configurationService,
): ActivityBarItemsState {
  // The mount's own layout state and product policy unless given.
  const scope = useWorkbenchScope();
  const store = given ?? scope.state;
  // Re-rendered when the settings change.
  useConfigurationValue(ACTIVITY_BAR_ORDER_SETTING, service);
  useConfigurationValue(ACTIVITY_BAR_HIDDEN_SETTING, service);
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store]);
  return useSyncExternalStore(
    subscribe,
    () => snapshot(store, scope.productLayout, () => readActivityBarItems(store, service)),
    () => EMPTY,
  );
}
