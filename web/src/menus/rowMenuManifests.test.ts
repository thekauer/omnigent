// The MN11 menus' manifests (menus plan MN11): each row family's commands are declared by its
// built-in manifest, the account menu lists its built-in rows in stock order, and the menus'
// built-in entries resolve with the keys their surfaces set.
import { describe, expect, it } from "vitest";

import accountsManifest from "@/builtinExtensions/omnigent.accounts/package.json";
import automationsManifest from "@/builtinExtensions/omnigent.automations/package.json";
import gridManifest from "@/builtinExtensions/omnigent.grid/package.json";
import inboxManifest from "@/builtinExtensions/omnigent.inbox/package.json";
import workflowsManifest from "@/builtinExtensions/omnigent.workflows/package.json";
import { resolveBuiltInMenu, type BuiltInMenuSource } from "@/menus/builtInMenuList";
import { MenuIds, SERVERS_SUBMENU, SETTINGS_SECTIONS_LIST } from "@/menus/menuItems";
import { MenuRegistry } from "@/menus/menuRegistry";
import {
  AUTOMATION_ROW,
  GRID_ROW,
  INBOX_ITEM_ROW,
  WORKFLOW_ROW,
} from "@/workbench/rowMenuFamilies";

const SOURCES: Record<string, BuiltInMenuSource> = {
  automations: {
    extensionId: "omnigent.automations",
    contributes: automationsManifest.contributes,
  },
  workflows: { extensionId: "omnigent.workflows", contributes: workflowsManifest.contributes },
  grid: { extensionId: "omnigent.grid", contributes: gridManifest.contributes },
  inbox: { extensionId: "omnigent.inbox", contributes: inboxManifest.contributes },
  accounts: { extensionId: "omnigent.accounts", contributes: accountsManifest.contributes },
};

function commandsOf(source: BuiltInMenuSource): string[] {
  return ((source.contributes as { commands?: { command: string }[] }).commands ?? []).map(
    (command) => command.command,
  );
}

function menuEntries(
  menu: string,
  source: BuiltInMenuSource,
): { command?: string; builtInSubmenu?: string }[] {
  return (
    (
      source.contributes as {
        menus?: Record<string, { command?: string; builtInSubmenu?: string }[]>;
      }
    ).menus?.[menu] ?? []
  );
}

describe("row families and their manifests", () => {
  it.each([
    ["automations", AUTOMATION_ROW, "automation/context"],
    ["workflows", WORKFLOW_ROW, "workflow/context"],
    ["grid", GRID_ROW, "grid/context"],
    ["inbox", INBOX_ITEM_ROW, "inbox/item/context"],
  ] as const)("%s declares a command for each action of its family", (key, family, menu) => {
    const source = SOURCES[key]!;
    const declared = new Set(commandsOf(source));
    for (const name of family.names) {
      expect(declared.has(`${family.prefix}${name}`)).toBe(true);
    }
    for (const entry of menuEntries(menu, source)) {
      expect(declared.has(entry.command ?? "")).toBe(true);
    }
  });

  it("declares the account menu's commands and its servers submenu", () => {
    const entries = menuEntries("accounts/context", SOURCES.accounts!);
    expect(
      entries.map((entry) => entry.command ?? `builtInSubmenu:${entry.builtInSubmenu}`),
    ).toEqual([
      "omnigent.openSettings",
      `builtInSubmenu:${SERVERS_SUBMENU}`,
      "omnigent.addServer",
      "omnigent.signOut",
    ]);
    expect(commandsOf(SOURCES.accounts!)).toEqual(
      expect.arrayContaining(["omnigent.addServer", "omnigent.signOut", "omnigent.switchServer"]),
    );
  });

  it("keeps the settings sections list out of the registered menus", () => {
    const registry = new MenuRegistry();
    expect(registry.resolve(SETTINGS_SECTIONS_LIST, { lookup: () => undefined })).toEqual([]);
  });
});

