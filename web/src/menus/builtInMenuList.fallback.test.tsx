// The built-in menu list with no extension runtime (tests, early start): the built-in items draw,
// and a product lock on `workbench.menus.customizations` leaves only the recovery entries, so the
// fallback never fails open on a lock (menus plan MN5).
import { afterEach, describe, expect, it } from "vitest";

import projectsManifest from "@/builtinExtensions/omnigent.projects/package.json";
import { configurationService } from "@/configuration/configurationService";
import { resolveBuiltInMenu } from "@/menus/builtInMenuList";
import { MENU_CUSTOMIZATIONS_SETTING } from "@/menus/menuCustomizations";
import { MenuIds } from "@/menus/menuItems";

const PROJECTS = { extensionId: "omnigent.projects", contributes: projectsManifest.contributes };

afterEach(() => {
  configurationService.setPolicy("product", null);
});

describe("built-in menu list without an extension runtime", () => {
  it("draws the built-in items when no product lock is set", () => {
    const items = resolveBuiltInMenu(MenuIds.projectContext, PROJECTS, {
      "omnigent.project.custom": true,
    });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.builtIn)).toBe(true);
  });

  it("draws only the recovery entries under a product lock, never the built-in items", () => {
    configurationService.setPolicy("product", {
      locked: { [MENU_CUSTOMIZATIONS_SETTING]: "not an object" },
    });
    const items = resolveBuiltInMenu(MenuIds.projectContext, PROJECTS, {
      "omnigent.project.custom": true,
    });
    expect(items).toEqual([]);
  });
});
