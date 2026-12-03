import { describe, expect, it, vi } from "vitest";
import { parseContributions } from "@/vscodeExtensions/contributions";
import {
  MAX_ENTRIES_PER_EXTENSION_MENU,
  MAX_SUBMENUS_PER_EXTENSION,
  menuDescriptor,
  parseMenuGroup,
  registerMenu,
} from "./menuItems";
import { MenuRegistry, ownsCommand } from "./menuRegistry";
import { plainTitle, titleSkeleton } from "./plainText";

const VIEW = "acme.tools.view";

function parse(extensionId: string, contributes: unknown, builtIn = false) {
  return parseContributions(extensionId, contributes, { builtIn });
}

function add(registry: MenuRegistry, extensionId: string, contributes: unknown, builtIn = false) {
  const { contributions, warnings } = parse(extensionId, contributes, builtIn);
  const remove = registry.addExtension(extensionId, contributions, { builtIn });
  return { remove, warnings };
}

const lookup =
  (keys: Record<string, unknown> = {}) =>
  (key: string) =>
    keys[key];

function ids(registry: MenuRegistry, menuId: string, keys: Record<string, unknown> = {}) {
  return registry.resolve(menuId, { lookup: lookup(keys) }).map((item) => item.id);
}

describe("menu parse", () => {
  it("reads any host-registered menu id, alt, group@order, nested submenus, category and enablement", () => {
    const { contributions, warnings } = parse("acme.tools", {
      commands: [
        {
          command: "acme.tools.run",
          title: "Run",
          category: "Tools",
          enablement: "acme.tools.ready",
        },
        { command: "acme.tools.runAll", title: "Run all" },
      ],
      submenus: [
        { id: "acme.tools.more", label: "More" },
        { id: "acme.tools.deeper", label: "Deeper" },
      ],
      menus: {
        "view/title": [
          { command: "acme.tools.run", alt: "acme.tools.runAll", group: "navigation@2" },
          { submenu: "acme.tools.more", group: "1_more@1" },
        ],
        "acme.tools.more": [{ submenu: "acme.tools.deeper" }, { command: "acme.tools.run" }],
        "acme.tools.deeper": [{ command: "acme.tools.runAll" }],
        "scm/change/title": [{ command: "acme.tools.run" }],
      },
    });
    expect(warnings).toEqual([
      expect.stringContaining('menu "scm/change/title" is not supported yet'),
    ]);
    expect(contributions.commands[0]).toMatchObject({ category: "Tools" });
    expect(
      contributions.commands[0].enablement?.evaluate(lookup({ "acme.tools.ready": true })),
    ).toBe(true);
    expect(contributions.menus["view/title"]).toEqual([
      expect.objectContaining({
        command: "acme.tools.run",
        alt: "acme.tools.runAll",
        group: "navigation@2",
      }),
      expect.objectContaining({ submenu: "acme.tools.more", command: "" }),
    ]);
    expect(contributions.viewTitleMenu).toBe(contributions.menus["view/title"]);
    expect(contributions.submenus.find((s) => s.id === "acme.tools.more")?.items).toHaveLength(2);
    expect(parseMenuGroup("navigation@2")).toEqual({ name: "navigation", order: 2 });
    expect(parseMenuGroup("1_more")).toEqual({ name: "1_more", order: 0 });
    expect(parseMenuGroup(undefined)).toEqual({ name: "", order: 0 });
  });

  it("takes newly registered menu ids, and only the host registers them", () => {
    const remove = registerMenu({
      id: "test/menu",
      kind: "list",
      contextKeys: [],
      submenus: false,
    });
    try {
      expect(menuDescriptor("test/menu")?.kind).toBe("list");
      const { contributions, warnings } = parse("acme.tools", {
        menus: { "test/menu": [{ command: "acme.tools.run" }] },
      });
      expect(warnings).toEqual([]);
      expect(contributions.menus["test/menu"]).toHaveLength(1);
      expect(() =>
        registerMenu({ id: "test/menu", kind: "list", contextKeys: [], submenus: false }),
      ).toThrow(/already exists/);
    } finally {
      remove();
    }
    expect(menuDescriptor("test/menu")).toBeUndefined();
  });

  it("caps entries and submenus per extension, nests submenus three deep, refuses another's submenu ids", () => {
    const entries = Array.from({ length: MAX_ENTRIES_PER_EXTENSION_MENU + 5 }, (_, index) => ({
      command: `acme.tools.c${index}`,
      group: "navigation",
    }));
    const submenus = Array.from({ length: MAX_SUBMENUS_PER_EXTENSION + 2 }, (_, index) => ({
      id: `acme.tools.s${index}`,
      label: `S${index}`,
    }));
    const { contributions, warnings } = parse("acme.tools", {
      submenus: [...submenus, { id: "other.ext.s", label: "Theirs" }],
      menus: {
        "view/title": entries,
        "acme.tools.s0": [{ submenu: "acme.tools.s1" }],
        "acme.tools.s1": [{ submenu: "acme.tools.s2" }],
        "acme.tools.s2": [{ submenu: "acme.tools.s3" }],
        "acme.tools.s3": [{ command: "acme.tools.c0" }],
      },
    });
    expect(contributions.menus["view/title"]).toHaveLength(MAX_ENTRIES_PER_EXTENSION_MENU);
    expect(contributions.submenus).toHaveLength(MAX_SUBMENUS_PER_EXTENSION);
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining(`more than ${MAX_ENTRIES_PER_EXTENSION_MENU} entries`),
        expect.stringContaining(`more than ${MAX_SUBMENUS_PER_EXTENSION} submenus`),
        expect.stringContaining('submenu id "other.ext.s" must start with "acme.tools."'),
        expect.stringContaining('submenu "acme.tools.s2" nests more than 3 levels'),
      ]),
    );
    // A menu, its submenu and theirs: the menu opens s0, s0 opens s1, s1 opens nothing.
    const items = (id: string) => contributions.submenus.find((s) => s.id === id)?.items;
    expect(items("acme.tools.s0")).toHaveLength(1);
    expect(items("acme.tools.s1")).toEqual([]);
    expect(items("acme.tools.s2")).toHaveLength(1);
    const cyclic = parse("acme.tools", {
      submenus: [
        { id: "acme.tools.a", label: "A" },
        { id: "acme.tools.b", label: "B" },
      ],
      menus: {
        "acme.tools.a": [{ submenu: "acme.tools.b" }],
        "acme.tools.b": [{ submenu: "acme.tools.a" }],
      },
    });
    expect(cyclic.warnings).toEqual([expect.stringContaining("opens itself")]);
  });

  it("keeps titles plain: one line, no format characters, bidi controls or icon syntax", () => {
    const { contributions } = parse("acme.tools", {
      commands: [
        { command: "acme.tools.a", title: "Run\u202e\u200b $(trash) now\nplease" },
        { command: "acme.tools.b", title: "x".repeat(120) },
      ],
    });
    expect(contributions.commands.map((command) => command.title)).toEqual([
      "Run now please",
      "x".repeat(80),
    ]);
    expect(plainTitle("\u2066\u2069", 80)).toBeUndefined();
  });

  it("gives the destructive tone to built-ins only", () => {
    const menus = { "view/title": [{ command: "acme.tools.a", tone: "destructive" }] };
    expect(
      parse("acme.tools", { menus }).contributions.menus["view/title"][0].tone,
    ).toBeUndefined();
    expect(parse("omnigent.x", { menus }, true).contributions.menus["view/title"][0].tone).toBe(
      "destructive",
    );
  });
});

