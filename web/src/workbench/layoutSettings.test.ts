// The user's layout choices as settings JSON keys: their parsing, the layout state's old slots
// migrated into them (kept until the write succeeds, never failing open) and the product's locks.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import workbenchManifest from "@/builtinExtensions/omnigent.workbench/package.json";
import { parseConfigurationContributions } from "@/configuration/configurationContributions";
import { ConfigurationRegistry } from "@/configuration/configurationRegistry";
import { ConfigurationService } from "@/configuration/configurationService";
import { SETTINGS_STORAGE_KEY } from "@/configuration/settingsDocument";
import { SettingsStore } from "@/configuration/settingsStore";
import {
  applyProductConfigs,
  createEmbedProductConfigSource,
  setProductConfigSinks,
} from "@/product/productConfig";
import { MENU_CUSTOMIZATIONS_SETTING } from "@/menus/menuCustomizations";
import { ProductMenusPolicy } from "@/menus/productMenus";
import { resetViewLocations } from "./layoutCommands";
import { LAYOUT_SLOTS, LayoutStateStore } from "./layoutState";
import {
  ACTIVITY_BAR_HIDDEN_SETTING,
  ACTIVITY_BAR_ORDER_SETTING,
  installLayoutIntentMigration,
  migrateLayoutIntent,
  readActivityBarChoices,
  readUserViewChoices,
  readUserViewLocations,
  VIEW_HIDDEN_SETTING,
  VIEW_LOCATIONS_SETTING,
  viewChoicesOf,
  viewLocationsOf,
} from "./layoutSettings";
import { ProductLayoutPolicy } from "./productLayout";
import { readViewsLayout } from "./viewsLayout";

const UNLOCKED = new ProductLayoutPolicy();

function configuration() {
  const service = new ConfigurationService(new ConfigurationRegistry(), new SettingsStore());
  service.addExtension(
    "omnigent.workbench",
    parseConfigurationContributions("omnigent.workbench", workbenchManifest.contributes, {
      builtIn: true,
    }).contributions,
    undefined,
    { builtIn: true },
  );
  return service;
}

/** A store holding the old slots, as a build before the settings JSON keys wrote them. */
function legacyStore(): LayoutStateStore {
  const store = new LayoutStateStore();
  store.set(LAYOUT_SLOTS.views, {
    "acme.tools.list": { hidden: true, collapsed: true },
    "omnigent.files.view": { hidden: false },
  });
  store.set(LAYOUT_SLOTS.hiddenNavigationEntries, {
    "omnigent.newSession": false,
    "omnigent.openUsage": true,
  });
  store.set(LAYOUT_SLOTS.viewLocations, { "acme.tools.list": "omnigent.inbox" });
  store.set(LAYOUT_SLOTS.activityBar, { order: ["omnigent.inbox"], hidden: ["omnigent.canvas"] });
  return store;
}

/** The settings JSON as the user left it (the stored document, its text as typed). */
function storeSettingsText(text: string): void {
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 1, text, values: {} }));
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("the settings' values", () => {
  it("reads workbench.view.hidden: an id hides, `!id` shows, the last entry for an id wins", () => {
    expect(viewChoicesOf(["a", "!b", "c", "!a", 3, "", "!", "__proto__"])).toEqual({
      b: false,
      c: true,
      a: false,
    });
    expect(viewChoicesOf("a")).toEqual({});
  });

  it("reads workbench.views.locations' string entries only", () => {
    expect(viewLocationsOf({ a: "b", c: 3, d: "", "": "x" })).toEqual({ a: "b" });
    expect(viewLocationsOf(["a"])).toEqual({});
  });

  it("registers the keys with their schemas, so a wrong value never applies", () => {
    const service = configuration();
    for (const key of [
      VIEW_HIDDEN_SETTING,
      VIEW_LOCATIONS_SETTING,
      ACTIVITY_BAR_ORDER_SETTING,
      ACTIVITY_BAR_HIDDEN_SETTING,
    ]) {
      expect(service.has(key)).toBe(true);
      // The user's only: no extension's `configurationDefaults` hides or moves views.
      expect(service.registry.getProperty(key)?.schema.defaultOverridable).toBe(false);
    }
    expect(() => service.update(VIEW_LOCATIONS_SETTING, { a: 3 })).toThrow(/invalid value/);
    expect(() => service.update(VIEW_HIDDEN_SETTING, [1])).toThrow(/invalid value/);
    // A hand-edited wrong value is left out (the editor marks it).
    storeSettingsText('{ "workbench.views.locations": { "a": 1 } }');
    service.reload();
    expect(service.getValue(VIEW_LOCATIONS_SETTING)).toEqual({});
  });
});

