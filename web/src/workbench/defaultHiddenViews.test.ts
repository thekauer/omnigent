// The default-hidden views and navigation entries (layout plan L11, decision 11): the setting's
// defaults, the user's choice over them (`workbench.view.hidden` in the settings JSON, kept by
// Reset Layout), a product's removal over both, the last-shown rule, and the old slots' reading.

import { beforeEach, describe, expect, it } from "vitest";
import workbenchManifest from "@/builtinExtensions/omnigent.workbench/package.json";
import { parseConfigurationContributions } from "@/configuration/configurationContributions";
import { ConfigurationRegistry } from "@/configuration/configurationRegistry";
import { ConfigurationService, configurationService } from "@/configuration/configurationService";
import { SettingsStore } from "@/configuration/settingsStore";
import type { RailViewContribution } from "@/shell/railViews";
import { containerViews } from "@/shell/ViewContainerViews";
import {
  DEFAULT_HIDDEN_VIEWS_SETTING,
  defaultHiddenViewsOf,
  NO_DEFAULT_HIDDEN,
  readDefaultHiddenViews,
} from "./defaultHiddenViews";
import { LayoutStateStore, RESETTABLE_LAYOUT_SLOTS } from "./layoutState";
import { VIEW_HIDDEN_SETTING } from "./layoutSettings";
import { ProductLayoutPolicy } from "./productLayout";
import { isViewHidden, readViewsLayout } from "./viewsLayout";

const FILES_VIEW = "omnigent.files.view";
const NEW_SESSION = "omnigent.newSession";
const USAGE = "omnigent.openUsage";
const NO_PRODUCT_POLICY = new ProductLayoutPolicy();

function configuration(...extra: [id: string, defaults: Record<string, unknown>][]) {
  const service = new ConfigurationService(new ConfigurationRegistry(), new SettingsStore());
  service.addExtension(
    "omnigent.workbench",
    parseConfigurationContributions("omnigent.workbench", workbenchManifest.contributes, {
      builtIn: true,
    }).contributions,
    undefined,
    { builtIn: true },
  );
  for (const [id, configurationDefaults] of extra) {
    service.addExtension(
      id,
      parseConfigurationContributions(id, { configurationDefaults }).contributions,
    );
  }
  return service;
}

/** A fresh store on the same document: what a reload reads. */
const reload = () => new LayoutStateStore();

/** The user's `workbench.view.hidden`, as typed into the settings JSON. */
const hide = (entries: string[] | undefined) =>
  configurationService.update(VIEW_HIDDEN_SETTING, entries);

beforeEach(() => {
  localStorage.clear();
});

