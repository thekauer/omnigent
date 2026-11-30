// What the user changed about contributed views (layout plan L3): a stacked view collapsed or
// expanded, kept in the layout state over the contribution's `visibility`, and the views the
// user hides or shows, from the settings JSON (`workbench.view.hidden`). Plain data; React reads
// it through `useViewsLayout`.

import { useCallback, useSyncExternalStore } from "react";
import {
  type ConfigurationService,
  configurationService,
} from "@/configuration/configurationService";
import { useConfigurationValue } from "@/configuration/useConfiguration";
import { LAYOUT_SLOTS, type LayoutStateStore } from "./layoutState";
import { type DefaultHiddenViews, matchesDefaultHidden } from "./defaultHiddenViews";
import { readUserViewChoices, VIEW_HIDDEN_SETTING } from "./layoutSettings";
import { isViewRemovedByProduct, type ProductLayoutPolicy } from "./productLayout";
import { createStableSnapshot } from "./stableSnapshot";
import { useWorkbenchScope } from "./workbenchScope";

export interface ViewLayout {
  readonly collapsed?: boolean;
  /** The user's choice from the settings JSON: hidden, or shown over the defaults. */
  readonly hidden?: boolean;
}

export type ViewsLayout = Readonly<Record<string, ViewLayout>>;

const EMPTY: ViewsLayout = Object.freeze({});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The collapsed views the layout state keeps, well-formed entries only. */
function storedCollapsed(store: LayoutStateStore): Record<string, boolean> {
  const stored = store.get(LAYOUT_SLOTS.views);
  const collapsed: Record<string, boolean> = {};
  if (!isRecord(stored)) return collapsed;
  for (const [viewId, value] of Object.entries(stored)) {
    if (viewId === "__proto__" || !isRecord(value)) continue;
    if (typeof value.collapsed === "boolean") collapsed[viewId] = value.collapsed;
  }
  return collapsed;
}

/**
 * Each view's layout: collapsed from the layout state, hidden or shown from the settings JSON
 * (none while the product locks view locations).
 */
export function readViewsLayout(
  store: LayoutStateStore,
  policy: ProductLayoutPolicy,
  service: ConfigurationService = configurationService,
): ViewsLayout {
  const views: Record<string, { collapsed?: boolean; hidden?: boolean }> = {};
  for (const [viewId, collapsed] of Object.entries(storedCollapsed(store))) {
    views[viewId] = { collapsed };
  }
  for (const [viewId, hidden] of Object.entries(readUserViewChoices(store, policy, service))) {
    views[viewId] = { ...views[viewId], hidden };
  }
  return Object.keys(views).length === 0 ? EMPTY : Object.freeze(views);
}

/** Collapses or expands a stacked view (layout state); other slots' entries stay as stored. */
export function setViewCollapsed(
  viewId: string,
  collapsed: boolean,
  store: LayoutStateStore,
): void {
  const stored = store.get(LAYOUT_SLOTS.views);
  const next: Record<string, unknown> = isRecord(stored) ? { ...stored } : {};
  const entry = isRecord(next[viewId]) ? { ...(next[viewId] as Record<string, unknown>) } : {};
  entry.collapsed = collapsed;
  next[viewId] = entry;
  store.set(LAYOUT_SLOTS.views, next);
}

/** Whether a view is collapsed: the user's choice, else its contribution's `visibility`. */
export function isViewCollapsed(
  view: { readonly id: string; readonly visibility?: string },
  layout: ViewsLayout,
): boolean {
  return layout[view.id]?.collapsed ?? view.visibility === "collapsed";
}

/**
 * Whether a view is hidden: removed by the product (`hiddenViews`, or its own container in
 * `hiddenContainers`), else the user's choice (`workbench.view.hidden`), else the defaults
 * (`workbench.view.defaultHidden`, `defaults` here), else its contribution's `visibility`.
 * `policy` is the product policy of the mount the view is drawn in.
 */
export function isViewHidden(
  view: {
    readonly id: string;
    readonly visibility?: string;
    readonly containerId?: string | undefined;
    readonly extensionId?: string;
  },
  layout: ViewsLayout,
  policy: ProductLayoutPolicy,
  defaults: DefaultHiddenViews,
): boolean {
  if (isViewRemovedByProduct(view, policy)) return true;
  const chosen = layout[view.id]?.hidden;
  if (chosen !== undefined) return chosen;
  return matchesDefaultHidden(view.id, view.extensionId, defaults) || view.visibility === "hidden";
}

const snapshot = createStableSnapshot<ViewsLayout>();

export function useViewsLayout(
  given?: LayoutStateStore,
  policy?: ProductLayoutPolicy,
  service: ConfigurationService = configurationService,
): ViewsLayout {
  // The mount's own layout state and product policy unless given.
  const scope = useWorkbenchScope();
  const store = given ?? scope.state;
  const productPolicy = policy ?? scope.productLayout;
  // Re-rendered when the user's hidden views change in the settings JSON.
  useConfigurationValue(VIEW_HIDDEN_SETTING, service);
  const subscribe = useCallback(
    (listener: () => void) => {
      const unsubscribers = [store.subscribe(listener), productPolicy.subscribe(listener)];
      return () => {
        for (const unsubscribe of unsubscribers) unsubscribe();
      };
    },
    [store, productPolicy],
  );
  return useSyncExternalStore(
    subscribe,
    () => snapshot(store, productPolicy, () => readViewsLayout(store, productPolicy, service)),
    () => EMPTY,
  );
}
