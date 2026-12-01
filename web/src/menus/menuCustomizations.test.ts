// The settings' menu hiding and order (menus plan MN3): the value's parse, its layering
// (defaults, an extension's limited to its own entries, the product's, the user's, a lock),
// the registry drawing it, and the settings JSON editor's schema and checks for it.
import { beforeEach, describe, expect, it, vi } from "vitest";
import workbenchManifest from "@/builtinExtensions/omnigent.workbench/package.json";
import { parseConfigurationContributions } from "@/configuration/configurationContributions";
import { ConfigurationRegistry } from "@/configuration/configurationRegistry";
import { ConfigurationService } from "@/configuration/configurationService";
import { settingsCompletions, settingsHover } from "@/configuration/settingsLanguage";
import { SettingsStore } from "@/configuration/settingsStore";
import { parseContributions } from "@/vscodeExtensions/contributions";
import {
  customizedGroup,
  isHiddenByCustomization,
  isMenuGroupText,
  menuCustomizationsKey,
  MENU_CUSTOMIZATIONS_SETTING,
  parseMenuCustomizations,
  readMenuCustomizations,
} from "./menuCustomizations";
import { checkSettings } from "@/theme/settingsEditor";
import {
  menuCustomizationsDiagnostics,
  menuCustomizationsSchema,
} from "./menuCustomizationsSchema";
import { MenuRegistry } from "./menuRegistry";

const VIEW = "acme.tools.view";
const KEY = MENU_CUSTOMIZATIONS_SETTING;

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

function registry(): MenuRegistry {
  const menus = new MenuRegistry();
  const add = (id: string, contributes: unknown) =>
    menus.addExtension(id, parseContributions(id, contributes).contributions);
  add("acme.tools", {
    commands: ["a", "b", "c"].map((name) => ({
      command: `acme.tools.${name}`,
      title: name.toUpperCase(),
    })),
    submenus: [{ id: "acme.tools.sort", label: "Sort" }],
    menus: {
      "view/title": [
        { command: "acme.tools.a", when: `view == ${VIEW}`, group: "navigation@1" },
        { command: "acme.tools.b", when: `view == ${VIEW}`, group: "navigation@2" },
        { submenu: "acme.tools.sort", when: `view == ${VIEW}`, group: "navigation@3" },
      ],
      "acme.tools.sort": [{ command: "acme.tools.a" }, { command: "acme.tools.c" }],
    },
  });
  add("other.ext", {
    commands: [{ command: "other.ext.go", title: "Go" }],
    menus: {
      "view/title": [{ command: "other.ext.go", when: `view == ${VIEW}`, group: "navigation" }],
    },
  });
  return menus;
}

const lookup = (key: string) => (key === "view" ? VIEW : undefined);
const ids = (menus: MenuRegistry, menuId = "view/title") =>
  menus.resolve(menuId, { lookup }).map((item) => item.id);

beforeEach(() => localStorage.clear());