describe("migrating the layout state's choices into the settings JSON", () => {
  it("writes every choice in one edit and removes the slots, keeping the collapse", () => {
    const service = configuration();
    const store = legacyStore();
    const listener = vi.fn();
    service.onDidChangeConfiguration(listener);
    expect(migrateLayoutIntent(store, service)).toBe("migrated");
    expect(listener).toHaveBeenCalledTimes(1);
    // The navigation ids moved into the menus key (Step A); views stay here.
    expect(service.inspect(VIEW_HIDDEN_SETTING).userValue).toEqual([
      "acme.tools.list",
      "!omnigent.files.view",
    ]);
    expect(service.inspect(MENU_CUSTOMIZATIONS_SETTING).userValue).toEqual({
      "sidebar/navigation": { hidden: ["omnigent.openUsage"] },
    });
    expect(service.inspect(VIEW_LOCATIONS_SETTING).userValue).toEqual({
      "acme.tools.list": "omnigent.inbox",
    });
    expect(service.inspect(ACTIVITY_BAR_ORDER_SETTING).userValue).toEqual(["omnigent.inbox"]);
    expect(service.inspect(ACTIVITY_BAR_HIDDEN_SETTING).userValue).toEqual(["omnigent.canvas"]);
    expect(store.get(LAYOUT_SLOTS.views)).toEqual({ "acme.tools.list": { collapsed: true } });
    expect(store.get(LAYOUT_SLOTS.hiddenNavigationEntries)).toBeUndefined();
    expect(store.get(LAYOUT_SLOTS.viewLocations)).toBeUndefined();
    expect(store.get(LAYOUT_SLOTS.activityBar)).toBeUndefined();
    // What applies is unchanged, and a second run finds nothing.
    expect(readViewsLayout(store, UNLOCKED, service)).toEqual({
      "acme.tools.list": { collapsed: true, hidden: true },
      "omnigent.files.view": { hidden: false },
    });
    expect(migrateLayoutIntent(store, service)).toBe("none");
  });

  it("keeps the user's own entries first and only adds ids they don't name", () => {
    const service = configuration();
    service.update(VIEW_HIDDEN_SETTING, ["!acme.tools.list"]);
    service.update(VIEW_LOCATIONS_SETTING, { "acme.tools.list": "acme.other" });
    service.update(ACTIVITY_BAR_ORDER_SETTING, ["omnigent.conversations"]);
    service.update(ACTIVITY_BAR_HIDDEN_SETTING, ["omnigent.inbox"]);
    const store = legacyStore();
    expect(migrateLayoutIntent(store, service)).toBe("migrated");
    expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual([
      "!acme.tools.list",
      "!omnigent.files.view",
    ]);
    expect(service.getValue(MENU_CUSTOMIZATIONS_SETTING)).toEqual({
      "sidebar/navigation": { hidden: ["omnigent.openUsage"] },
    });
    expect(service.getValue(VIEW_LOCATIONS_SETTING)).toEqual({ "acme.tools.list": "acme.other" });
    expect(service.getValue(ACTIVITY_BAR_ORDER_SETTING)).toEqual(["omnigent.conversations"]);
    expect(service.getValue(ACTIVITY_BAR_HIDDEN_SETTING)).toEqual([
      "omnigent.inbox",
      "omnigent.canvas",
    ]);
  });

  it("keeps the slots, which still apply, while the settings JSON doesn't parse, then retries", () => {
    const service = configuration();
    storeSettingsText('{ "a": ');
    service.reload();
    const store = legacyStore();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const stop = installLayoutIntentMigration(store, service);
    expect(store.get(LAYOUT_SLOTS.viewLocations)).toEqual({ "acme.tools.list": "omnigent.inbox" });
    // Never fails open: the old choices apply meanwhile.
    expect(readUserViewChoices(store, UNLOCKED, service)["acme.tools.list"]).toBe(true);
    expect(readUserViewLocations(store, UNLOCKED, service)).toEqual({
      "acme.tools.list": "omnigent.inbox",
    });
    expect(readActivityBarChoices(store, service).hidden).toEqual(["omnigent.canvas"]);
    // The user fixes the document by hand: the next change migrates.
    storeSettingsText("{}");
    service.update("workbench.sideBar.location", "right");
    expect(store.get(LAYOUT_SLOTS.viewLocations)).toBeUndefined();
    expect(service.getValue(VIEW_LOCATIONS_SETTING)).toEqual({
      "acme.tools.list": "omnigent.inbox",
    });
    stop();
  });

  it("leaves a key whose hand-written value doesn't fit its schema, and its slot, alone", () => {
    const service = configuration();
    storeSettingsText('{ "workbench.view.hidden": "oops" }');
    service.reload();
    const store = legacyStore();
    expect(migrateLayoutIntent(store, service)).toBe("kept");
    // The views slot waits with its key; the navigation slot moved into the menus key.
    expect(store.get(LAYOUT_SLOTS.views)).toBeDefined();
    expect(store.get(LAYOUT_SLOTS.hiddenNavigationEntries)).toBeUndefined();
    // The other keys moved.
    expect(store.get(LAYOUT_SLOTS.viewLocations)).toBeUndefined();
    expect(service.getValue(VIEW_LOCATIONS_SETTING)).toEqual({
      "acme.tools.list": "omnigent.inbox",
    });
  });

  it("keeps the slot of a key the product locks, and migrates it once unlocked", () => {
    const service = configuration();
    service.setPolicy("product", { locked: { [VIEW_LOCATIONS_SETTING]: {} } });
    const store = legacyStore();
    expect(migrateLayoutIntent(store, service)).toBe("kept");
    expect(store.get(LAYOUT_SLOTS.viewLocations)).toBeDefined();
    expect(service.inspect(VIEW_HIDDEN_SETTING).userValue).toBeDefined();
    service.setPolicy("product", null);
    expect(migrateLayoutIntent(store, service)).toBe("migrated");
    expect(service.inspect(VIEW_LOCATIONS_SETTING).userValue).toEqual({
      "acme.tools.list": "omnigent.inbox",
    });
  });

  it("keeps the slots when the browser's storage refuses the settings JSON", () => {
    const service = configuration();
    const store = legacyStore();
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === SETTINGS_STORAGE_KEY) throw new DOMException("full", "QuotaExceededError");
      setItem.call(this, key, value);
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(migrateLayoutIntent(store, service)).toBe("kept");
    expect(store.get(LAYOUT_SLOTS.viewLocations)).toEqual({ "acme.tools.list": "omnigent.inbox" });
    expect(readUserViewChoices(store, UNLOCKED, service)["omnigent.openUsage"]).toBe(true);
  });

  it("View: Reset View Locations drops every mounted store's old moves, so none migrates back", () => {
    const service = configuration();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // Locked, so the other mount's slot can't migrate before the reset.
    service.setPolicy("product", { locked: { [VIEW_LOCATIONS_SETTING]: {} } });
    const other = legacyStore();
    const stop = installLayoutIntentMigration(other, service);
    service.setPolicy("product", null);
    // Unlocking migrated it; a slot written after (another tab's old build) is dropped too.
    other.set(LAYOUT_SLOTS.viewLocations, { "acme.tools.list": "acme.other" });
    resetViewLocations(new LayoutStateStore(), service);
    expect(other.get(LAYOUT_SLOTS.viewLocations)).toBeUndefined();
    expect(service.inspect(VIEW_LOCATIONS_SETTING).userValue).toBeUndefined();
    stop();
  });

  it("never touches a store kept in memory", () => {
    const service = configuration();
    const store = legacyStore();
    store.keepInMemory("memory:test");
    expect(migrateLayoutIntent(store, service)).toBe("none");
  });
});

