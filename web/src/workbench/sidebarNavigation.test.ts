// The side bar's navigation under the menus key (menus plan, "User hiding and order"): the
// settings' `sidebar/navigation` hides and orders its entries, `workbench.view.hidden` keeps a
// navigation id hidden only until the migration moves it, and the built-in rows reorder.
import { beforeEach, describe, expect, it } from "vitest";
import workbenchManifest from "@/builtinExtensions/omnigent.workbench/package.json";
import { parseConfigurationContributions } from "@/configuration/configurationContributions";
import { ConfigurationRegistry } from "@/configuration/configurationRegistry";
import { ConfigurationService } from "@/configuration/configurationService";
import { SettingsStore } from "@/configuration/settingsStore";
import {
  customizedGroup,
  isHiddenByCustomization,
  MENU_CUSTOMIZATIONS_SETTING,
  readMenuCustomizations,
} from "@/menus/menuCustomizations";
import { LAYOUT_SLOTS, LayoutStateStore } from "./layoutState";
import { ProductLayoutPolicy } from "./productLayout";
import {
  installLayoutIntentMigration,
  migrateLayoutIntent,
  VIEW_HIDDEN_SETTING,
} from "./layoutSettings";
import {
  type NavigationEntry,
  NavigationEntries,
  builtInNavigationEntries,
  contributedNavigation,
  orderNavigationEntries,
  pendingNavigationHidden,
} from "./sidebarNavigation";
import { activeProductMenus } from "@/menus/productMenus";

const NEW_SESSION = NavigationEntries.newSession;
const USAGE = NavigationEntries.usage;
const INBOX = NavigationEntries.inbox;
const FILES_VIEW = "omnigent.files.view";
const MENU = "sidebar/navigation";
const CONVERSATIONS = "omnigent.conversations";

function configuration(
  product?: unknown,
  lock = false,
  settings: SettingsStore = new SettingsStore(),
): ConfigurationService {
  const service = new ConfigurationService(new ConfigurationRegistry(), settings);
  service.addExtension(
    "omnigent.workbench",
    parseConfigurationContributions("omnigent.workbench", workbenchManifest.contributes, {
      builtIn: true,
    }).contributions,
    undefined,
    { builtIn: true },
  );
  // `product` is the menus key's value, as the product's settings give it.
  if (product) {
    service.setPolicy(
      "product",
      lock
        ? { locked: { [MENU_CUSTOMIZATIONS_SETTING]: product } }
        : { defaults: { [MENU_CUSTOMIZATIONS_SETTING]: product } },
    );
  }
  return service;
}

const navigationRefs = builtInNavigationEntries().map((entry) => ({
  id: entry.id,
  extensionId: CONVERSATIONS,
}));

const hiddenNavigation = (service: ConfigurationService) =>
  (readMenuCustomizations(service).get(MENU)?.hidden ?? []).map((rule) => rule.pattern);

const isHidden = (service: ConfigurationService, id: string) =>
  isHiddenByCustomization(readMenuCustomizations(service).get(MENU), id, CONVERSATIONS);

beforeEach(() => {
  localStorage.clear();
});