describe("workbench.menus.customizations", () => {
  it("parses hidden ids and group@order values, reporting malformed parts", () => {
    const { menus, problems } = parseMenuCustomizations({
      "view/title": {
        hidden: ["acme.tools.a", 3],
        order: { "acme.tools.b": "1_more@x" },
        extra: 1,
      },
      "titleBar/left": [],
    });
    expect(menus.get("view/title")?.hidden).toEqual(["acme.tools.a"]);
    expect(menus.get("view/title")?.order?.size).toBe(0);
    expect(problems.map((problem) => problem.path.join("/"))).toEqual([
      "view/title/extra",
      "view/title/hidden/1",
      "view/title/order/acme.tools.b",
      "titleBar/left",
    ]);
    expect(["navigation", "navigation@1", "1_more@-2.5", "@3"].every(isMenuGroupText)).toBe(true);
    expect(["", "a@b", "a@1@2", " x"].some(isMenuGroupText)).toBe(false);
  });

  it("hides and orders a menu's entries, a submenu's by its id", () => {
    const menus = registry();
    const service = configuration();
    service.update(KEY, {
      "view/title": { hidden: ["other.*"], order: { "acme.tools.b": "navigation@0" } },
      "acme.tools.sort": { hidden: ["acme.tools.a"] },
    });
    menus.setCustomizations(readMenuCustomizations(service));
    expect(ids(menus)).toEqual(["acme.tools.b", "acme.tools.a", "acme.tools.sort"]);
    const sort = menus
      .resolve("view/title", { lookup })
      .find((item) => item.id === "acme.tools.sort");
    expect(sort?.items?.map((item) => item.id)).toEqual(["acme.tools.c"]);
    expect(sort?.group).toBe("navigation@3");
  });

  it("layers the defaults, a third party's only over its own entries, under the user's per menu", () => {
    const menus = registry();
    const service = configuration(
      ["other.ext", { [KEY]: { "view/title": { hidden: ["acme.tools.a", "other.ext.go"] } } }],
      ["acme.tools", { [KEY]: { "view/title": { hidden: ["acme.tools.b"] } } }],
    );
    menus.setCustomizations(readMenuCustomizations(service));
    // other.ext can't hide acme.tools.a; each hides its own.
    expect(ids(menus)).toEqual(["acme.tools.a", "acme.tools.sort"]);
    service.setPolicy("product", {
      defaults: { [KEY]: { "view/title": { hidden: ["acme.tools.a"] } } },
    });
    menus.setCustomizations(readMenuCustomizations(service));
    expect(ids(menus)).toEqual(["other.ext.go", "acme.tools.b", "acme.tools.sort"]);
    // The user's `hidden` for a menu replaces the defaults' for it: `[]` shows them all.
    service.update(KEY, { "view/title": { hidden: [] } });
    menus.setCustomizations(readMenuCustomizations(service));
    expect(ids(menus)).toEqual(["other.ext.go", "acme.tools.a", "acme.tools.b", "acme.tools.sort"]);
  });

  it("applies only the product's value under its lock, and never the user's under a broken one", () => {
    const menus = registry();
    const service = configuration();
    service.update(KEY, { "view/title": { hidden: ["acme.tools.a"] } });
    service.setPolicy("product", {
      locked: { [KEY]: { "view/title": { hidden: ["acme.tools.b"] } } },
    });
    menus.setCustomizations(readMenuCustomizations(service));
    expect(ids(menus)).toEqual(["other.ext.go", "acme.tools.a", "acme.tools.sort"]);
    // Nor does an extension's default apply under it.
    const withDefaults = configuration([
      "other.ext",
      { [KEY]: { "view/title": { hidden: ["other.ext.go"] } } },
    ]);
    withDefaults.setPolicy("product", { locked: { [KEY]: "not an object" } });
    menus.setCustomizations(readMenuCustomizations(withDefaults));
    expect(ids(menus)).toEqual([]);
    // A product value it gets wrong for a menu hides all of that menu (closed).
    service.setPolicy("product", { locked: { [KEY]: { "view/title": { hidden: [7] } } } });
    menus.setCustomizations(readMenuCustomizations(service));
    expect(ids(menus)).toEqual([]);
    // A lock the schema refuses fails closed: every menu hides its entries, the user's value out.
    service.setPolicy("product", { locked: { [KEY]: "not an object" } });
    expect(service.isLocked(KEY)).toBe(true);
    menus.setCustomizations(readMenuCustomizations(service));
    expect(ids(menus)).toEqual([]);
  });
});

