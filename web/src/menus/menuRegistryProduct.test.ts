import { describe, expect, it } from "vitest";
import { parseContributions } from "@/vscodeExtensions/contributions";
import type { MenuCustomization, MenuCustomizations } from "./menuCustomizations";
import { MenuRegistry } from "./menuRegistry";
import { routeProductCommand } from "./productMenuRules";
import type { ProductMenusConfig } from "./productMenus";

const TOOLS = "acme.tools";

function add(
  registry: MenuRegistry,
  extensionId: string,
  contributes: unknown,
  builtIn = false,
): void {
  const { contributions } = parseContributions(extensionId, contributes, { builtIn });
  registry.addExtension(extensionId, contributions, { builtIn });
}

const lookup = (key: string) => (key === "acme.tools.ready" ? true : undefined);

function ids(
  registry: MenuRegistry,
  menuId: string,
  product?: ProductMenusConfig,
  read = lookup,
): string[] {
  return registry.resolve(menuId, { lookup: read, product }).map((item) => item.id);
}

/** A window with the host's fork, the open settings item, and the tools' commands and menus. */
function registryWithTools(): MenuRegistry {
  const registry = new MenuRegistry();
  add(
    registry,
    "omnigent.workbench",
    {
      commands: [
        { command: "workbench.action.fork", title: "Fork" },
        { command: "omnigent.openSettings", title: "Settings" },
      ],
      menus: {
        "view/title": [
          { command: "workbench.action.fork", group: "navigation@1" },
          { command: "omnigent.openSettings", group: "navigation@9" },
        ],
        "titleBar/right": [{ command: "omnigent.openSettings" }],
      },
    },
    true,
  );
  add(registry, TOOLS, {
    commands: [
      { command: "acme.tools.run", title: "Run" },
      { command: "acme.tools.fork", title: "Fork here" },
      { command: "acme.tools.open", title: "Open" },
    ],
    submenus: [{ id: "acme.tools.more", label: "More" }],
    menus: {
      "view/title": [
        { command: "acme.tools.run", group: "navigation@2" },
        { command: "acme.tools.open" },
        { submenu: "acme.tools.more", group: "1_more@1" },
        { command: "acme.tools.fork", when: "acme.tools.ready" },
      ],
      "acme.tools.more": [{ command: "acme.tools.run" }, { command: "acme.tools.open" }],
      "titleBar/left": [{ command: "acme.tools.run" }],
    },
  });
  return registry;
}

