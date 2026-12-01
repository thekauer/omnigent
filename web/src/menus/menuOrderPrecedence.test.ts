// Order precedence (menus plan, "Validation 1 rules"): the user's `order` beats the product's
// default, which beats the defaults; among `configurationDefaults` a trusted layer's rule beats an
// extension's own rule for its entry; another extension's rule never applies to an entry.
import { beforeEach, describe, expect, it } from "vitest";
import workbenchManifest from "@/builtinExtensions/omnigent.workbench/package.json";
import { parseConfigurationContributions } from "@/configuration/configurationContributions";
import { ConfigurationRegistry } from "@/configuration/configurationRegistry";
import { ConfigurationService } from "@/configuration/configurationService";
import { SettingsStore } from "@/configuration/settingsStore";
import {
  customizedGroup,
  MENU_CUSTOMIZATIONS_SETTING,
  readMenuCustomizations,
} from "./menuCustomizations";

const OWNER = "acme.tools";
const ENTRY = "acme.tools.run";
const MENU = "view/title";

function newSettings(): ConfigurationService {
  const settings = new ConfigurationService(new ConfigurationRegistry(), new SettingsStore());
  settings.addExtension(
    "omnigent.workbench",
    parseConfigurationContributions("omnigent.workbench", workbenchManifest.contributes, {
      builtIn: true,
    }).contributions,
    undefined,
    { builtIn: true },
  );
  return settings;
}

/** An extension's configurationDefaults of the menus key; `trusted` as a built-in's. */
function defaults(id: string, order: Record<string, string>, trusted = false) {
  const value = { [MENU]: { order } };
  return parseConfigurationContributions(
    id,
    { configurationDefaults: { [MENU_CUSTOMIZATIONS_SETTING]: value } },
    { builtIn: trusted },
  ).contributions;
}

beforeEach(() => localStorage.clear());

const groupOf = (settings: ConfigurationService) =>
  customizedGroup(readMenuCustomizations(settings).get(MENU), ENTRY, OWNER);

describe("order precedence", () => {
  it("the user's order beats the product's default", () => {
    const settings = newSettings();
    settings.setPolicy("product", {
      defaults: {
        [MENU_CUSTOMIZATIONS_SETTING]: { [MENU]: { order: { [ENTRY]: "navigation@1" } } },
      },
    });
    expect(groupOf(settings)).toBe("navigation@1");
    settings.update(MENU_CUSTOMIZATIONS_SETTING, {
      [MENU]: { order: { [ENTRY]: "navigation@9" } },
    });
    expect(groupOf(settings)).toBe("navigation@9");
  });

  it("the product's default beats an extension's configurationDefaults", () => {
    const settings = newSettings();
    settings.addExtension(OWNER, defaults(OWNER, { [ENTRY]: "navigation@5" }));
    expect(groupOf(settings)).toBe("navigation@5");
    settings.setPolicy("product", {
      defaults: {
        [MENU_CUSTOMIZATIONS_SETTING]: { [MENU]: { order: { [ENTRY]: "navigation@1" } } },
      },
    });
    expect(groupOf(settings)).toBe("navigation@1");
  });

  it("a trusted configurationDefaults rule beats the owner's own rule for its entry", () => {
    const settings = newSettings();
    settings.addExtension(OWNER, defaults(OWNER, { [ENTRY]: "navigation@5" }));
    settings.addExtension(
      "omnigent.builtin",
      defaults("omnigent.builtin", { [ENTRY]: "navigation@2" }, true),
      undefined,
      { builtIn: true },
    );
    expect(groupOf(settings)).toBe("navigation@2");
  });

  it("the owner's own rule applies when no trusted rule names the entry", () => {
    const settings = newSettings();
    settings.addExtension(OWNER, defaults(OWNER, { [ENTRY]: "navigation@5" }));
    expect(groupOf(settings)).toBe("navigation@5");
  });

  it("another extension's rule for the entry never applies", () => {
    const settings = newSettings();
    settings.addExtension("acme.other", defaults("acme.other", { [ENTRY]: "navigation@0" }));
    expect(groupOf(settings)).toBeUndefined();
    settings.update(MENU_CUSTOMIZATIONS_SETTING, { [MENU]: { order: { [ENTRY]: "1_more@3" } } });
    expect(groupOf(settings)).toBe("1_more@3");
  });
});