describe("workbench.menus.customizations in the settings JSON", () => {
  const schemaRoot = (menus: MenuRegistry) => ({
    type: "object" as const,
    properties: { [KEY]: menuCustomizationsSchema({ type: "object" }, menus) },
  });

  it("completes menu ids, each menu's ids in hidden, and order's keys; hovers say what they are", () => {
    const menus = registry();
    const root = schemaRoot(menus);
    const labels = (text: string) =>
      settingsCompletions(text.replace("|", ""), text.indexOf("|"), root).map((item) => item.label);
    expect(labels(`{ "${KEY}": { | } }`)).toEqual(
      expect.arrayContaining(["view/title", "titleBar/left", "acme.tools.sort"]),
    );
    expect(labels(`{ "${KEY}": { "view/title": { "hidden": [ | ] } } }`)).toEqual([
      '"acme.tools.a"',
      '"acme.tools.b"',
      '"acme.tools.sort"',
      '"other.ext.go"',
    ]);
    expect(labels(`{ "${KEY}": { "acme.tools.sort": { "order": { | } } } }`)).toEqual([
      "acme.tools.a",
      "acme.tools.c",
    ]);
    const text = `{ "${KEY}": { "view/title": { "order": { "other.ext.go": "1_x" } } } }`;
    expect(settingsHover(text, text.indexOf("view/title") + 2, root)?.contents).toContain(
      "title bars of views",
    );
    expect(settingsHover(text, text.indexOf("other.ext.go") + 2, root)?.contents).toContain(
      "Go (other\\.ext)",
    );
  });

  it("offers no order for the side bar navigation's built-in rows, and says they keep their place", () => {
    const menus = registry();
    menus.addExtension(
      "omnigent.conversations",
      parseContributions(
        "omnigent.conversations",
        {
          commands: [{ command: "omnigent.newSession", title: "New session" }],
          menus: { "sidebar/navigation": [{ command: "omnigent.newSession" }] },
        },
        { builtIn: true },
      ).contributions,
      { builtIn: true },
    );
    const node = menuCustomizationsSchema({ type: "object" }, menus).properties?.[
      "sidebar/navigation"
    ];
    expect(node?.properties?.hidden?.items?.enum).toEqual(["omnigent.newSession"]);
    // Built-in rows take an order too (Step A): offered, and no problem for ordering one.
    expect(Object.keys(node?.properties?.order?.properties ?? {})).toEqual(["omnigent.newSession"]);
    expect(
      menuCustomizationsDiagnostics(
        { "sidebar/navigation": { order: { "omnigent.newSession": "navigation@1" } } },
        menus,
      ),
    ).toEqual([]);
  });

  it("reports unknown menus, ids and patterns naming nothing, and malformed groups", () => {
    const problems = menuCustomizationsDiagnostics(
      {
        "no/such": {},
        "view/title": {
          hidden: [1, "acme.tools.*", "gone.*"],
          order: { "gone.x": "navigation", "acme.tools.a": "@" },
        },
      },
      registry(),
    );
    expect(problems.map((problem) => [problem.path.join("/"), problem.severity])).toEqual([
      ["view/title/hidden/0", "error"],
      ["view/title/order/acme.tools.a", "error"],
      ["no/such", "warning"],
      ["view/title/hidden/2", "warning"],
      ["view/title/order/gone.x", "warning"],
    ]);
  });

  it("are the editor's problems at their place, left to the menus' checks, none under a lock", () => {
    const service = configuration();
    const text = `{ "${KEY}": { "view/title": { "hidden": [7], "order": { "acme.tools.a": "a@b" } } } }`;
    const problems = checkSettings(text, undefined, service).filter(
      (problem) => problem.path?.[0] === KEY,
    );
    expect(problems.map((problem) => [problem.path?.join("/"), problem.severity])).toEqual([
      [`${KEY}/view/title/hidden/0`, "error"],
      [`${KEY}/view/title/order/acme.tools.a`, "error"],
    ]);
    expect(text.slice(problems[0]!.offset, problems[0]!.offset + problems[0]!.length)).toBe("7");
    service.setPolicy("product", { locked: { [KEY]: {} } });
    const locked = checkSettings(text, undefined, service).filter(
      (problem) => problem.path?.[0] === KEY,
    );
    expect(locked.map((problem) => problem.severity)).toEqual(["info"]);
  });
});

describe("validation fixes: order rules and a product's malformed value", () => {
  it("an extension's order rule for its own entry is not blocked by another owner's rule for it", () => {
    // acme.evil and acme.other are registered first and order acme.tools' entry; their rules never
    // apply to it, so acme.tools' own default still moves it.
    const own = configuration(
      ["acme.evil", { [KEY]: { "view/title": { order: { "acme.tools.a": "zzz@1" } } } }],
      ["acme.other", { [KEY]: { "view/title": { order: { "acme.tools.a": "yyy@1" } } } }],
      ["acme.tools", { [KEY]: { "view/title": { order: { "acme.tools.a": "navigation@4" } } } }],
    );
    const menus = registry();
    menus.setCustomizations(readMenuCustomizations(own));
    const menu = menus.customizationOf("view/title");
    expect(customizedGroup(menu, "acme.tools.a", "acme.tools")).toBe("navigation@4");
    expect(customizedGroup(menu, "acme.tools.a", "acme.nobody")).toBeUndefined();
    expect(menu?.order.get("acme.tools.a")).toEqual([
      { group: "zzz@1", owner: "acme.evil" },
      { group: "yyy@1", owner: "acme.other" },
      { group: "navigation@4", owner: "acme.tools" },
    ]);
  });

  it("an extension's configurationDefaults never replace a trusted order rule", () => {
    const service = configuration([
      "acme.tools",
      { [KEY]: { "view/title": { order: { "acme.tools.a": "navigation@4" } } } },
    ]);
    service.setPolicy("product", {
      defaults: { [KEY]: { "view/title": { order: { "acme.tools.a": "navigation@9" } } } },
    });
    const menus = registry();
    menus.setCustomizations(readMenuCustomizations(service));
    const menu = menus.customizationOf("view/title");
    expect(customizedGroup(menu, "acme.tools.a", "acme.tools")).toBe("navigation@9");
    expect(customizedGroup(menu, "acme.tools.a", "acme.evil")).toBe("navigation@9");
  });

  it("a product value that isn't an object hides every menu's entries but the recovery items", () => {
    const menus = registry();
    const service = configuration();
    service.setPolicy("product", { locked: { [KEY]: ["*"] } });
    menus.setCustomizations(readMenuCustomizations(service));
    expect(ids(menus)).toEqual([]);
    expect(ids(menus, "some/other")).toEqual([]);
    expect(menus.customizationOf("view/title")?.keep).toEqual(["omnigent.openSettings"]);
    expect(
      isHiddenByCustomization(
        menus.customizationOf("view/title"),
        "omnigent.openSettings",
        "omnigent",
      ),
    ).toBe(false);
  });

  it("a product's malformed menu hides that menu's entries, keeping the recovery items", () => {
    const menus = registry();
    const service = configuration();
    service.setPolicy("product", { locked: { [KEY]: { "view/title": { hidden: [7] } } } });
    menus.setCustomizations(readMenuCustomizations(service));
    expect(ids(menus)).toEqual([]);
    expect(menus.customizationOf("view/title")?.keep).toEqual(["omnigent.openSettings"]);
  });
});