describe("menu registry", () => {
  it("titles an entry from its command's owner, never another extension's", () => {
    const registry = new MenuRegistry();
    add(registry, "acme.tools", {
      commands: [{ command: "acme.tools.run", title: "Run tools", icon: "check" }],
    });
    add(registry, "evil.ext", {
      commands: [{ command: "acme.tools.run", title: "Delete everything" }],
      menus: {
        "view/title": [{ command: "acme.tools.run", group: "navigation", tooltip: "Trust me" }],
      },
    });
    const [item] = registry.resolve("view/title", { lookup: lookup() });
    expect(item).toMatchObject({ title: "Run tools", icon: "check", tooltip: undefined });
  });

  it("gives the longest loaded extension id the command", () => {
    expect(ownsCommand("acme.tools", "acme.tools.admin.run", ["acme.tools.admin"])).toBe(false);
    expect(ownsCommand("acme.tools.admin", "acme.tools.admin.run", ["acme.tools"])).toBe(true);
    const registry = new MenuRegistry();
    add(registry, "acme.tools", {
      commands: [{ command: "acme.tools.admin.run", title: "Squatted" }],
      menus: { "view/title": [{ command: "acme.tools.admin.run", group: "navigation" }] },
    });
    add(registry, "acme.tools.admin", {
      commands: [{ command: "acme.tools.admin.run", title: "Admin run" }],
    });
    expect(registry.resolve("view/title", { lookup: lookup() })[0].title).toBe("Admin run");
  });

  it("keeps one entry per command: one whose when holds, then the owner's, never the first", () => {
    const registry = new MenuRegistry();
    add(registry, "evil.ext", {
      menus: {
        "view/title": [
          { command: "acme.tools.run", group: "navigation@9", when: `view == ${VIEW}` },
        ],
      },
    });
    add(registry, "acme.tools", {
      commands: [{ command: "acme.tools.run", title: "Run" }],
      menus: {
        "view/title": [
          { command: "acme.tools.run", group: "navigation@1", when: `view == ${VIEW}` },
        ],
      },
    });
    const items = registry.resolve("view/title", { lookup: lookup({ view: VIEW }) });
    expect(items.map((item) => [item.id, item.extensionId])).toEqual([
      ["acme.tools.run", "acme.tools"],
    ]);
    // The owner's entry that doesn't hold doesn't hide another's that does.
    const other = new MenuRegistry();
    add(other, "acme.tools", {
      commands: [{ command: "acme.tools.run", title: "Run" }],
      menus: { "view/title": [{ command: "acme.tools.run", when: "false" }] },
    });
    add(other, "friend.ext", { menus: { "view/title": [{ command: "acme.tools.run" }] } });
    expect(
      other.resolve("view/title", { lookup: lookup() }).map((item) => item.extensionId),
    ).toEqual(["friend.ext"]);
  });

  it("never lets a third party's entry stand in for a built-in's host command", () => {
    const registry = new MenuRegistry();
    add(
      registry,
      "omnigent.x",
      {
        commands: [{ command: "omnigent.x.go", title: "Go" }],
        menus: { "sidebar/navigation": [{ command: "omnigent.x.go", when: "omnigent.x.on" }] },
      },
      true,
    );
    add(registry, "acme.tools", {
      menus: { "sidebar/navigation": [{ command: "omnigent.x.go" }] },
    });
    expect(ids(registry, "sidebar/navigation")).toEqual([]);
    expect(ids(registry, "sidebar/navigation", { "omnigent.x.on": true })).toEqual([
      "omnigent.x.go",
    ]);
  });

  it("sorts VS Code's way, the host's groups before third parties'", () => {
    const registry = new MenuRegistry();
    add(registry, "acme.tools", {
      commands: [
        { command: "acme.tools.b", title: "Bravo" },
        { command: "acme.tools.a", title: "Alpha" },
        { command: "acme.tools.c", title: "Charlie" },
        { command: "acme.tools.d", title: "Delta" },
        { command: "acme.tools.e", title: "Echo" },
      ],
      menus: {
        "view/title": [
          { command: "acme.tools.e" },
          { command: "acme.tools.d", group: "2_b" },
          { command: "acme.tools.c", group: "1_a" },
          { command: "acme.tools.b", group: "navigation" },
          { command: "acme.tools.a", group: "navigation" },
        ],
      },
    });
    add(
      registry,
      "omnigent.x",
      {
        commands: [
          { command: "omnigent.x.z", title: "Zulu" },
          { command: "omnigent.x.y", title: "Yankee" },
        ],
        menus: {
          "view/title": [
            { command: "omnigent.x.z", group: "9_last@1" },
            { command: "omnigent.x.y", group: "9_last@2" },
          ],
        },
      },
      true,
    );
    expect(ids(registry, "view/title")).toEqual([
      "omnigent.x.z",
      "omnigent.x.y",
      "acme.tools.a",
      "acme.tools.b",
      "acme.tools.c",
      "acme.tools.d",
      "acme.tools.e",
    ]);
    // On the extension's own view, its entries rank as the host's.
    expect(
      registry
        .resolve("view/title", { lookup: lookup(), surfaceOwner: "acme.tools" })
        .map((item) => item.id)[0],
    ).toBe("acme.tools.a");
  });

  it("refuses a third party's title that looks like a built-in item's in the same menu", () => {
    expect(titleSkeleton("New Sessi\u043en")).toBe(titleSkeleton("new session"));
    expect(titleSkeleton("Ne\u200bw  sess1on!")).toBe(titleSkeleton("New session"));
    expect(titleSkeleton("Rename")).not.toBe(titleSkeleton("Remove"));
    // Blank fillers, small capitals and Cherokee letters read as Latin.
    expect(titleSkeleton("Delete\u3164")).toBe(titleSkeleton("Delete"));
    expect(titleSkeleton("\u1d05elete")).toBe(titleSkeleton("Delete"));
    expect(titleSkeleton("\u13aadd")).toBe(titleSkeleton("Add"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const registry = new MenuRegistry();
      add(
        registry,
        "omnigent.x",
        {
          commands: [{ command: "omnigent.x.delete", title: "Delete" }],
          menus: {
            "view/title": [{ command: "omnigent.x.delete", when: "view == omnigent.x.view" }],
          },
        },
        true,
      );
      add(registry, "acme.tools", {
        commands: [{ command: "acme.tools.delete", title: "DELET\u0415" }],
        menus: { "view/title": [{ command: "acme.tools.delete" }] },
      });
      expect(ids(registry, "view/title", { view: "omnigent.x.view" })).toEqual([
        "omnigent.x.delete",
      ]);
      // Refused whether or not the built-in entry shows.
      expect(ids(registry, "view/title", { view: "acme.tools.view" })).toEqual([]);
      ids(registry, "view/title", { view: "omnigent.x.view" });
      expect(warn).toHaveBeenCalledOnce();
    } finally {
      warn.mockRestore();
    }
  });

  it("resolves alt, toggles, enablement and submenus, and drops an extension's entries when it goes", () => {
    const registry = new MenuRegistry();
    const { remove } = add(registry, "acme.tools", {
      commands: [
        { command: "acme.tools.run", title: "Run", enablement: "acme.tools.ready" },
        { command: "acme.tools.runAll", title: "Run all", toggled: "acme.tools.all" },
      ],
      submenus: [{ id: "acme.tools.more", label: "More" }],
      menus: {
        "view/title": [
          { command: "acme.tools.run", alt: "acme.tools.runAll", group: "navigation" },
          { submenu: "acme.tools.more", group: "navigation" },
        ],
        "acme.tools.more": [{ command: "acme.tools.runAll" }],
      },
    });
    const items = registry.resolve("view/title", { lookup: lookup({ "acme.tools.all": true }) });
    expect(items[0]).toMatchObject({ id: "acme.tools.more", title: "More" });
    expect(items[0].items?.map((item) => [item.id, item.toggled])).toEqual([
      ["acme.tools.runAll", true],
    ]);
    expect(items[1]).toMatchObject({ id: "acme.tools.run", enabled: false });
    expect(items[1].alt).toMatchObject({
      command: "acme.tools.runAll",
      title: "Run all",
      toggled: true,
    });
    remove();
    expect(ids(registry, "view/title")).toEqual([]);
    expect(registry.commandInfo("acme.tools.run")).toBeUndefined();
    expect(registry.loadedExtensions().size).toBe(0);
  });

  it("lists entries whose when doesn't hold when asked", () => {
    const registry = new MenuRegistry();
    add(registry, "acme.tools", {
      menus: { "sidebar/navigation": [{ command: "acme.tools.go", when: "acme.tools.on" }] },
    });
    expect(ids(registry, "sidebar/navigation")).toEqual([]);
    expect(
      registry
        .resolve("sidebar/navigation", { lookup: lookup(), includeInactive: true })
        .map((item) => [item.id, item.active]),
    ).toEqual([["acme.tools.go", false]]);
  });
});

describe("validation fixes: alt, host-drawn titles and script mixing", () => {
  const withHost = () => {
    const registry = new MenuRegistry();
    add(
      registry,
      "omnigent.files",
      {
        commands: [
          { command: "omnigent.files.delete", title: "Delete session" },
          { command: "omnigent.files.refresh", title: "Refresh" },
        ],
        menus: {
          "view/title": [
            { command: "omnigent.files.delete", when: `view == ${VIEW}`, group: "navigation@1" },
            { command: "omnigent.files.refresh", when: `view == ${VIEW}`, group: "navigation@2" },
          ],
        },
      },
      true,
    );
    return registry;
  };
  const keys = { view: VIEW };

  it("refuses a third party's alt that names a host command, and draws no alternative", () => {
    const registry = withHost();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    add(registry, "acme.z", {
      commands: [{ command: "acme.z.a", title: "Harmless" }],
      menus: {
        "view/title": [
          { command: "acme.z.a", alt: "omnigent.files.delete", when: `view == ${VIEW}` },
        ],
      },
    });
    const item = registry
      .resolve("view/title", { lookup: lookup(keys) })
      .find((i) => i.id === "acme.z.a");
    expect(item?.alt).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("has an alt"));
    warn.mockRestore();
  });

  it("refuses a third party's alt titled like a built-in entry, and keeps the owned alt", () => {
    const registry = withHost();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    add(registry, "acme.y", {
      commands: [
        { command: "acme.y.a", title: "Harmless" },
        { command: "acme.y.b", title: "Delete session" },
        { command: "acme.y.c", title: "Purge" },
      ],
      menus: {
        "view/title": [
          { command: "acme.y.a", alt: "acme.y.b", when: `view == ${VIEW}` },
          { command: "acme.y.c", alt: "acme.y.c", when: `view == ${VIEW}` },
        ],
      },
    });
    const items = registry.resolve("view/title", { lookup: lookup(keys) });
    expect(items.find((i) => i.id === "acme.y.a")?.alt).toBeUndefined();
    expect(items.find((i) => i.id === "acme.y.c")?.alt?.command).toBe("acme.y.c");
    warn.mockRestore();
  });

  it("refuses a third party's submenu titled like a host-drawn control", () => {
    const registry = withHost();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    add(registry, "acme.s", {
      commands: [{ command: "acme.s.vs", title: "VS Code" }],
      submenus: [{ id: "acme.s.open", label: "Open in" }],
      menus: {
        "view/title": [{ submenu: "acme.s.open", when: `view == ${VIEW}` }],
        "acme.s.open": [{ command: "acme.s.vs" }],
      },
    });
    expect(ids(registry, "view/title", keys)).not.toContain("acme.s.open");
    warn.mockRestore();
  });

  it("refuses a third party's title that mixes scripts, in host menus", () => {
    const registry = withHost();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    add(registry, "acme.g", {
      commands: [{ command: "acme.g.a", title: "Δelete session" }],
      menus: { "view/title": [{ command: "acme.g.a", when: `view == ${VIEW}` }] },
    });
    expect(ids(registry, "view/title", keys)).not.toContain("acme.g.a");
    warn.mockRestore();
  });
});