describe("the migration of navigation hiding into the menus key", () => {
  it("moves the navigation ids of workbench.view.hidden into sidebar/navigation.hidden, views stay", () => {
    const service = configuration();
    service.update(VIEW_HIDDEN_SETTING, [NEW_SESSION, FILES_VIEW]);
    const store = new LayoutStateStore();
    expect(migrateLayoutIntent(store, service, navigationRefs)).toBe("migrated");
    expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual([FILES_VIEW]);
    expect(service.getValue(MENU_CUSTOMIZATIONS_SETTING)).toEqual({
      [MENU]: { hidden: [NEW_SESSION] },
    });
    expect(isHidden(service, NEW_SESSION)).toBe(true);
    // Only navigation ids were pending; none is left in workbench.view.hidden.
    expect(pendingNavigationHidden(store, undefined, service)).not.toHaveProperty(NEW_SESSION);
  });

  it("moves the old navigation slot too, and clears it once the write lands", () => {
    const service = configuration();
    const store = new LayoutStateStore();
    store.set(LAYOUT_SLOTS.hiddenNavigationEntries, { [USAGE]: true, [INBOX]: false });
    expect(migrateLayoutIntent(store, service, navigationRefs)).toBe("migrated");
    expect(store.get(LAYOUT_SLOTS.hiddenNavigationEntries)).toBeUndefined();
    expect(isHidden(service, USAGE)).toBe(true);
    expect(isHidden(service, INBOX)).toBe(false);
  });

  it("keeps the ids hidden and the old values in place when the write is refused", () => {
    const service = configuration();
    service.update(VIEW_HIDDEN_SETTING, [NEW_SESSION]);
    const store = new LayoutStateStore();
    store.set(LAYOUT_SLOTS.hiddenNavigationEntries, { [USAGE]: true });
    service.updateUserPaths = () => false;
    expect(migrateLayoutIntent(store, service, navigationRefs)).toBe("kept");
    // Nothing moved: the settings and the slot still hold the choices and still hide them.
    expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual([NEW_SESSION]);
    expect(store.get(LAYOUT_SLOTS.hiddenNavigationEntries)).toEqual({ [USAGE]: true });
    expect(pendingNavigationHidden(store, undefined, service)).toEqual({
      [NEW_SESSION]: true,
      [USAGE]: true,
    });
    expect(isHidden(service, NEW_SESSION)).toBe(false);
  });

  it("keeps the ids hidden when a product lock keeps the menus key from being written", () => {
    const service = configuration({ [MENU]: { hidden: [] } }, true);
    service.update(VIEW_HIDDEN_SETTING, [NEW_SESSION]);
    const store = new LayoutStateStore();
    expect(migrateLayoutIntent(store, service, navigationRefs)).toBe("kept");
    expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual([NEW_SESSION]);
    expect(pendingNavigationHidden(store, undefined, service)).toEqual({ [NEW_SESSION]: true });
  });

  it("merges with the user's own sidebar/navigation.hidden, without repeating an id", () => {
    const service = configuration();
    service.update(MENU_CUSTOMIZATIONS_SETTING, { [MENU]: { hidden: [USAGE], order: {} } });
    service.update(VIEW_HIDDEN_SETTING, [USAGE, NEW_SESSION]);
    expect(migrateLayoutIntent(new LayoutStateStore(), service, navigationRefs)).toBe("migrated");
    expect(hiddenNavigation(service)).toEqual([USAGE, NEW_SESSION]);
    expect(service.getValue(MENU_CUSTOMIZATIONS_SETTING)).toEqual({
      [MENU]: { hidden: [USAGE, NEW_SESSION], order: {} },
    });
  });

  it("shows an entry the product's default hides when the user shows it with `!id`", () => {
    const service = configuration({ [MENU]: { hidden: [NEW_SESSION] } });
    expect(isHidden(service, NEW_SESSION)).toBe(true);
    service.update(VIEW_HIDDEN_SETTING, [`!${NEW_SESSION}`]);
    expect(migrateLayoutIntent(new LayoutStateStore(), service, navigationRefs)).toBe("migrated");
    expect(isHidden(service, NEW_SESSION)).toBe(false);
    expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual([]);
  });

  it("never shows what the product's default hides: its hide carries into the user's list", () => {
    const service = configuration({ [MENU]: { hidden: [NEW_SESSION] } });
    service.update(VIEW_HIDDEN_SETTING, [USAGE]);
    expect(migrateLayoutIntent(new LayoutStateStore(), service, navigationRefs)).toBe("migrated");
    expect(isHidden(service, NEW_SESSION)).toBe(true);
    expect(isHidden(service, USAGE)).toBe(true);
    expect(hiddenNavigation(service)).toEqual([NEW_SESSION, USAGE]);
  });

  it("keeps a navigation id no entry is registered for in workbench.view.hidden, still hiding it", () => {
    const service = configuration();
    service.update(VIEW_HIDDEN_SETTING, ["acme.later.open"]);
    const store = new LayoutStateStore();
    // Nothing is known to move, so the id stays where it is and keeps hiding.
    expect(migrateLayoutIntent(store, service, navigationRefs)).toBe("none");
    expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual(["acme.later.open"]);
    expect(pendingNavigationHidden(store, undefined, service)).toEqual({ "acme.later.open": true });
  });

  it("does nothing when there is nothing to move", () => {
    const service = configuration();
    expect(migrateLayoutIntent(new LayoutStateStore(), service, navigationRefs)).toBe("none");
    expect(service.getValue(MENU_CUSTOMIZATIONS_SETTING)).toEqual({});
  });
});