describe("product menus in the registry", () => {
  it("draws every menu as before without a product policy", () => {
    const registry = registryWithTools();
    const drawn = ids(registry, "view/title");
    expect(drawn).toEqual(expect.arrayContaining(["workbench.action.fork", "acme.tools.run"]));
    expect(drawn).toContain("acme.tools.more");
    expect(ids(registry, "titleBar/left")).toEqual(["acme.tools.run"]);
  });

  it("hides a menu's entry by its hidden rule, in that menu only", () => {
    const registry = registryWithTools();
    const product = { hidden: ["view/title:acme.tools.run"] };
    expect(ids(registry, "view/title", product)).not.toContain("acme.tools.run");
    expect(ids(registry, "titleBar/left", product)).toContain("acme.tools.run");
  });

  it("hides an entry in every menu for a pattern on the menu id", () => {
    const registry = registryWithTools();
    const product = { hidden: ["*:acme.tools.run"] };
    expect(ids(registry, "view/title", product)).not.toContain("acme.tools.run");
    expect(ids(registry, "titleBar/left", product)).not.toContain("acme.tools.run");
  });

  it("removes a hiddenCommands command from every menu, its submenus included", () => {
    const registry = registryWithTools();
    const product = { hiddenCommands: ["acme.tools.run"] };
    expect(ids(registry, "view/title", product)).not.toContain("acme.tools.run");
    expect(ids(registry, "titleBar/left", product)).not.toContain("acme.tools.run");
    const more = registry.resolve("view/title", { lookup, product }).find((item) => item.submenu);
    expect(more?.items?.map((item) => item.id)).toEqual(["acme.tools.open"]);
  });

  it("keeps only the recovery items in a closed menu", () => {
    const registry = registryWithTools();
    const product = { closed: ["titleBar/right"] };
    expect(ids(registry, "titleBar/right", product)).toEqual(["omnigent.openSettings"]);
    expect(ids(registry, "view/title", product)).toContain("acme.tools.run");
  });

  it("replaces a built-in command in place, with the replacement's when and title", () => {
    const registry = registryWithTools();
    const product = { replace: { "workbench.action.fork": "acme.tools.fork" } };
    const items = registry.resolve("view/title", { lookup, product });
    const fork = items.find((item) => item.id === "acme.tools.fork");
    expect(fork?.title).toBe("Fork here");
    expect(fork?.groupName).toBe("navigation");
    expect(fork?.order).toBe(1);
    expect(items.map((item) => item.id)[0]).toBe("acme.tools.fork");
    expect(items.filter((item) => item.id === "workbench.action.fork")).toEqual([]);
    // The replacement's own entry in this menu gives way to the built-in's place.
    expect(items.filter((item) => item.id === "acme.tools.fork")).toHaveLength(1);
    // A replaced built-in is drawn as the replacement's own entry, owned by its extension.
    expect(fork?.builtIn).toBe(false);
    expect(fork?.replacesBuiltIn).toBe(true);
    expect(fork?.extensionId).toBe(TOOLS);
  });

  it("takes the replacement's when: an inactive owner's entry hides the replaced item", () => {
    const registry = registryWithTools();
    const product = { replace: { "workbench.action.fork": "acme.tools.fork" } };
    const all = registry.resolve("view/title", {
      lookup: () => undefined,
      product,
      includeInactive: true,
    });
    expect(all.find((item) => item.id === "acme.tools.fork")?.active).toBe(false);
    expect(ids(registry, "view/title", product, () => undefined)).not.toContain("acme.tools.fork");
  });

  it("hides a replaced item whose replacement isn't registered", () => {
    const registry = registryWithTools();
    const product = { replace: { "workbench.action.fork": "acme.tools.missing" } };
    expect(ids(registry, "view/title", product)).not.toContain("workbench.action.fork");
    expect(ids(registry, "view/title", product)).not.toContain("acme.tools.missing");
  });

  it("denies one extension's contributions to a menu, and leaves the host's entries", () => {
    const registry = registryWithTools();
    const product = { contributions: { "view/title": { deny: ["acme.*"] } } };
    expect(ids(registry, "view/title", product)).toContain("workbench.action.fork");
    expect(ids(registry, "view/title", product)).not.toContain("acme.tools.run");
    expect(ids(registry, "titleBar/left", product)).toContain("acme.tools.run");
  });

  it("takes only the allowed extensions into every menu with the all-menus entry", () => {
    const registry = registryWithTools();
    const product = { contributions: { "*": { allow: ["other.ext"] } } };
    expect(ids(registry, "titleBar/left", product)).toEqual([]);
    expect(ids(registry, "view/title", product)).not.toContain("acme.tools.run");
    expect(ids(registry, "view/title", product)).toContain("workbench.action.fork");
  });

  it("doesn't read the user's hiding for a menu the product locks", () => {
    const registry = registryWithTools();
    const userHides: MenuCustomization = {
      hidden: [{ pattern: "acme.tools.run" }],
      order: new Map(),
    };
    const withUser: MenuCustomizations = new Map([["view/title", userHides]]);
    registry.setCustomizations(withUser, new Map());
    expect(ids(registry, "view/title")).not.toContain("acme.tools.run");
    expect(ids(registry, "view/title", { lock: ["view/title"] })).toContain("acme.tools.run");
    expect(ids(registry, "titleBar/left", { lock: ["view/title"] })).toContain("acme.tools.run");
  });

  it("hides a replaced built-in whose replacement is itself replaced (no second route)", () => {
    const registry = registryWithTools();
    const product: ProductMenusConfig = {
      replace: {
        "workbench.action.fork": "acme.tools.fork",
        "acme.tools.fork": "acme.tools.run",
      },
    };
    expect(ids(registry, "view/title", product)).not.toContain("workbench.action.fork");
    expect(routeProductCommand(product, "workbench.action.fork")).toEqual({
      refused:
        "'workbench.action.fork' is replaced by 'acme.tools.fork', which the product hides or replaces",
    });
    // One hop from a command to a target that isn't replaced routes to that target.
    expect(routeProductCommand(product, "acme.tools.fork")).toEqual({ command: "acme.tools.run" });
  });

  it("hides a replaced built-in whose replacement is a third party the menu's contributions deny", () => {
    const registry = registryWithTools();
    // A command the tools contribute to no menu: only the target's owner decides its place.
    add(registry, TOOLS, { commands: [{ command: "acme.tools.extra", title: "Extra" }] });
    const product: ProductMenusConfig = {
      replace: { "workbench.action.fork": "acme.tools.extra" },
      contributions: { "view/title": { deny: [TOOLS] } },
    };
    expect(ids(registry, "view/title", product)).not.toContain("acme.tools.extra");
    expect(ids(registry, "view/title", product)).not.toContain("workbench.action.fork");
    // Without the denial the built-in is replaced in place.
    expect(
      ids(registry, "view/title", { replace: { "workbench.action.fork": "acme.tools.extra" } }),
    ).toContain("acme.tools.extra");
  });

  it("takes the replacement's own tone and tooltip, never the replaced built-in's", () => {
    const registry = new MenuRegistry();
    add(
      registry,
      "omnigent.workbench",
      {
        commands: [{ command: "omnigent.share", title: "Share" }],
        menus: {
          "view/title": [
            { command: "omnigent.share", tooltip: "Share this session", tone: "destructive" },
          ],
        },
      },
      true,
    );
    add(registry, TOOLS, {
      commands: [{ command: "acme.tools.send", title: "Send" }],
      menus: { "view/title": [{ command: "acme.tools.send" }] },
    });
    const product: ProductMenusConfig = { replace: { "omnigent.share": "acme.tools.send" } };
    const [send] = registry.resolve("view/title", { lookup, product });
    expect(send?.id).toBe("acme.tools.send");
    expect(send?.tone).toBeUndefined();
    expect(send?.tooltip).toBeUndefined();
  });
});

