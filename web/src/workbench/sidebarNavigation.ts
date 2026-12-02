// The side bar's navigation (layout plan L5, decision 10): the `omnigent.conversations.navigation`
// view draws the entries of the `sidebar/navigation` menu, each a command with a title and an
// icon, gated by its `when`. The built-in entries (New session, Automations, Workflows, Inbox,
// Canvas, the extension pages, Usage) are the sessions container's own menu, drawn as the host's
// rows; other extensions add command entries after them. Entries are hidden and ordered only
// through `workbench.menus.customizations` under `sidebar/navigation` (menus plan, "User hiding
// and order"); `workbench.view.hidden` is for views. Products remove entries (`layout.hiddenViews`).

import { useCallback, useSyncExternalStore } from "react";
import conversationsManifest from "@/builtinExtensions/omnigent.conversations/package.json";
import { parseContributions } from "@/vscodeExtensions/contributions";
import type { WhenClause } from "@/vscodeExtensions/when";
import { parseMenuGroup } from "@/menus/menuItems";
import { type MenuCustomization, customizedGroup } from "@/menus/menuCustomizations";
import { useConfigurationValue } from "@/configuration/useConfiguration";
import {
  type ConfigurationService,
  configurationService,
} from "@/configuration/configurationService";
import { type LayoutStateStore, layoutState } from "./layoutState";
import { readUserViewChoices, type ViewChoices, VIEW_HIDDEN_SETTING } from "./layoutSettings";
import { type ProductLayoutPolicy, productLayout } from "./productLayout";
import { useWorkbenchScope } from "./workbenchScope";
import { ProductKeyedEntries } from "@/menus/productKeyedEntries";
import { activeProductMenus, type ProductMenusPolicy } from "@/menus/productMenus";

export interface NavigationEntry {
  /** The command the entry runs (and its id for hiding). */
  readonly id: string;
  readonly title: string;
  /** A name from the view icon allowlist. */
  readonly icon: string | undefined;
  readonly when: WhenClause | undefined;
  readonly extensionId: string;
  /** The sessions container's own: drawn as the host's row. */
  readonly builtIn: boolean;
  /** The extension's name, shown as the row's tooltip (its provenance). */
  readonly provenance?: string;
  /** The command a replaced built-in row runs (the product's), when it isn't `id`. */
  readonly command?: string;
  /** A built-in's place in its manifest (`navigation@N`), the default order. */
  readonly order?: number;
}

/** The ids of the built-in entries. */
export const NavigationEntries = Object.freeze({
  newSession: "omnigent.newSession",
  automations: "omnigent.openAutomations",
  workflows: "omnigent.openWorkflows",
  inbox: "omnigent.openInbox",
  canvas: "omnigent.openCanvas",
  extensionPages: "omnigent.showExtensionPages",
  usage: "omnigent.openUsage",
});

let builtIns: readonly NavigationEntry[] | undefined;

/** The sessions container's own entries, in its manifest's order. */
export function builtInNavigationEntries(): readonly NavigationEntry[] {
  builtIns ??= (() => {
    const { contributions } = parseContributions(
      "omnigent.conversations",
      conversationsManifest.contributes,
      { builtIn: true },
    );
    return Object.freeze(
      contributions.navigationMenu.map((item) => {
        const command = contributions.commands.find((info) => info.command === item.command);
        return Object.freeze({
          id: item.command,
          title: command?.title ?? item.command,
          icon: command?.icon,
          when: item.when,
          extensionId: "omnigent.conversations",
          builtIn: true,
          order: parseMenuGroup(item.group).order,
        });
      }),
    );
  })();
  return builtIns;
}

/** Other extensions' entries, as the views service keeps them under the context keys. */
export interface ContributedNavigationEntry extends NavigationEntry {
  /** Whether its `when` holds now. */
  readonly active: boolean;
}

function keyOf(entry: ContributedNavigationEntry): unknown[] {
  return [
    entry.id,
    entry.title,
    entry.icon,
    entry.extensionId,
    entry.active,
    entry.command,
    entry.when?.source,
  ];
}

/**
 * The window's contributed navigation entries, per mount's product policy (`snapshotFor`). The
 * views service resolves them (`setResolver`); `set` gives the same list for every policy.
 */