describe("the migration waits for the product's settled config and the extensions", () => {
  it("leaves both keys unchanged until the product config settles, and when a lock arrives after mount", async () => {
    const service = configuration();
    service.update(VIEW_HIDDEN_SETTING, [USAGE]);
    const policy = new ProductLayoutPolicy();
    const store = new LayoutStateStore();
    const started = Promise.resolve();
    const stop = installLayoutIntentMigration(store, service, {
      entries: () => navigationRefs,
      policy,
      extensionsStarted: started,
    });
    await started;
    // The server's answer is not in: the hide keeps applying where it is.
    expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual([USAGE]);
    expect(service.getValue(MENU_CUSTOMIZATIONS_SETTING)).toEqual({});
    expect(pendingNavigationHidden(store, undefined, service)).toEqual({ [USAGE]: true });
    // The lock arrives after mount, and the config settles with it.
    policy.set({ lockViewLocations: true });
    policy.setSettled(true);
    expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual([USAGE]);
    expect(service.getValue(MENU_CUSTOMIZATIONS_SETTING)).toEqual({});
    stop();
  });

  it("moves the hide once the product config has settled, unlocked", async () => {
    const service = configuration();
    service.update(VIEW_HIDDEN_SETTING, [USAGE]);
    const policy = new ProductLayoutPolicy();
    const started = Promise.resolve();
    const stop = installLayoutIntentMigration(new LayoutStateStore(), service, {
      entries: () => navigationRefs,
      policy,
      extensionsStarted: started,
    });
    await started;
    expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual([USAGE]);
    policy.setSettled(true);
    expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual([]);
    expect(hiddenNavigation(service)).toEqual([USAGE]);
    stop();
  });

  it("waits for the built-in extensions to start before it moves anything", async () => {
    const service = configuration();
    service.update(VIEW_HIDDEN_SETTING, [USAGE]);
    const policy = new ProductLayoutPolicy();
    policy.setSettled(true);
    let started: () => void = () => {};
    const extensionsStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    const stop = installLayoutIntentMigration(new LayoutStateStore(), service, {
      entries: () => navigationRefs,
      policy,
      extensionsStarted,
    });
    expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual([USAGE]);
    started();
    await extensionsStarted;
    expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual([]);
    stop();
  });

  it("carries an extension's default hide of an entry not registered yet into the user's list", () => {
    const service = configuration();
    const ACME_NAV = "acme.tools.nav";
    service.addExtension(
      "acme.tools",
      parseConfigurationContributions(
        "acme.tools",
        {
          configurationDefaults: {
            [MENU_CUSTOMIZATIONS_SETTING]: { [MENU]: { hidden: [ACME_NAV] } },
          },
        },
        { builtIn: false },
      ).contributions,
    );
    service.update(VIEW_HIDDEN_SETTING, [USAGE]);
    expect(migrateLayoutIntent(new LayoutStateStore(), service, navigationRefs)).toBe("migrated");
    // The user's value replaces the defaults for the menu, so the carried hide keeps it hidden.
    expect(
      isHiddenByCustomization(readMenuCustomizations(service).get(MENU), ACME_NAV, "acme.tools"),
    ).toBe(true);
    expect(hiddenNavigation(service)).toEqual([ACME_NAV, USAGE]);
  });

  it("edits only sidebar/navigation.hidden, so the text's comments stay", () => {
    const settings = new SettingsStore();
    const service = configuration(undefined, false, settings);
    settings.saveText(
      [
        "{",
        "  // mine",
        `  "${MENU_CUSTOMIZATIONS_SETTING}": {`,
        `    /* navigation */ "${MENU}": { "hidden": [] },`,
        '    "view/title": { "hidden": [] }',
        "  },",
        `  "${VIEW_HIDDEN_SETTING}": [${JSON.stringify(USAGE)}]`,
        "}",
      ].join("\n"),
    );
    expect(migrateLayoutIntent(new LayoutStateStore(), service, navigationRefs)).toBe("migrated");
    const text = settings.read().text;
    expect(text).toContain("// mine");
    expect(text).toContain("/* navigation */");
    expect(service.getValue(MENU_CUSTOMIZATIONS_SETTING)).toEqual({
      [MENU]: { hidden: [USAGE] },
      "view/title": { hidden: [] },
    });
  });
});