describe("row menus resolve in stock order", () => {
  const ALL_ON = {
    "omnigent.automation.triggerMode": false,
    "omnigent.automation.readOnly": false,
    "omnigent.automation.shareShown": true,
    "omnigent.automation.shareBlocked": false,
    "omnigent.automation.cloneShown": true,
    "omnigent.automation.deleteShown": true,
    "omnigent.automation.paused": false,
  };

  it("draws an automation's actions in today's order, with Share and Clone when offered", () => {
    const items = resolveBuiltInMenu(MenuIds.automationContext, SOURCES.automations!, ALL_ON);
    expect(items.map((item) => item.id)).toEqual([
      "omnigent.automation.runNow",
      "omnigent.automation.edit",
      "omnigent.automation.share",
      "omnigent.automation.clone",
      "omnigent.automation.pauseToggle",
      "omnigent.automation.delete",
    ]);
    expect(items.every((item) => item.enabled)).toBe(true);
  });

  it("hides Run now for a trigger and disables the owner's actions on a shared automation", () => {
    const items = resolveBuiltInMenu(MenuIds.automationContext, SOURCES.automations!, {
      ...ALL_ON,
      "omnigent.automation.triggerMode": true,
      "omnigent.automation.readOnly": true,
    });
    expect(items.map((item) => item.id)).not.toContain("omnigent.automation.runNow");
    expect(items.filter((item) => item.enabled).map((item) => item.id)).toEqual([]);
    expect(items.map((item) => item.id)).toContain("omnigent.automation.share");
  });

  it("draws a workflow's actions and hides Create automation and Delete without them", () => {
    const items = resolveBuiltInMenu(MenuIds.workflowContext, SOURCES.workflows!, {
      "omnigent.workflow.draft": true,
      "omnigent.workflow.cloning": false,
      "omnigent.workflow.canCreateAutomation": false,
      "omnigent.workflow.canDelete": false,
    });
    expect(items.map((item) => item.id)).toEqual([
      "omnigent.workflow.run",
      "omnigent.workflow.clone",
    ]);
    expect(items.find((item) => item.id === "omnigent.workflow.run")?.enabled).toBe(false);
  });

  it("draws the Dismiss reasons in their order", () => {
    const items = resolveBuiltInMenu(MenuIds.inboxItemContext, SOURCES.inbox!, {});
    expect(items.map((item) => item.id)).toEqual(
      ["alreadyDone", "useful", "notRelevant", "incorrect", "notNow"].map(
        (name) => `omnigent.inbox.dismiss.${name}`,
      ),
    );
  });

  it("draws the account menu's rows, without Connect or Sign out when they don't apply", () => {
    const browser = resolveBuiltInMenu(MenuIds.accountsContext, SOURCES.accounts!, {
      "omnigent.signedIn": false,
      "omnigent.accounts.native": false,
    });
    expect(browser.map((item) => item.id)).toEqual([
      "omnigent.openSettings",
      `builtInSubmenu:${SERVERS_SUBMENU}`,
    ]);
  });

  it("grid rows draw Rename then Delete", () => {
    const items = resolveBuiltInMenu(MenuIds.gridContext, SOURCES.grid!, {});
    expect(items.map((item) => item.id)).toEqual(["omnigent.grid.rename", "omnigent.grid.delete"]);
  });

  it("a product hide removes a row menu's entry, and the other entries keep their order", () => {
    const items = resolveBuiltInMenu(MenuIds.automationContext, SOURCES.automations!, ALL_ON, {
      hidden: ["automation/context:omnigent.automation.delete"],
    });
    expect(items.map((item) => item.id)).toEqual([
      "omnigent.automation.runNow",
      "omnigent.automation.edit",
      "omnigent.automation.share",
      "omnigent.automation.clone",
      "omnigent.automation.pauseToggle",
    ]);
  });
});
