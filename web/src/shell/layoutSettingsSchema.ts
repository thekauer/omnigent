// The settings JSON editor's completions for the layout keys (layout plan, JSON-only follow-up):
// the ids of the views, navigation entries and containers registered now, offered for
// `workbench.view.hidden`, `workbench.views.locations` and the activity bar's order and hidden
// items, each with what it names. Suggestions only: an id of an extension not loaded yet is
// still a valid value.

import { allBuiltInContainerViews } from "@/builtinExtensions/builtInContainers";
import {
  type ConfigurationService,
  configurationService,
} from "@/configuration/configurationService";
import { escapeMarkdown } from "@/configuration/markdownText";
import type { SettingsSchemaNode, SettingsSuggestion } from "@/configuration/settingsSchema";
import { Disposable } from "@/vscodeExtensions/base";
import { matchesDefaultHidden, readDefaultHiddenViews } from "@/workbench/defaultHiddenViews";
import {
  ACTIVITY_BAR_HIDDEN_SETTING,
  ACTIVITY_BAR_ORDER_SETTING,
  VIEW_HIDDEN_SETTING,
  VIEW_LOCATIONS_SETTING,
} from "@/workbench/layoutSettings";
import { builtInNavigationEntries, contributedNavigation } from "@/workbench/sidebarNavigation";
import { type ViewContainerRegistry, viewContainers } from "@/workbench/viewContainers";
import { generatedContainerId } from "@/workbench/viewLocations";
import { type RailViewContribution, type RailViewRegistry, railViews } from "./railViews";

/** Every view: the registered ones, then the built-in containers' manifest views not yet. */
export function allViews(registry: RailViewRegistry = railViews): readonly RailViewContribution[] {
  const registered = registry.getSnapshot().views;
  const ids = new Set(registered.map((view) => view.id));
  return [...registered, ...allBuiltInContainerViews().filter((view) => !ids.has(view.id))];
}

const LOCATION_NAMES: Readonly<Record<string, string>> = {
  sidebar: "Side bar",
  auxiliarybar: "Secondary side bar",
  panel: "Panel",
};

interface Sources {
  readonly views: RailViewRegistry;
  readonly containers: ViewContainerRegistry;
}

function containerTitle(containerId: string | undefined, sources: Sources): string | undefined {
  if (containerId === undefined) return "the secondary side bar";
  return sources.containers.getSnapshot().containers.find((entry) => entry.id === containerId)
    ?.title;
}

/** The views and navigation entries `workbench.view.hidden` may name, with `!id` for defaults. */
export function hiddenViewSuggestions(
  sources: Sources,
  service: ConfigurationService,
): SettingsSuggestion[] {
  const defaults = readDefaultHiddenViews(service);
  const suggestions: SettingsSuggestion[] = [];
  const shown: SettingsSuggestion[] = [];
  const add = (id: string, description: string, extensionId: string | undefined) => {
    suggestions.push({ value: id, description: `Hides ${description}.` });
    if (matchesDefaultHidden(id, extensionId, defaults)) {
      shown.push({ value: `!${id}`, description: `Shows ${description}, hidden by default.` });
    }
  };
  for (const view of allViews(sources.views)) {
    const where = containerTitle(view.containerId, sources);
    add(
      view.id,
      `the view ${escapeMarkdown(view.name)}${where ? ` (${escapeMarkdown(where)})` : ""}`,
      view.extensionId,
    );
  }
  for (const entry of [...builtInNavigationEntries(), ...contributedNavigation.getSnapshot()]) {
    add(
      entry.id,
      `the navigation entry ${escapeMarkdown(entry.title)}`,
      entry.builtIn ? undefined : entry.extensionId,
    );
  }
  return dedupe([...suggestions, ...shown]);
}