describe("a product's locks", () => {
  it("a locked key's value is the whole value: the old slots don't add to it", () => {
    const service = configuration();
    service.setPolicy("product", {
      locked: {
        [VIEW_HIDDEN_SETTING]: ["omnigent.files.view"],
        [VIEW_LOCATIONS_SETTING]: {},
      },
    });
    const store = legacyStore();
    expect(readUserViewChoices(store, UNLOCKED, service)).toEqual({
      "omnigent.files.view": true,
    });
    expect(readUserViewLocations(store, UNLOCKED, service)).toEqual({});
  });
});

describe("the product's lockViewLocations", () => {
  it("locks the user's view keys, shown as set by the product, and their values don't apply", () => {
    const service = configuration();
    service.update(VIEW_HIDDEN_SETTING, ["acme.tools.list"]);
    service.update(VIEW_LOCATIONS_SETTING, { "acme.tools.list": "omnigent.inbox" });
    const standaloneLayout = new ProductLayoutPolicy();
    const restore = setProductConfigSinks({ configuration: service, standaloneLayout });
    const mountLayout = new ProductLayoutPolicy();
    const source = createEmbedProductConfigSource(mountLayout, new ProductMenusPolicy());
    try {
      source.set({ layout: { lockViewLocations: true } });
      expect(service.isLocked(VIEW_HIDDEN_SETTING)).toBe(true);
      expect(service.isLocked(VIEW_LOCATIONS_SETTING)).toBe(true);
      expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual([]);
      expect(service.getSchema().properties?.[VIEW_LOCATIONS_SETTING]?.locked).toEqual({
        value: {},
      });
      // Writes are refused; the activity bar's keys stay the user's.
      expect(() => service.update(VIEW_HIDDEN_SETTING, [])).toThrow(/Set by product/);
      expect(service.isLocked(ACTIVITY_BAR_HIDDEN_SETTING)).toBe(false);
      // The mount's own policy ignores the user's values too.
      expect(readUserViewChoices(new LayoutStateStore(), mountLayout, service)).toEqual({});
      source.set(undefined);
      expect(service.isLocked(VIEW_HIDDEN_SETTING)).toBe(false);
      expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual(["acme.tools.list"]);
    } finally {
      source.set(undefined);
      restore();
      applyProductConfigs();
    }
  });

  it("a product's settings.locked value for a key wins over the lock's empty one", () => {
    const service = configuration();
    const restore = setProductConfigSinks({
      configuration: service,
      standaloneLayout: new ProductLayoutPolicy(),
    });
    const source = createEmbedProductConfigSource(
      new ProductLayoutPolicy(),
      new ProductMenusPolicy(),
    );
    try {
      source.set({
        layout: { lockViewLocations: true },
        settings: { locked: { [VIEW_HIDDEN_SETTING]: ["omnigent.files.view"] } },
      });
      expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual(["omnigent.files.view"]);
    } finally {
      source.set(undefined);
      restore();
      applyProductConfigs();
    }
  });
});