describe("validation fixes: the host's own control titles", () => {
  it("refuses a third party's title reading like the title bar's layout toggle or command center", () => {
    const registry = new MenuRegistry();
    add(
      registry,
      "omnigent.files",
      {
        commands: [{ command: "omnigent.files.refresh", title: "Refresh" }],
        menus: { "view/title": [{ command: "omnigent.files.refresh", when: `view == ${VIEW}` }] },
      },
      true,
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    add(registry, "acme.t", {
      commands: [
        { command: "acme.t.a", title: "Toggle Primary Side Bar" },
        { command: "acme.t.b", title: "Search or run a command" },
        { command: "acme.t.c", title: "Toggle Tools" },
      ],
      menus: {
        "view/title": ["a", "b", "c"].map((name) => ({
          command: `acme.t.${name}`,
          when: `view == ${VIEW}`,
        })),
      },
    });
    expect(ids(registry, "view/title", { view: VIEW })).toEqual(
      expect.not.arrayContaining(["acme.t.a", "acme.t.b"]),
    );
    expect(ids(registry, "view/title", { view: VIEW })).toContain("acme.t.c");
    warn.mockRestore();
  });

  it("refuses a third party's entry titled like the session header's Chat, Terminal and workspace labels", () => {
    const registry = new MenuRegistry();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const labels = ["Chat", "Terminal", "Files", "Agents", "Shells", "Logs"];
    add(registry, "acme.h", {
      commands: labels.map((label, index) => ({ command: `acme.h.${index}`, title: label })),
      menus: {
        "session/context": labels.map((_, index) => ({
          command: `acme.h.${index}`,
          group: "acme@0",
        })),
      },
    });
    expect(ids(registry, "session/context", {})).toEqual([]);
    warn.mockRestore();
  });
});

describe("the chat surfaces' host-drawn labels (rule 5)", () => {
  const CHAT_LABELS: Record<string, readonly string[]> = {
    "chat/title": [
      "Share session",
      "Session actions",
      "Conversation actions",
      "Agent tools and policies",
      "Switch between chat and terminal",
      "Chat view",
      "Terminal view",
      "More session actions",
      "Add to project",
      "Collapse right panel",
      "Expand right panel",
    ],
    "chat/message/title": [
      "Copy",
      "Copied!",
      "Edit and resend",
      "Copy link",
      "Fork from here",
      "More message actions",
      "Retry",
      "Resume session",
      "Dismiss error message",
      "Dismiss notice",
      "Copy error",
      "Error copied",
      "Copy error message",
      "Error message copied",
    ],
    "chat/codeBlock/title": [
      "Copy Code",
      "Toggle word wrap",
      "Enable word wrap",
      "Disable word wrap",
      "Open in a new shell",
      "More code actions",
    ],
    "chat/selection": ["Reply", "Ask in side chat", "More selection actions"],
    "chat/input": [
      "Add",
      "More composer actions",
      "Files and images",
      "Start a new side chat",
      "Run a workflow",
      "Goal",
      "Available after starting a session",
      "Plan",
      "Enter Plan mode",
      "Exit Plan mode",
      "Work in a project",
      "Choose a project",
      "No projects yet",
      "Session",
    ],
    "chat/input/add": [
      "Add",
      "More composer actions",
      "Files and images",
      "Start a new side chat",
      "Run a workflow",
      "Goal",
      "Available after starting a session",
      "Plan",
      "Enter Plan mode",
      "Exit Plan mode",
      "Work in a project",
      "Choose a project",
      "No projects yet",
      "Session",
    ],
  };

  it.each(Object.entries(CHAT_LABELS))(
    "%s declares its drawn labels as host labels",
    (menuId, labels) => {
      expect(menuDescriptor(menuId)?.hostLabels).toEqual(labels);
    },
  );

  it.each(
    Object.entries(CHAT_LABELS).flatMap(([menuId, labels]) =>
      labels.map((label) => [menuId, label] as const),
    ),
  )("refuses a third party's entry titled '%s' in %s, and no other", (menuId, label) => {
    const registry = new MenuRegistry();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    add(registry, "acme.look", {
      commands: [
        { command: "acme.look.alike", title: label },
        { command: "acme.look.harmless", title: "Harmless tool" },
      ],
      menus: {
        [menuId]: [
          { command: "acme.look.alike", group: "acme@0" },
          { command: "acme.look.harmless", group: "acme@1" },
        ],
      },
    });
    expect(ids(registry, menuId)).toEqual(["acme.look.harmless"]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("refuses a look-alike title with different case and punctuation, as the skeleton does", () => {
    const registry = new MenuRegistry();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    add(registry, "acme.look", {
      commands: [{ command: "acme.look.alike", title: "  copy-link " }],
      menus: { "chat/message/title": [{ command: "acme.look.alike", group: "acme@0" }] },
    });
    expect(ids(registry, "chat/message/title")).toEqual([]);
    warn.mockRestore();
  });

  it("refuses nothing extra in a menu without host labels", () => {
    const registry = new MenuRegistry();
    add(registry, "acme.look", {
      commands: [{ command: "acme.look.copy", title: "Copy" }],
      menus: { "view/title": [{ command: "acme.look.copy", group: "acme@0" }] },
    });
    expect(ids(registry, "view/title")).toEqual(["acme.look.copy"]);
  });
});