/** The views `workbench.views.locations` may put elsewhere (a rail tab's built-in can't move). */
export function movableViewSuggestions(sources: Sources): SettingsSuggestion[] {
  return dedupe(
    allViews(sources.views)
      .filter((view) => view.builtInTab === undefined)
      .map((view) => {
        const where = containerTitle(view.containerId, sources);
        return {
          value: view.id,
          description: `The view ${escapeMarkdown(view.name)}${where ? `, in ${escapeMarkdown(where)} by default` : ""}.`,
        };
      }),
  );
}

/** The containers a view may be put in: the side bar's and the secondary side bar's. */
export function containerSuggestions(
  sources: Sources,
  locations: readonly string[] = ["sidebar", "auxiliarybar"],
): SettingsSuggestion[] {
  return dedupe(
    sources.containers
      .getSnapshot()
      .containers.filter((container) => locations.includes(container.location))
      .map((container) => ({
        value: container.id,
        description: `${LOCATION_NAMES[container.location] ?? container.location}: ${escapeMarkdown(container.title)}.`,
      })),
  );
}

/** A side bar entry of its own for each view that may move (`workbench.view.generated.<id>`). */
export function generatedContainerSuggestions(sources: Sources): SettingsSuggestion[] {
  return dedupe(
    allViews(sources.views)
      .filter((view) => view.builtInTab === undefined)
      .map((view) => ({
        value: generatedContainerId(view.id),
        description: `A side bar entry of its own for the view ${escapeMarkdown(view.name)}.`,
      })),
  );
}

function dedupe(suggestions: readonly SettingsSuggestion[]): SettingsSuggestion[] {
  const seen = new Set<string>();
  return suggestions.filter((entry) => {
    if (seen.has(entry.value)) return false;
    seen.add(entry.value);
    return true;
  });
}

function withItems(
  schema: SettingsSchemaNode,
  suggestions: SettingsSuggestion[],
): SettingsSchemaNode {
  return { ...schema, items: { ...schema.items, suggestions } };
}

/** Registers the layout keys' completions on `service`; returns the removal. */
export function registerLayoutSettingsSchema(
  service: ConfigurationService = configurationService,
  views: RailViewRegistry = railViews,
  containers: ViewContainerRegistry = viewContainers,
): Disposable {
  const sources: Sources = { views, containers };
  const subscribe = (listener: () => void) => {
    const unsubscribers = [
      views.subscribe(listener),
      containers.subscribe(listener),
      contributedNavigation.subscribe(listener),
    ];
    return () => {
      for (const unsubscribe of unsubscribers) unsubscribe();
    };
  };
  // The `!id` suggestions follow the defaults, which other settings set.
  const subscribeWithDefaults = (listener: () => void) => {
    const stop = subscribe(listener);
    const stopSettings = service.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("workbench.view.defaultHidden")) listener();
    });
    return () => {
      stop();
      stopSettings();
    };
  };
  const removals = [
    service.augmentSchema(
      VIEW_HIDDEN_SETTING,
      (schema) => withItems(schema, hiddenViewSuggestions(sources, service)),
      subscribeWithDefaults,
    ),
    service.augmentSchema(
      VIEW_LOCATIONS_SETTING,
      (schema) => ({
        ...schema,
        propertySuggestions: movableViewSuggestions(sources),
        ...(typeof schema.additionalProperties === "object"
          ? {
              additionalProperties: {
                ...schema.additionalProperties,
                suggestions: [
                  ...containerSuggestions(sources),
                  ...generatedContainerSuggestions(sources),
                ],
              },
            }
          : {}),
      }),
      subscribe,
    ),
    ...[ACTIVITY_BAR_ORDER_SETTING, ACTIVITY_BAR_HIDDEN_SETTING].map((key) =>
      service.augmentSchema(
        key,
        (schema) => withItems(schema, containerSuggestions(sources, ["sidebar"])),
        subscribe,
      ),
    ),
  ];
  return new Disposable(() => {
    for (const remove of removals) remove();
  });
}
