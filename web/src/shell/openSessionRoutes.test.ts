// The open session's ⌘K rows and desktop chords under the product's `hiddenCommands` and `replace`
// (menus plan MN5/MN6): every `omnigent.session.*` built-in is hidden or replaced from ⌘K and from
// the shortcut path, and a replacement gets the session as its argument.
import type * as ExtensionHostModule from "@/vscodeExtensions/extensionHost";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MessageCircleIcon } from "lucide-react";

import { applyBuiltInRows, builtInShortcut } from "@/menus/builtInRows";
import { routeProductCommand } from "@/menus/productMenuRules";
import type { ProductMenusConfig } from "@/menus/productMenus";
import { SESSION_ACTION_NAMES } from "@/workbench/sessionCommands";
import { standaloneWorkbenchScope } from "@/workbench/workbenchScope";

import { type OpenSessionFacts, openSessionCommands } from "./openSessionCommands";

const runtime = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@/vscodeExtensions/extensionHost", async (importOriginal) => ({
  ...(await importOriginal<typeof ExtensionHostModule>()),
  currentExtensionHost: () => runtime.current,
}));

const SESSION = "s1";
const ALL_FACTS: OpenSessionFacts = {
  canAddAgent: true,
  pinnable: true,
  pinned: false,
  pinSaving: false,
  canShare: true,
  canFork: true,
  canMarkUnread: true,
  canCreateAutomation: true,
  archived: false,
  desktopShortcuts: true,
};

/** The row ids and the built-in action each stands for (pin, archive, ...). */
const ROW_ACTIONS: Record<string, string> = {
  "add-nested-agent": "addNestedAgent",
  pin: "pin",
  unpin: "pin",
  share: "share",
  fork: "fork",
  export: "export",
  rename: "rename",
  "mark-unread": "markUnread",
  "create-automation": "createAutomation",
  archive: "archive",
  unarchive: "archive",
  delete: "delete",
};

function rowsFor(facts: OpenSessionFacts) {
  return openSessionCommands(facts).map((command) => ({
    id: `open-session:${SESSION}:${command.id}`,
    label: command.label,
    icon: command.icon,
    keywords: command.keywords,
    builtIn: command.builtIn,
    args: command.builtIn === undefined ? undefined : [{ sessionId: SESSION }],
    run: vi.fn(),
  }));
}

/** The titles of the replacements registered in the window (see `registered`). */
function presentationOf(command: string) {
  return registered.has(command)
    ? { label: `Replacement ${command}`, icon: MessageCircleIcon }
    : undefined;
}

const registered = new Set<string>();
const execute = vi.fn(async () => undefined);

beforeEach(() => {
  registered.clear();
  execute.mockClear();
  runtime.current = {
    commands: { has: (command: string) => registered.has(command), execute },
  };
});

afterEach(() => {
  runtime.current = undefined;
});

