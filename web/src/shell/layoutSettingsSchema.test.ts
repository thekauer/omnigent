import { beforeEach, describe, expect, it } from "vitest";
import workbenchManifest from "@/builtinExtensions/omnigent.workbench/package.json";
import { parseConfigurationContributions } from "@/configuration/configurationContributions";
import { ConfigurationRegistry } from "@/configuration/configurationRegistry";
import { ConfigurationService } from "@/configuration/configurationService";
import { settingsCompletions } from "@/configuration/settingsLanguage";
import { SettingsStore } from "@/configuration/settingsStore";
import { ContextKeyService } from "@/vscodeExtensions/contextKeys";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { ViewsService } from "@/vscodeExtensions/viewsService";
import {
  ACTIVITY_BAR_ORDER_SETTING,
  VIEW_HIDDEN_SETTING,
  VIEW_LOCATIONS_SETTING,
} from "@/workbench/layoutSettings";
import { ViewContainerRegistry } from "@/workbench/viewContainers";
import { registerLayoutSettingsSchema } from "./layoutSettingsSchema";
import { RailViewRegistry } from "./railViews";

function setup() {
  const service = new ConfigurationService(new ConfigurationRegistry(), new SettingsStore());
  service.addExtension(
    "omnigent.workbench",
    parseConfigurationContributions("omnigent.workbench", workbenchManifest.contributes, {
      builtIn: true,
    }).contributions,
    undefined,
    { builtIn: true },
  );
  const registry = new RailViewRegistry();
  const containers = new ViewContainerRegistry({ warn: () => {} });
  const views = new ViewsService({
    registry,
    containers,
    contextKeys: new ContextKeyService(),
    executeCommand: async () => undefined,
    showError: () => {},
  });
  const add = (extensionId: string, contributes: unknown) => {
    const { contributions } = parseContributions(extensionId, contributes);
    views.addExtension(extensionId, contributions);
    views.extensionSettled(extensionId);
  };
  return { service, registry, containers, add };
}

const values = (suggestions: readonly { value: string }[] | undefined) =>
  (suggestions ?? []).map((entry) => entry.value);

beforeEach(() => localStorage.clear());

describe("the layout keys' completions", () => {
  it("offers the registered views, navigation entries and containers, kept current", () => {
    const { service, registry, containers, add } = setup();
    const registration = registerLayoutSettingsSchema(service, registry, containers);
    add("acme.tools", {
      viewsContainers: { activitybar: [{ id: "acme.tools", title: "Tools" }] },
      views: { "acme.tools": [{ id: "acme.tools.list", name: "Things" }] },
    });
    const schema = service.getSchema().properties!;
    const hidden = schema[VIEW_HIDDEN_SETTING]!.items!.suggestions!;
    expect(values(hidden)).toEqual(
      expect.arrayContaining(["acme.tools.list", "omnigent.newSession", "omnigent.inbox.list"]),
    );
    expect(hidden.find((entry) => entry.value === "acme.tools.list")?.description).toBe(
      "Hides the view Things (Tools).",
    );
    const locations = schema[VIEW_LOCATIONS_SETTING]!;
    expect(values(locations.propertySuggestions)).toContain("acme.tools.list");
    expect(
      values(
        typeof locations.additionalProperties === "object"
          ? locations.additionalProperties.suggestions
          : [],
      ),
    ).toContain("acme.tools");
    expect(values(schema[ACTIVITY_BAR_ORDER_SETTING]!.items!.suggestions)).toEqual(["acme.tools"]);
    registration.dispose();
    expect(
      service.getSchema().properties![VIEW_HIDDEN_SETTING]!.items!.suggestions,
    ).toBeUndefined();
  });

  it("offers `!id` for what the defaults hide, and the editor completes it", () => {
    const { service, registry, containers } = setup();
    service.update("workbench.view.defaultHidden", ["omnigent.newSession"]);
    registerLayoutSettingsSchema(service, registry, containers);
    const schema = service.getSchema();
    const hidden = values(schema.properties![VIEW_HIDDEN_SETTING]!.items!.suggestions);
    expect(hidden).toContain("!omnigent.newSession");
    expect(hidden).not.toContain("!omnigent.openUsage");
    const text = '{ "workbench.view.hidden": ["!"] }';
    const labels = settingsCompletions(text, text.indexOf('"!"') + 1, schema).map(
      (item) => item.label,
    );
    expect(labels).toContain('"!omnigent.newSession"');
  });
});
