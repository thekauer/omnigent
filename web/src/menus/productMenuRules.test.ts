import { describe, expect, it } from "vitest";
import {
  productAllowsContribution,
  productHidesCommand,
  productHidesEntry,
  productLocksMenu,
  productReplacementOf,
  routeProductCommand,
} from "./productMenuRules";
import { parseProductMenus, type ProductMenusConfig } from "./productMenus";

describe("product menu rules", () => {
  it("locks every menu for lock: true, and the menus it names for a list", () => {
    expect(productLocksMenu({ lock: true }, "view/title")).toBe(true);
    expect(productLocksMenu({ lock: ["view/title"] }, "view/title")).toBe(true);
    expect(productLocksMenu({ lock: ["view/*"] }, "view/title")).toBe(true);
    expect(productLocksMenu({ lock: ["titleBar/left"] }, "view/title")).toBe(false);
    expect(productLocksMenu(undefined, "view/title")).toBe(false);
  });

  it("hides an entry by its menu and id, and by patterns", () => {
    const product = { hidden: ["view/title:acme.*", "*:omnigent.share"] };
    expect(productHidesEntry(product, "view/title", "acme.tools.run")).toBe(true);
    expect(productHidesEntry(product, "titleBar/left", "acme.tools.run")).toBe(false);
    expect(productHidesEntry(product, "titleBar/left", "omnigent.share")).toBe(true);
  });

  it("closes a menu to everything but the recovery items", () => {
    const product = { closed: ["*"] };
    expect(productHidesEntry(product, "view/title", "acme.tools.run")).toBe(true);
    expect(productHidesEntry(product, "view/title", "omnigent.openSettings")).toBe(false);
  });

  it("removes hiddenCommands by id or pattern", () => {
    expect(productHidesCommand({ hiddenCommands: ["acme.*"] }, "acme.tools.run")).toBe(true);
    expect(productHidesCommand({ hiddenCommands: ["acme.*"] }, "omnigent.share")).toBe(false);
    expect(productHidesCommand({ hiddenCommands: ["acme.*"] }, "")).toBe(false);
  });

  it("refuses a hidden command, and runs a replacement in its place", () => {
    expect(routeProductCommand({ hiddenCommands: ["acme.run"] }, "acme.run")).toEqual({
      refused: "'acme.run' is hidden by the product",
    });
    expect(routeProductCommand({ replace: { "workbench.a": "acme.b" } }, "workbench.a")).toEqual({
      command: "acme.b",
    });
    expect(routeProductCommand({}, "workbench.a")).toEqual({ command: "workbench.a" });
    const both = { replace: { "workbench.a": "acme.b" }, hiddenCommands: ["acme.b"] };
    expect(routeProductCommand(both, "workbench.a")).toHaveProperty("refused");
  });

  it("takes an extension by its menu's deny and allow, and the all-menus filter", () => {
    const deny = { contributions: { "view/title": { deny: ["acme.*"] } } };
    expect(productAllowsContribution(deny, "view/title", "acme.tools")).toBe(false);
    expect(productAllowsContribution(deny, "titleBar/left", "acme.tools")).toBe(true);
    const allow = { contributions: { "*": { allow: ["other.ext"] } } };
    expect(productAllowsContribution(allow, "view/title", "acme.tools")).toBe(false);
    expect(productAllowsContribution(allow, "view/title", "other.ext")).toBe(true);
    expect(productAllowsContribution({ contributions: { x: { deny: ["*"] } } }, "x", "a")).toBe(
      false,
    );
  });
});

describe("product menus parse, fail closed", () => {
  it("closes every menu for a hidden entry with no colon", () => {
    expect(parseProductMenus({ hidden: ["omnigent.share"] }, "test")).toEqual({ closed: ["*"] });
  });

  it("closes only the menu a malformed hidden entry names", () => {
    expect(parseProductMenus({ hidden: ["view/title:a b"] }, "test")).toEqual({
      closed: ["view/title"],
    });
  });
});

describe("prototype keys in the product rules", () => {
  it("reads a menu or command named like an Object.prototype key as its own entry only", () => {
    const product = JSON.parse(
      '{"contributions":{"__proto__":{"deny":["acme.*"]}},"replace":{"__proto__":"acme.a"}}',
    ) as ProductMenusConfig;
    expect(productAllowsContribution(product, "__proto__", "acme.x")).toBe(false);
    expect(productAllowsContribution(product, "toString", "acme.x")).toBe(true);
    expect(productAllowsContribution(product, "constructor", "acme.x")).toBe(true);
    expect(productReplacementOf(product, "__proto__")).toBe("acme.a");
    expect(productReplacementOf(product, "constructor")).toBeUndefined();
  });
});

describe("hiddenCommands matches without case", () => {
  it("hides the command whatever the case of the product's id or the command's", () => {
    const product = { hiddenCommands: ["Omnigent.Session.Delete"] };
    expect(productHidesCommand(product, "omnigent.session.delete")).toBe(true);
    expect(productHidesCommand(product, "Omnigent.Session.Delete")).toBe(true);
    expect(routeProductCommand(product, "omnigent.session.delete")).toEqual({
      refused: "'omnigent.session.delete' is hidden by the product",
    });
  });

  it("matches patterns without case too, and still leaves other commands alone", () => {
    const product = { hiddenCommands: ["OMNIGENT.SESSION.*"] };
    expect(productHidesCommand(product, "omnigent.session.pin")).toBe(true);
    expect(productHidesCommand(product, "omnigent.chat.run")).toBe(false);
    expect(productHidesCommand(product, "")).toBe(false);
  });
});
