import { describe, expect, it } from "vitest";

import { MenuIds } from "@/menus/menuItems";
import { MenuRegistry } from "@/menus/menuRegistry";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { type SessionMenuFacts, resolveSessionMenu, sessionMenuKeys } from "./sessionMenuList";

/** Every fact off; a test turns on the ones it reads. */
const FACTS_OFF: Omit<SessionMenuFacts, "place"> = {
  archived: false,
  pinned: false,
  owner: false,
  running: false,
  canAddAgent: false,
  canOpenInGrid: false,
  canPin: false,
  pinBlocked: false,
  canShare: false,
  shareBlocked: false,
  canFork: false,
  forkBlocked: false,
  canExport: false,
  canShowAgentInfo: false,
  canMute: false,
  canFlagUnread: false,
  canMarkUnread: false,
  canMarkRead: false,
  canCreateAutomation: false,
  canReorder: false,
  hasPrevious: false,
  hasNext: false,
  canMoveToProject: false,
  canDelete: false,
  viewItems: false,
  workspaceItems: false,
};

function registryWith(menus: Record<string, unknown>): MenuRegistry {
  const registry = new MenuRegistry();
  const { contributions } = parseContributions("acme.sessions", {
    commands: [
      { command: "acme.sessions.tag", title: "Tag session" },
      { command: "acme.sessions.hide", title: "Hide session" },
    ],
    menus,
  });
  registry.addExtension("acme.sessions", contributions);
  return registry;
}

const lookupFor = (overrides: Record<string, unknown>) => (key: string) => overrides[key];

describe("sessionMenuKeys", () => {
  it("names the place and the session's state for the menu's when clauses", () => {
    expect(
      sessionMenuKeys({ ...FACTS_OFF, place: "kanban", pinned: true, owner: true }),
    ).toMatchObject({
      "omnigent.sessionMenu": "kanban",
      "omnigent.session.archived": false,
      "omnigent.session.pinned": true,
      "omnigent.session.owner": true,
      "omnigent.session.running": false,
      "omnigent.session.canPin": false,
      "omnigent.session.viewItems": false,
    });
  });
});

describe("session/context contributions", () => {
  it("accepts an extension's entries and shows each only where its when clause holds", () => {
    const registry = registryWith({
      [MenuIds.sessionContext]: [
        { command: "acme.sessions.tag", when: "omnigent.sessionMenu == header", group: "acme@1" },
        { command: "acme.sessions.hide", when: "!omnigent.session.archived", group: "acme@2" },
      ],
    });
    const header = registry.resolve(MenuIds.sessionContext, {
      lookup: lookupFor(
        sessionMenuKeys({
          ...FACTS_OFF,
          place: "header",
          archived: false,
          pinned: false,
          owner: true,
          running: false,
        }),
      ),
    });
    expect(header.map((item) => item.command)).toEqual(["acme.sessions.tag", "acme.sessions.hide"]);

    const sidebarArchived = registry.resolve(MenuIds.sessionContext, {
      lookup: lookupFor(
        sessionMenuKeys({
          ...FACTS_OFF,
          place: "sidebar",
          archived: true,
          pinned: false,
          owner: true,
          running: false,
        }),
      ),
    });
    expect(sidebarArchived).toEqual([]);
  });

  it("registers the session and project menu ids as menus with their documented keys", () => {
    const registry = registryWith({});
    expect(registry.resolve(MenuIds.projectContext, { lookup: () => undefined })).toEqual([]);
    expect(registry.resolve(MenuIds.sessionNew, { lookup: () => undefined })).toEqual([]);
    expect(registry.resolve(MenuIds.conversationSectionTitle, { lookup: () => undefined })).toEqual(
      [],
    );
  });
});

describe("resolveSessionMenu under the drawing mount's product policy", () => {
  const SIDEBAR_FACTS: SessionMenuFacts = {
    ...FACTS_OFF,
    place: "sidebar",
    owner: true,
    canShare: true,
    canFork: true,
  };

  it("hides Share for the mount whose policy hides it, and leaves other mounts alone", () => {
    const hidden = { hiddenCommands: ["omnigent.session.share"] };
    expect(resolveSessionMenu(SIDEBAR_FACTS, hidden).map((item) => item.id)).not.toContain(
      "omnigent.session.share",
    );
    expect(resolveSessionMenu(SIDEBAR_FACTS).map((item) => item.id)).toContain(
      "omnigent.session.share",
    );
  });

  it("closes Fork when its replacement is not registered", () => {
    const replaced = { replace: { "omnigent.session.fork": "acme.sessions.missing" } };
    expect(resolveSessionMenu(SIDEBAR_FACTS, replaced).map((item) => item.id)).not.toContain(
      "omnigent.session.fork",
    );
  });
});