describe("navigation order", () => {
  const entries = builtInNavigationEntries();
  const ids = (list: readonly NavigationEntry[]) => list.map((entry) => entry.id);

  it("reads the built-ins' manifest order", () => {
    expect(entries.map((entry) => entry.order)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("keeps today's order exactly with no customization set", () => {
    expect(orderNavigationEntries(entries, undefined)).toBe(entries);
    const empty = readMenuCustomizations(configuration()).get(MENU);
    expect(orderNavigationEntries(entries, empty)).toBe(entries);
  });

  it("moves a built-in row by its settings order, the rest keep their place", () => {
    const service = configuration();
    service.update(MENU_CUSTOMIZATIONS_SETTING, {
      [MENU]: { order: { [USAGE]: "navigation@0", [NEW_SESSION]: "navigation@8" } },
    });
    const customization = readMenuCustomizations(service).get(MENU);
    expect(ids(orderNavigationEntries(entries, customization))).toEqual([
      USAGE,
      NavigationEntries.automations,
      NavigationEntries.workflows,
      INBOX,
      NavigationEntries.canvas,
      NavigationEntries.extensionPages,
      NEW_SESSION,
    ]);
  });

  it("orders built-in and contributed rows together, contributed without an order after", () => {
    const contributed: NavigationEntry = {
      id: "acme.tools.open",
      title: "Acme tools",
      icon: undefined,
      when: undefined,
      extensionId: "acme.tools",
      builtIn: false,
    };
    const service = configuration();
    service.update(MENU_CUSTOMIZATIONS_SETTING, {
      [MENU]: { order: { [INBOX]: "navigation@2", "acme.tools.open": "navigation@1" } },
    });
    const customization = readMenuCustomizations(service).get(MENU);
    const drawn = orderNavigationEntries([...entries, contributed], customization);
    expect(ids(drawn).slice(0, 4)).toEqual([
      NEW_SESSION,
      "acme.tools.open",
      NavigationEntries.automations,
      INBOX,
    ]);
    expect(ids(drawn).at(-1)).toBe(USAGE);
  });

  it("ignores another extension's order rule for an entry", () => {
    const service = configuration();
    service.addExtension(
      "acme.other",
      parseConfigurationContributions("acme.other", {
        configurationDefaults: {
          [MENU_CUSTOMIZATIONS_SETTING]: { [MENU]: { order: { [USAGE]: "navigation@0" } } },
        },
      }).contributions,
    );
    const customization = readMenuCustomizations(service).get(MENU);
    expect(customizedGroup(customization, USAGE, CONVERSATIONS)).toBeUndefined();
    expect(ids(orderNavigationEntries(entries, customization))).toEqual(ids(entries));
  });
});

describe("contributed navigation keys", () => {
  it("re-resolves a contributed row whose command changes under the same id", () => {
    const base = {
      id: "acme.tools.open",
      title: "Open",
      icon: undefined,
      when: undefined,
      extensionId: "acme.tools",
      builtIn: false,
      active: true,
    };
    // The window's active policy: the refresh re-resolves only the policies it has cached.
    const active = activeProductMenus.get();
    contributedNavigation.set([base]);
    expect(contributedNavigation.snapshotFor(active)[0]?.command).toBeUndefined();
    contributedNavigation.set([{ ...base, command: "acme.tools.run" }]);
    expect(contributedNavigation.snapshotFor(active)[0]?.command).toBe("acme.tools.run");
    contributedNavigation.set([]);
  });
});
