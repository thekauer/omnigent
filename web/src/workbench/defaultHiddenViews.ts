// The views that start hidden (layout plan L11, decision 11): the `workbench.view.defaultHidden`
// setting, a list of view ids or `*` patterns. (Navigation entries are hidden through
// `workbench.menus.customizations`, `sidebar/navigation`.) Every extension's `configurationDefaults` value applies (merged), but a third
// party's patterns match only its own views and entries; built-ins, the product
// (`product.settings`) and the user may name any. The user's own choice (`workbench.view.hidden`,
// `!id` to show) wins over it, and a product's `hiddenViews` removes regardless.
// Under the product's `lockViewLocations` only the product's value applies. Plain data, plus
// the React read.

import {
  type ConfigurationService,
  configurationService,
} from "@/configuration/configurationService";
import { useConfigurationValue } from "@/configuration/useConfiguration";
import { matchesIdPattern, type ProductLayoutPolicy, useProductLayout } from "./productLayout";
import { useWorkbenchScope } from "./workbenchScope";

export const DEFAULT_HIDDEN_VIEWS_SETTING = "workbench.view.defaultHidden";

/** A pattern, and the one extension whose views and entries it may match (any when unset). */
export interface DefaultHiddenPattern {
  readonly pattern: string;
  readonly owner?: string;
}

/** The patterns that apply; a plain string may match anything (a trusted source's). */
export type DefaultHiddenViews = readonly (string | DefaultHiddenPattern)[];

export const NO_DEFAULT_HIDDEN: DefaultHiddenViews = Object.freeze([]);

/** The patterns the setting's value lists: its strings, once each (anything else is left out). */
export function defaultHiddenViewsOf(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return NO_DEFAULT_HIDDEN as readonly string[];
  const patterns = [
    ...new Set(value.filter((item): item is string => typeof item === "string" && item !== "")),
  ];
  return patterns.length === 0 ? (NO_DEFAULT_HIDDEN as readonly string[]) : Object.freeze(patterns);
}

/**
 * The patterns that start hidden now: the product's lock, else (under `lockViewLocations`) the
 * product's default or the built-ins', else the user's value, the product's default, or the
 * schema's default merged with every extension's (a third party's limited to its own).
 */
export function readDefaultHiddenViews(
  service: ConfigurationService = configurationService,
  policy?: Pick<ProductLayoutPolicy, "viewLocationsLocked">,
): DefaultHiddenViews {
  const inspection = service.inspect(DEFAULT_HIDDEN_VIEWS_SETTING);
  if (inspection.lockedValue !== undefined) return defaultHiddenViewsOf(inspection.lockedValue);
  const locked = policy?.viewLocationsLocked() ?? false;
  if (!locked) {
    const chosen = inspection.memoryValue ?? inspection.userValue;
    if (chosen !== undefined) return defaultHiddenViewsOf(chosen);
  }
  if (inspection.policyDefaultValue !== undefined) {
    return defaultHiddenViewsOf(inspection.policyDefaultValue);
  }
  const registry = service.registry;
  const property = registry.getProperty(DEFAULT_HIDDEN_VIEWS_SETTING);
  const patterns: (string | DefaultHiddenPattern)[] = [
    ...defaultHiddenViewsOf(property?.schema.default),
  ];
  for (const contribution of registry.defaultContributions(DEFAULT_HIDDEN_VIEWS_SETTING)) {
    if (locked && !contribution.trusted) continue;
    for (const pattern of defaultHiddenViewsOf(contribution.value)) {
      patterns.push(contribution.trusted ? pattern : { pattern, owner: contribution.source });
    }
  }
  return patterns.length === 0 ? NO_DEFAULT_HIDDEN : Object.freeze(patterns);
}

/** Whether `id`, contributed by `extensionId` (none: the host's), matches a pattern. */
export function matchesDefaultHidden(
  id: string,
  extensionId: string | undefined,
  defaults: DefaultHiddenViews,
): boolean {
  return defaults.some((entry) =>
    typeof entry === "string"
      ? matchesIdPattern(id, [entry])
      : entry.owner === extensionId && matchesIdPattern(id, [entry.pattern]),
  );
}

/** {@link readDefaultHiddenViews} for the mount's product policy, kept current. */
export function useDefaultHiddenViews(
  service: ConfigurationService = configurationService,
): DefaultHiddenViews {
  const { productLayout: policy } = useWorkbenchScope();
  // Subscribed for the re-render: a change of the setting (its default too) or of the policy.
  useProductLayout(policy);
  useConfigurationValue(DEFAULT_HIDDEN_VIEWS_SETTING, service);
  return stable(readDefaultHiddenViews(service, policy));
}

const stableByText = new Map<string, DefaultHiddenViews>();

/** The same array for the same patterns, so readers memoized on it don't re-run. */
function stable(defaults: DefaultHiddenViews): DefaultHiddenViews {
  const text = JSON.stringify(defaults);
  const cached = stableByText.get(text);
  if (cached) return cached;
  if (stableByText.size > 50) stableByText.clear();
  stableByText.set(text, defaults);
  return defaults;
}
