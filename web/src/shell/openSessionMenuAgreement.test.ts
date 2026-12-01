// ⌘K and the header's session menu agree (menus plan MN5): for the same session facts, each ⌘K
// action is listed exactly when the header's resolved `session/context` offers its item, and
// each `omnigent.session.*` command it maps to is offered by the same rule.
import { describe, expect, it } from "vitest";

import { isCommandListed } from "@/store/paletteCommands";
import {
  type OpenSessionCommandId,
  type OpenSessionFacts,
  openSessionCommands,
} from "./openSessionCommands";
import { type SessionMenuFacts, resolveSessionMenu } from "./sessionMenuList";

/** The ⌘K action and the menu item it mirrors. */
const MIRRORED: Readonly<Record<OpenSessionCommandId, string>> = {
  "add-nested-agent": "omnigent.session.addNestedAgent",
  pin: "omnigent.session.pin",
  unpin: "omnigent.session.pin",
  share: "omnigent.session.share",
  fork: "omnigent.session.fork",
  export: "omnigent.session.export",
  rename: "omnigent.session.rename",
  "mark-unread": "omnigent.session.markUnread",
  "create-automation": "omnigent.session.createAutomation",
  archive: "omnigent.session.archive",
  unarchive: "omnigent.session.archive",
  delete: "omnigent.session.delete",
};

interface Case {
  name: string;
  archived: boolean;
  pinned: boolean;
  pinnable: boolean;
  canAddAgent: boolean;
  canShare: boolean;
  canFork: boolean;
  canCreateAutomation: boolean;
  /** A muted session can't be flagged unread. */
  muted: boolean;
  desktopShortcuts: boolean;
  pinSaving: boolean;
}

const CASES: readonly Case[] = [
  {
    name: "a plain session",
    archived: false,
    pinned: false,
    pinnable: true,
    canAddAgent: true,
    canShare: true,
    canFork: true,
    canCreateAutomation: true,
    muted: false,
    desktopShortcuts: false,
    pinSaving: false,
  },
  {
    name: "a pinned, muted, desktop session with a pin write saving",
    archived: false,
    pinned: true,
    pinnable: true,
    canAddAgent: false,
    canShare: false,
    canFork: false,
    canCreateAutomation: false,
    muted: true,
    desktopShortcuts: true,
    pinSaving: true,
  },
  {
    name: "an archived session",
    archived: true,
    pinned: false,
    pinnable: false,
    canAddAgent: false,
    canShare: true,
    canFork: true,
    canCreateAutomation: false,
    muted: false,
    desktopShortcuts: false,
    pinSaving: false,
  },
];

/** The same session as ⌘K's facts and the header menu's facts (the header's own mapping). */
function factsOf(c: Case): { palette: OpenSessionFacts; menu: SessionMenuFacts } {
  const palette: OpenSessionFacts = {
    canAddAgent: c.canAddAgent,
    pinnable: c.pinnable,
    pinned: c.pinned,
    pinSaving: c.pinSaving,
    canShare: c.canShare,
    canFork: c.canFork,
    canMarkUnread: !c.muted,
    canCreateAutomation: c.canCreateAutomation,
    archived: c.archived,
    desktopShortcuts: c.desktopShortcuts,
  };
  const menu: SessionMenuFacts = {
    place: "header",
    archived: c.archived,
    pinned: c.pinned,
    owner: true,
    running: false,
    canAddAgent: c.canAddAgent,
    canOpenInGrid: false,
    canPin: c.pinnable,
    pinBlocked: c.pinSaving,
    canShare: c.canShare,
    shareBlocked: !c.canShare,
    canFork: c.canFork,
    forkBlocked: false,
    canExport: true,
    canShowAgentInfo: false,
    canMute: false,
    canFlagUnread: !c.muted,
    canMarkUnread: true,
    canMarkRead: false,
    canCreateAutomation: c.canCreateAutomation,
    canReorder: false,
    hasPrevious: false,
    hasNext: false,
    canMoveToProject: !c.archived,
    canDelete: true,
    viewItems: false,
    workspaceItems: false,
  };
  return { palette, menu };
}

describe("⌘K and the header session menu", () => {
  for (const c of CASES) {
    it(`list the same actions for ${c.name}`, () => {
      const { palette, menu } = factsOf(c);
      const listed = new Set(
        openSessionCommands(palette)
          .filter((command) => isCommandListed(command.availability))
          .map((command) => command.id),
      );
      const offered = new Set(resolveSessionMenu(menu).map((item) => item.id));
      // Some ⌘K actions are one or the other (pin or unpin, archive or unarchive): each menu item
      // is compared with the group of ⌘K actions that mirror it.
      for (const item of new Set(Object.values(MIRRORED))) {
        const ids = (Object.keys(MIRRORED) as OpenSessionCommandId[]).filter(
          (id) => MIRRORED[id] === item,
        );
        expect({ item, listed: ids.some((id) => listed.has(id)) }).toEqual({
          item,
          listed: offered.has(item),
        });
      }
    });
  }
});