class ContributedNavigation extends ProductKeyedEntries<ContributedNavigationEntry> {
  constructor() {
    super(keyOf);
  }

  set(entries: readonly ContributedNavigationEntry[]): void {
    this.setResolver(() => entries);
  }
}

/** The window's contributed navigation entries. */
export const contributedNavigation = new ContributedNavigation();

/** The navigation entries under the mount's own policy (the window's active one without `policy`). */
export function useContributedNavigation(
  policy?: ProductMenusPolicy,
): readonly ContributedNavigationEntry[] {
  const subscribe = useCallback(
    (listener: () => void) => {
      const stop = contributedNavigation.subscribe(listener);
      const stopPolicy = policy?.subscribe(listener);
      return () => {
        stop();
        stopPolicy?.();
      };
    },
    [policy],
  );
  const read = () => contributedNavigation.snapshotFor((policy ?? activeProductMenus).get());
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * The `@order` a customization gives an entry (`sidebar/navigation`'s `group@order`), or the
 * entry's own place (a built-in's manifest order). Contributed entries without one keep their
 * registration order after the rest: with no customization the order is the one drawn before.
 */
export function navigationOrderOf(
  entry: NavigationEntry,
  customization: MenuCustomization | undefined,
): number {
  const group = customizedGroup(customization, entry.id, entry.extensionId);
  if (group !== undefined && group.includes("@")) return parseMenuGroup(group).order;
  return entry.order ?? Number.POSITIVE_INFINITY;
}

/**
 * The entries in their drawn order: by `navigationOrderOf`, ties and unordered entries in the
 * order they came (built-ins first, then the others). Unchanged when nothing orders them.
 */
export function orderNavigationEntries<T extends NavigationEntry>(
  entries: readonly T[],
  customization: MenuCustomization | undefined,
): readonly T[] {
  if (!customization || customization.order.size === 0) return entries;
  return entries
    .map((entry, index) => ({ entry, index, order: navigationOrderOf(entry, customization) }))
    .sort((left, right) => {
      if (left.order === right.order) return left.index - right.index;
      return left.order < right.order ? -1 : 1;
    })
    .map(({ entry }) => entry);
}

/** The menu the side bar's entries are customized under. */
export const NAVIGATION_MENU_ID = "sidebar/navigation";

/** The navigation entries known now (built-in, then contributed), as the migration reads them. */
export function navigationRefsNow(): readonly NavigationEntry[] {
  return [...builtInNavigationEntries(), ...contributedNavigation.getSnapshot()];
}

/**
 * The entries a `workbench.view.hidden` choice still hides until the migration moves them into
 * `workbench.menus.customizations` (`migrateLayoutIntent`): a navigation entry's id there is
 * hidden as before, never shown by it (the choice is read only until the write lands). None
 * while the product locks view locations.
 */
export function pendingNavigationHidden(
  store: LayoutStateStore = layoutState,
  policy: ProductLayoutPolicy = productLayout,
  service: ConfigurationService = configurationService,
): ViewChoices {
  return readUserViewChoices(store, policy, service);
}

const NO_PENDING: ViewChoices = Object.freeze({});
const pendingCaches = new WeakMap<LayoutStateStore, { text: string; choices: ViewChoices }>();

/** The not-yet-migrated hides of the mount's navigation, re-read on a change. */
export function useNavigationPendingHidden(given?: LayoutStateStore): ViewChoices {
  const scope = useWorkbenchScope();
  // Re-rendered when the settings JSON's hidden entries change.
  useConfigurationValue(VIEW_HIDDEN_SETTING);
  const store = given ?? scope.state;
  const policy = scope.productLayout;
  const subscribe = useCallback(
    (listener: () => void) => {
      const unsubscribers = [store.subscribe(listener), policy.subscribe(listener)];
      return () => {
        for (const unsubscribe of unsubscribers) unsubscribe();
      };
    },
    [store, policy],
  );
  return useSyncExternalStore(
    subscribe,
    () => {
      const choices = pendingNavigationHidden(store, policy);
      const text = JSON.stringify(choices);
      const cached = pendingCaches.get(store);
      if (cached?.text === text) return cached.choices;
      pendingCaches.set(store, { text, choices });
      return choices;
    },
    () => NO_PENDING,
  );
}