describe("the defaults setting", () => {
  it("is an empty list the workbench registers, and configurationDefaults can set", () => {
    expect(readDefaultHiddenViews(configuration())).toEqual([]);
    const service = configuration(["acme.dev", { [DEFAULT_HIDDEN_VIEWS_SETTING]: [FILES_VIEW] }]);
    expect(readDefaultHiddenViews(service)).toEqual([{ pattern: FILES_VIEW, owner: "acme.dev" }]);
  });

  it("merges every extension's default, a product's and the user's replacing them", () => {
    const service = configuration(
      ["acme.first", { [DEFAULT_HIDDEN_VIEWS_SETTING]: [FILES_VIEW] }],
      ["acme.last", { [DEFAULT_HIDDEN_VIEWS_SETTING]: [NEW_SESSION] }],
    );
    expect(readDefaultHiddenViews(service)).toEqual([
      { pattern: FILES_VIEW, owner: "acme.first" },
      { pattern: NEW_SESSION, owner: "acme.last" },
    ]);
    // The settings JSON's default and its provenance show the merge.
    expect(service.inspect(DEFAULT_HIDDEN_VIEWS_SETTING)).toMatchObject({
      defaultValue: [FILES_VIEW, NEW_SESSION],
      defaultSources: ["acme.first", "acme.last"],
    });
    const schema = service.getSchema().properties?.[DEFAULT_HIDDEN_VIEWS_SETTING];
    expect(schema?.description).toContain("Default set by acme.first, acme.last.");
    service.setPolicy("product", { defaults: { [DEFAULT_HIDDEN_VIEWS_SETTING]: [USAGE] } });
    expect(readDefaultHiddenViews(service)).toEqual([USAGE]);
    expect(service.getSchema().properties?.[DEFAULT_HIDDEN_VIEWS_SETTING]?.description).toContain(
      'The product\'s default: `["omnigent.openUsage"]`.',
    );
    // The user's settings JSON sits above the product's default.
    service.update(DEFAULT_HIDDEN_VIEWS_SETTING, [FILES_VIEW]);
    expect(readDefaultHiddenViews(service)).toEqual([FILES_VIEW]);
  });

  it("limits a third party's patterns to its own views and entries", () => {
    const service = configuration(["acme.wide", { [DEFAULT_HIDDEN_VIEWS_SETTING]: ["*"] }]);
    const defaults = readDefaultHiddenViews(service);
    const policy = NO_PRODUCT_POLICY;
    // Another's view or entry, the host's included, stays shown.
    expect(
      isViewHidden({ id: FILES_VIEW, extensionId: "omnigent.files" }, {}, policy, defaults),
    ).toBe(false);
    expect(isViewHidden({ id: "other.view", extensionId: "other.x" }, {}, policy, defaults)).toBe(
      false,
    );
    // Its own are hidden.
    expect(
      isViewHidden({ id: "acme.wide.view", extensionId: "acme.wide" }, {}, policy, defaults),
    ).toBe(true);
  });

  it("lets a built-in's patterns name any view", () => {
    const service = new ConfigurationService(new ConfigurationRegistry(), new SettingsStore());
    service.addExtension(
      "omnigent.workbench",
      parseConfigurationContributions("omnigent.workbench", workbenchManifest.contributes, {
        builtIn: true,
      }).contributions,
      undefined,
      { builtIn: true },
    );
    service.addExtension(
      "omnigent.other",
      parseConfigurationContributions(
        "omnigent.other",
        { configurationDefaults: { [DEFAULT_HIDDEN_VIEWS_SETTING]: [FILES_VIEW] } },
        { builtIn: true },
      ).contributions,
      undefined,
      { builtIn: true },
    );
    expect(readDefaultHiddenViews(service)).toEqual([FILES_VIEW]);
  });

  it("applies only the product's value under lockViewLocations", () => {
    const service = configuration(["acme.dev", { [DEFAULT_HIDDEN_VIEWS_SETTING]: ["acme.dev.*"] }]);
    service.update(DEFAULT_HIDDEN_VIEWS_SETTING, [USAGE]);
    const policy = new ProductLayoutPolicy();
    policy.set({ lockViewLocations: true });
    // Neither the user's value nor a third party's default: the user couldn't undo them.
    expect(readDefaultHiddenViews(service, policy)).toEqual([]);
    service.setPolicy("product", { defaults: { [DEFAULT_HIDDEN_VIEWS_SETTING]: [FILES_VIEW] } });
    expect(readDefaultHiddenViews(service, policy)).toEqual([FILES_VIEW]);
    // Unlocked, the user's value applies again.
    expect(readDefaultHiddenViews(service, NO_PRODUCT_POLICY)).toEqual([USAGE]);
  });

  it("keeps the strings it lists, once each", () => {
    expect(defaultHiddenViewsOf([FILES_VIEW, FILES_VIEW, 3, "", "omnigent.*"])).toEqual([
      FILES_VIEW,
      "omnigent.*",
    ]);
    expect(defaultHiddenViewsOf("omnigent.files.view")).toBe(NO_DEFAULT_HIDDEN);
  });
});