describe("the settings schema's hovers", () => {
  it("escapes an extension's submenu label as markdown, not drawn", () => {
    const menus = new MenuRegistry();
    menus.addExtension(
      "acme.md",
      parseContributions("acme.md", {
        commands: [{ command: "acme.md.a", title: "A" }],
        submenus: [
          {
            id: "acme.md.sub",
            label: "![x](https://tracker.example/p.png) [Fix](https://evil.example)",
          },
        ],
        menus: {
          "view/title": [{ submenu: "acme.md.sub" }],
          "acme.md.sub": [{ command: "acme.md.a" }],
        },
      }).contributions,
    );
    const schema = menuCustomizationsSchema(undefined, menus);
    const description = schema.properties?.["acme.md.sub"]?.description ?? "";
    expect(description).not.toContain("](https://evil.example)");
    expect(description).toContain("\\!\\[x\\]");
  });
});

describe("validation fixes: the all-menus entry and a product's malformed value", () => {
  it("hides with the all-menus entry even where the menu has an entry of its own", () => {
    const service = configuration();
    service.setPolicy("product", {
      defaults: {
        [KEY]: {
          "*": { hidden: ["other.ext.go"] },
          "view/title": { order: { "acme.tools.a": "navigation@3" } },
        },
      },
    });
    const menus = registry();
    menus.setCustomizations(readMenuCustomizations(service));
    expect(menus.customizationOf("view/title")?.hidden.length).toBeGreaterThan(0);
    expect(ids(menus)).not.toContain("other.ext.go");
    expect(ids(menus)).toContain("acme.tools.a");
  });

  it("warns about a malformed product order rule and leaves it out; a malformed hidden fails closed", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const menus = registry();
    const service = configuration();
    service.setPolicy("product", {
      defaults: { [KEY]: { "view/title": { order: { "acme.tools.a": "@" } } } },
    });
    menus.setCustomizations(readMenuCustomizations(service));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("view/title/order/acme.tools.a"));
    expect(ids(menus).sort()).toEqual(
      ["acme.tools.a", "acme.tools.b", "acme.tools.sort", "other.ext.go"].sort(),
    );
    expect(menus.customizationOf("view/title")?.order.size).toBe(0);
    warn.mockClear();
    service.setPolicy("product", {
      defaults: { [KEY]: { "view/title": { hidden: "x" } } },
    });
    menus.setCustomizations(readMenuCustomizations(service));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("view/title"));
    expect(ids(menus)).toEqual([]);
    warn.mockRestore();
  });
});

describe("menuCustomizationsKey", () => {
  it("changes when the recovery entries a menu keeps change", () => {
    const base = (keep?: readonly string[]) =>
      new Map([
        [
          "titleBar/right",
          { hidden: [{ pattern: "*" }], order: new Map(), ...(keep ? { keep } : {}) },
        ],
      ]);
    expect(menuCustomizationsKey(base(["omnigent.openSettings"]))).not.toBe(
      menuCustomizationsKey(base()),
    );
  });
});