describe("a replacement that keeps the built-in's label", () => {
  /** The host's fork and share in `view/title`, and the tools' replacement commands (not drawn). */
  function labelledRegistry(replacementTitle: string, third: string): MenuRegistry {
    const registry = new MenuRegistry();
    add(
      registry,
      "omnigent.workbench",
      {
        commands: [
          { command: "workbench.action.fork", title: "Fork" },
          { command: "workbench.action.share", title: "Share" },
        ],
        menus: {
          "view/title": [
            { command: "workbench.action.fork", group: "navigation@1" },
            { command: "workbench.action.share", group: "navigation@2" },
          ],
        },
      },
      true,
    );
    add(registry, TOOLS, {
      commands: [
        { command: "acme.tools.fork", title: replacementTitle },
        { command: "acme.tools.plain", title: third },
      ],
      menus: { "view/title": [{ command: "acme.tools.plain" }] },
    });
    return registry;
  }

  it("is drawn in the built-in's place when its title is the built-in's own label", () => {
    const registry = labelledRegistry("Fork", "Other");
    const product = { replace: { "workbench.action.fork": "acme.tools.fork" } };
    const items = registry.resolve("view/title", { lookup, product });
    expect(items.map((item) => item.id)).toContain("acme.tools.fork");
    expect(items.find((item) => item.id === "acme.tools.fork")?.title).toBe("Fork");
  });

  it("is still refused when its title reads like another built-in's label", () => {
    const registry = labelledRegistry("Share", "Other");
    const product = { replace: { "workbench.action.fork": "acme.tools.fork" } };
    const items = registry.resolve("view/title", { lookup, product });
    expect(items.map((item) => item.id)).not.toContain("acme.tools.fork");
  });

  it("does not exempt a third party's entry that is no replacement", () => {
    const registry = labelledRegistry("Fork", "Fork");
    const items = registry.resolve("view/title", { lookup });
    expect(items.map((item) => item.id)).not.toContain("acme.tools.plain");
  });
});