describe("the ⌘K rows of the open session", () => {
  it("stands every row for its omnigent.session.<action> built-in", () => {
    for (const facts of [ALL_FACTS, { ...ALL_FACTS, pinned: true, archived: true }]) {
      for (const command of openSessionCommands(facts)) {
        expect(command.builtIn, command.id).toBe(`omnigent.session.${ROW_ACTIONS[command.id]}`);
        expect(SESSION_ACTION_NAMES).toContain(ROW_ACTIONS[command.id]);
      }
    }
  });

  it("hides every session row under hiddenCommands omnigent.session.*", () => {
    const product: ProductMenusConfig = { hiddenCommands: ["omnigent.session.*"] };
    expect(
      applyBuiltInRows(rowsFor(ALL_FACTS), {
        scope: standaloneWorkbenchScope,
        product,
        presentationOf,
      }),
    ).toEqual([]);
  });

  it.each(SESSION_ACTION_NAMES)("hides the %s row under its own hidden built-in", (action) => {
    const product: ProductMenusConfig = { hiddenCommands: [`omnigent.session.${action}`] };
    const rows = rowsFor({ ...ALL_FACTS, pinned: true, archived: true });
    const kept = applyBuiltInRows(rows, {
      scope: standaloneWorkbenchScope,
      product,
      presentationOf,
    });
    const hiddenIds = rows
      .filter((row) => row.builtIn === `omnigent.session.${action}`)
      .map((row) => row.id);
    for (const id of hiddenIds) expect(kept.map((row) => row.id)).not.toContain(id);
    expect(kept.length).toBe(rows.length - hiddenIds.length);
  });

  it.each([
    ["the unpin row", "pin", "unpin"],
    ["the unarchive row", "archive", "unarchive"],
  ])("replaces %s and runs the replacement with the session", async (_label, action, id) => {
    const product: ProductMenusConfig = {
      replace: { [`omnigent.session.${action}`]: `acme.${action}` },
    };
    registered.add(`acme.${action}`);
    const facts = { ...ALL_FACTS, pinned: true, archived: true };
    const rows = rowsFor(facts);
    const kept = applyBuiltInRows(rows, {
      scope: standaloneWorkbenchScope,
      product,
      presentationOf,
    });
    const row = kept.find((each) => each.id === `open-session:${SESSION}:${id}`);
    expect(row?.label).toBe(`Replacement acme.${action}`);
    row?.run?.();
    expect(execute).toHaveBeenCalledWith(
      `acme.${action}`,
      [{ sessionId: SESSION }],
      expect.any(Function),
    );
  });

  it("drops a replaced row whose replacement isn't registered", () => {
    const product: ProductMenusConfig = { replace: { "omnigent.session.fork": "acme.fork" } };
    const kept = applyBuiltInRows(rowsFor(ALL_FACTS), {
      scope: standaloneWorkbenchScope,
      product,
      presentationOf,
    });
    expect(kept.map((row) => row.id)).not.toContain(`open-session:${SESSION}:fork`);
  });
});

describe("the command gate for every omnigent.session.* built-in", () => {
  it.each(SESSION_ACTION_NAMES)(
    "refuses %s when hidden, and routes it to a replacement",
    (action) => {
      const command = `omnigent.session.${action}`;
      expect(routeProductCommand({ hiddenCommands: [command] }, command)).toEqual({
        refused: `'${command}' is hidden by the product`,
      });
      expect(routeProductCommand({ replace: { [command]: `acme.${action}` } }, command)).toEqual({
        command: `acme.${action}`,
      });
    },
  );
});

describe("the desktop chords of the open session", () => {
  const local = vi.fn();

  it("has no handler for a hidden built-in, so the chord passes on", () => {
    for (const action of ["pin", "archive", "fork"]) {
      expect(
        builtInShortcut(
          `omnigent.session.${action}`,
          {
            scope: standaloneWorkbenchScope,
            product: { hiddenCommands: [`omnigent.session.${action}`] },
          },
          local,
          [{ sessionId: SESSION }],
        ),
      ).toBeNull();
    }
    expect(local).not.toHaveBeenCalled();
  });

  it("runs the header's own handler when nothing replaces the built-in", () => {
    expect(
      builtInShortcut(
        "omnigent.session.archive",
        { scope: standaloneWorkbenchScope, product: {} },
        local,
      ),
    ).toBe(local);
  });

  it("runs the replacement with the session when one replaces the built-in", () => {
    registered.add("acme.archive");
    const handler = builtInShortcut(
      "omnigent.session.archive",
      {
        scope: standaloneWorkbenchScope,
        product: { replace: { "omnigent.session.archive": "acme.archive" } },
      },
      local,
      [{ sessionId: SESSION }],
    );
    expect(handler).not.toBeNull();
    handler?.();
    expect(local).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledWith(
      "acme.archive",
      [{ sessionId: SESSION }],
      expect.any(Function),
    );
  });

  it("passes on a replacement that isn't registered", () => {
    expect(
      builtInShortcut(
        "omnigent.session.fork",
        {
          scope: standaloneWorkbenchScope,
          product: { replace: { "omnigent.session.fork": "acme.fork" } },
        },
        local,
      ),
    ).toBeNull();
  });
});
