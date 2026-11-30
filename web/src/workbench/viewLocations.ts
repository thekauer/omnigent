// Where views are (layout plan L6), VS Code's view descriptor service: the user puts a view in
// another container with the settings JSON's `workbench.views.locations` (`{ view: container }`);
// its contribution keeps where its extension put it, so removing the entry (or "View: Reset View
// Locations") goes back there. A view put in `workbench.view.generated.<view id>` gets a side
// bar entry of its own that exists while a view is in it. A product's `lockViewLocations` keeps
// every view where its extension put it. Plain data, plus the React read.

import { useCallback, useSyncExternalStore } from "react";
import {
  type ConfigurationService,
  configurationService,
} from "@/configuration/configurationService";
import { useConfigurationValue } from "@/configuration/useConfiguration";
import type { LayoutStateStore } from "./layoutState";
import { readUserViewLocations, VIEW_LOCATIONS_SETTING } from "./layoutSettings";
import {
  isContainerHiddenByProduct,
  isViewRemovedByProduct,
  type ProductLayoutPolicy,
} from "./productLayout";
import { createStableSnapshot } from "./stableSnapshot";
import { useWorkbenchScope } from "./workbenchScope";
import {
  HOST_CONTAINER_OWNER,
  RIGHT_PANEL_CONTAINER,
  type ViewContainerDescriptor,
  type ViewContainerLocation,
  type ViewContainerRegistry,
  viewContainers,
} from "./viewContainers";

/** `{ [view id]: container id }`: the views the user put elsewhere. */
export type ViewLocations = Readonly<Record<string, string>>;

/** What moving reads of a view: its id, where its extension put it, and how it is drawn. */
export interface MovableView {
  readonly id: string;
  readonly name: string;
  readonly icon?: string | undefined;
  readonly containerId?: string | undefined;
  /** A host component's view: drawn in side bars only. */
  readonly builtInView?: string | undefined;
  /** A rail tab's built-in view: the rail draws it, so it doesn't move. */
  readonly builtInTab?: string | undefined;
}

const EMPTY: ViewLocations = Object.freeze({});

/** A side bar entry of its own for a view (`workbench.views.locations`): its id names the view. */
export const GENERATED_CONTAINER_PREFIX = "workbench.view.generated.";

export function generatedContainerId(viewId: string): string {
  return `${GENERATED_CONTAINER_PREFIX}${viewId}`;
}

export function isGeneratedContainer(id: string): boolean {
  return id.startsWith(GENERATED_CONTAINER_PREFIX) && id.length > GENERATED_CONTAINER_PREFIX.length;
}

/** The container a view's extension put it in. */
export function defaultContainerOf(view: Pick<MovableView, "containerId">): string {
  return view.containerId ?? RIGHT_PANEL_CONTAINER;
}

/**
 * Where the user put views (`workbench.views.locations`, with the layout state's moves not
 * migrated yet); none while the product locks view locations.
 */
export function readViewLocations(
  store: LayoutStateStore,
  policy: ProductLayoutPolicy,
  service: ConfigurationService = configurationService,
): ViewLocations {
  return readUserViewLocations(store, policy, service);
}

/** Where a container draws its views: the registry's, `sidebar` for a generated one. */
export function containerLocation(
  containerId: string,
  registry: ViewContainerRegistry = viewContainers,
): ViewContainerLocation | undefined {
  if (isGeneratedContainer(containerId)) return "sidebar";
  return registry.get(containerId)?.location;
}

/** The locations a view may be drawn at: side bars only for a host component's view. */
export function allowedLocations(view: MovableView): readonly ViewContainerLocation[] {
  return view.builtInView !== undefined ? ["sidebar"] : ["sidebar", "auxiliarybar"];
}

/**
 * The container a view is drawn in: where the user moved it, when that container exists and
 * may draw it, else where its extension put it.
 */
export function viewContainerFor(
  view: MovableView,
  locations: ViewLocations,
  policy: ProductLayoutPolicy,
  registry: ViewContainerRegistry = viewContainers,
): string {
  const moved = Object.hasOwn(locations, view.id) ? locations[view.id] : undefined;
  if (moved !== undefined && view.builtInTab === undefined) {
    const location = containerLocation(moved, registry);
    if (
      location !== undefined &&
      allowedLocations(view).includes(location) &&
      !isContainerHiddenByProduct(moved, policy)
    ) {
      return moved;
    }
  }
  return defaultContainerOf(view);
}

/**
 * The generated side bar entries with a view in them, in the order their first views come:
 * titled and drawn with that view's name and icon.
 */
export function generatedContainers(
  views: readonly MovableView[],
  locations: ViewLocations,
  policy: ProductLayoutPolicy,
  registry: ViewContainerRegistry = viewContainers,
): readonly ViewContainerDescriptor[] {
  const seen = new Map<string, ViewContainerDescriptor>();
  for (const view of views) {
    // A view the product removed makes no entry.
    if (isViewRemovedByProduct(view, policy)) continue;
    const containerId = viewContainerFor(view, locations, policy, registry);
    if (!isGeneratedContainer(containerId) || seen.has(containerId)) continue;
    // The view the entry was made for names it while it is there; another view otherwise.
    const owner =
      views.find(
        (candidate) =>
          generatedContainerId(candidate.id) === containerId &&
          viewContainerFor(candidate, locations, policy, registry) === containerId,
      ) ?? view;
    seen.set(
      containerId,
      Object.freeze({
        id: containerId,
        title: owner.name,
        icon: owner.icon,
        location: "sidebar",
        extensionId: HOST_CONTAINER_OWNER,
        builtIn: false,
        order: seen.size,
      }),
    );
  }
  return [...seen.values()];
}

const snapshot = createStableSnapshot<ViewLocations>();

/** Where the user put views, kept current (the same object while they don't change). */
export function useViewLocations(
  given?: LayoutStateStore,
  policy?: ProductLayoutPolicy,
  service: ConfigurationService = configurationService,
): ViewLocations {
  // The mount's own layout state and product policy unless given.
  const scope = useWorkbenchScope();
  const store = given ?? scope.state;
  const productPolicy = policy ?? scope.productLayout;
  // Re-rendered when the settings JSON's locations change.
  useConfigurationValue(VIEW_LOCATIONS_SETTING, service);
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
    () => snapshot(store, productPolicy, () => readViewLocations(store, productPolicy, service)),
    () => EMPTY,
  );
}