describe("the migration under a product lock on workbench.view.hidden", () => {
  it("keeps the navigation hide out of the menus: the lock's value is the user's, and the slot holds", () => {
    const service = configuration();
    service.setPolicy("product", { locked: { [VIEW_HIDDEN_SETTING]: ["omnigent.files.view"] } });
    const store = new LayoutStateStore();
    store.set(LAYOUT_SLOTS.hiddenNavigationEntries, { "omnigent.openUsage": true });
    const refs = [{ id: "omnigent.openUsage", extensionId: "omnigent.workbench" }];
    expect(migrateLayoutIntent(store, service, refs, undefined, true)).toBe("kept");
    // Nothing was written into the menus key, so the product's lock on the view key isn't undone.
    expect(service.inspect(MENU_CUSTOMIZATIONS_SETTING).userValue).toBeUndefined();
    expect(store.get(LAYOUT_SLOTS.hiddenNavigationEntries)).toEqual({ "omnigent.openUsage": true });
    expect(service.getValue(VIEW_HIDDEN_SETTING)).toEqual(["omnigent.files.view"]);
  });
});

describe("the migration keeps the comments of the settings JSON", () => {
  it("adds the moved views to a list with comments in it, and keeps the comments", () => {
    storeSettingsText(
      [
        "{",
        '  "workbench.view.hidden": [',
        "    // the user's own note",
        '    "omnigent.files.view"',
        "  ]",
        "}",
        "",
      ].join("\n"),
    );
    const service = configuration();
    const store = legacyStore();
    expect(migrateLayoutIntent(store, service)).toBe("migrated");
    const text = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? "{}").text as string;
    expect(text).toContain("// the user's own note");
    expect(service.inspect(VIEW_HIDDEN_SETTING).userValue).toEqual([
      "omnigent.files.view",
      "acme.tools.list",
    ]);
  });
});