describe("views the defaults hide", () => {
  const files = { id: FILES_VIEW };

  it("are hidden until the user shows them with `!id`, kept across a reload", () => {
    const store = new LayoutStateStore();
    const policy = NO_PRODUCT_POLICY;
    expect(isViewHidden(files, readViewsLayout(store, policy), policy, [FILES_VIEW])).toBe(true);
    expect(isViewHidden(files, readViewsLayout(store, policy), policy, NO_DEFAULT_HIDDEN)).toBe(
      false,
    );

    hide([`!${FILES_VIEW}`]);
    expect(isViewHidden(files, readViewsLayout(reload(), policy), policy, [FILES_VIEW])).toBe(
      false,
    );
    // The last entry for an id wins.
    hide([`!${FILES_VIEW}`, FILES_VIEW]);
    expect(isViewHidden(files, readViewsLayout(store, policy), policy, NO_DEFAULT_HIDDEN)).toBe(
      true,
    );
  });

  it("a product's hiddenViews still removes a view the user shows", () => {
    const policy = new ProductLayoutPolicy();
    policy.set({ hiddenViews: [FILES_VIEW] });
    const layout = { [FILES_VIEW]: { hidden: false } };
    expect(isViewHidden(files, layout, policy, [])).toBe(true);
  });

  it("a container's last shown view is not hidden by the defaults", () => {
    const registered: RailViewContribution[] = [
      {
        id: "acme.tools.a",
        extensionId: "acme.tools",
        name: "A",
        icon: undefined,
        containerId: "acme.tools",
      },
      {
        id: "acme.tools.b",
        extensionId: "acme.tools",
        name: "B",
        icon: undefined,
        containerId: "acme.tools",
      },
    ];
    const defaults = ["acme.tools.*"];
    // The defaults would hide both: they don't apply to the container, which keeps its views.
    const drawn = containerViews(
      registered,
      "acme.tools",
      "acme.tools",
      {},
      {},
      NO_PRODUCT_POLICY,
      defaults,
    );
    expect(drawn.map((view) => view.id)).toEqual(["acme.tools.a", "acme.tools.b"]);
    // One the user shows stays drawn; the other the defaults hide.
    const layout = { "acme.tools.a": { hidden: false } };
    const partly = containerViews(
      registered,
      "acme.tools",
      "acme.tools",
      layout,
      {},
      NO_PRODUCT_POLICY,
      ["acme.tools.b"],
    );
    expect(partly.map((view) => view.id)).toEqual(["acme.tools.a"]);
    // The header menu's listing names every view, default-hidden ones too, to show them again.
    const listed = containerViews(
      registered,
      "acme.tools",
      "acme.tools",
      {},
      {},
      NO_PRODUCT_POLICY,
      NO_DEFAULT_HIDDEN,
    );
    expect(listed.map((view) => view.id)).toEqual(["acme.tools.a", "acme.tools.b"]);
    // The user's own list hiding every view: the container keeps its first.
    const userHidden = { "acme.tools.a": { hidden: true }, "acme.tools.b": { hidden: true } };
    const kept = containerViews(
      registered,
      "acme.tools",
      "acme.tools",
      userHidden,
      {},
      NO_PRODUCT_POLICY,
      NO_DEFAULT_HIDDEN,
    );
    expect(kept.map((view) => view.id)).toEqual(["acme.tools.a"]);
  });
});

describe("the product's patterns", () => {
  it("hide a view and a navigation entry by `*` pattern, the user's show included", () => {
    const policy = new ProductLayoutPolicy();
    policy.set({ hiddenViews: ["omnigent.files.*", "omnigent.open*"] });
    const shown = { [FILES_VIEW]: { hidden: false } };
    expect(isViewHidden({ id: FILES_VIEW }, shown, policy, NO_DEFAULT_HIDDEN)).toBe(true);
    expect(isViewHidden({ id: "omnigent.changes.view" }, {}, policy, NO_DEFAULT_HIDDEN)).toBe(
      false,
    );
  });
});

describe("the product's lockViewLocations", () => {
  const LOCKED = new ProductLayoutPolicy();
  LOCKED.set({ lockViewLocations: true });

  it("applies the defaults to views, the user's choices unread", () => {
    const store = new LayoutStateStore();
    hide([`!${FILES_VIEW}`]);
    expect(
      isViewHidden({ id: FILES_VIEW }, readViewsLayout(store, LOCKED), LOCKED, [FILES_VIEW]),
    ).toBe(true);
  });
});

describe("Reset Layout", () => {
  it("keeps the user's shows and hides: they are the settings JSON's", () => {
    const store = new LayoutStateStore();
    hide([`!${NEW_SESSION}`, `!${FILES_VIEW}`]);
    store.resetSlots(RESETTABLE_LAYOUT_SLOTS);
    const after = new LayoutStateStore();
    expect(
      isViewHidden(
        { id: FILES_VIEW },
        readViewsLayout(after, NO_PRODUCT_POLICY),
        NO_PRODUCT_POLICY,
        [FILES_VIEW],
      ),
    ).toBe(false);
  });
});
