// The built-in menu list with no extension runtime (tests, early start): the built-in items draw
// with the settings' hides applied, as the runtime draws them. A valid product lock applies its
// hides; a lock it can't read leaves only the recovery entries, so the fallback never fails open
// (menus plan MN5).
import { afterEach, describe, expect, it } from "vitest";

import projectsManifest from "@/builtinExtensions/omnigent.projects/package.json";
import { configurationService } from "@/configuration/configurationService";
import { resolveBuiltInMenu, thirdPartyEntries } from "@/menus/builtInMenuList";
import { MENU_CUSTOMIZATIONS_SETTING } from "@/menus/menuCustomizations";
import { MenuIds } from "@/menus/menuItems";
import { MenuRegistry } from "@/menus/menuRegistry";
import { parseContributions } from "@/vscodeExtensions/contributions";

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

  it("applies a valid product lock's hides to the built-in items, as the runtime does", () => {
    configurationService.setPolicy("product", {
      locked: {
        [MENU_CUSTOMIZATIONS_SETTING]: {
          "project/context": { hidden: ["omnigent.project.rename"] },
        },
      },
    });
    const ids = resolveBuiltInMenu(MenuIds.projectContext, PROJECTS, {
      "omnigent.project.custom": true,
    }).map((item) => item.id);
    expect(ids).toContain("omnigent.project.newSession");
    expect(ids).not.toContain("omnigent.project.rename");
  });

  it("draws only the recovery entries under an unreadable product lock, never the built-in items", () => {
    configurationService.setPolicy("product", {
      locked: { [MENU_CUSTOMIZATIONS_SETTING]: "not an object" },
    });
    const items = resolveBuiltInMenu(MenuIds.projectContext, PROJECTS, {
      "omnigent.project.custom": true,
    });
    expect(items).toEqual([]);
  });
});

describe("third-party entries in a host menu", () => {
  it("never take the built-ins' navigation group: they sit in their own group", () => {
    const registry = new MenuRegistry();
    registry.addExtension(
      "acme.tools",
      parseContributions("acme.tools", {
        commands: [
          { command: "acme.tools.one", title: "One" },
          { command: "acme.tools.two", title: "Two" },
        ],
        menus: {
          [MenuIds.chatMessageTitle]: [
            { command: "acme.tools.one", group: "navigation@0" },
            { command: "acme.tools.two", group: "tools@1" },
          ],
        },
      }).contributions,
    );
    const items = registry.resolve(MenuIds.chatMessageTitle, { lookup: () => undefined });
    const groups = thirdPartyEntries(MenuIds.chatMessageTitle, items, {}, {}).map(
      (entry) => entry.group,
    );
    expect(groups).toEqual(["~acme.tools", "tools"]);
  });
});
