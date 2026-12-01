import { describe, expect, it, vi } from "vitest";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { MenuRegistry } from "./menuRegistry";
import { frozenArgs, menuEntryCommand, runMenuEntry } from "./menuRunner";

const VIEW = "acme.tools.view";

function registry(): MenuRegistry {
  const menus = new MenuRegistry();
  const { contributions } = parseContributions("acme.tools", {
    commands: [
      { command: "acme.tools.run", title: "Run" },
      { command: "acme.tools.runAlt", title: "Run alternately" },
      { command: "acme.tools.gated", title: "Gated", enablement: "acme.tools.ready" },
      { command: "acme.tools.byName", title: "By name" },
    ],
    submenus: [{ id: "acme.tools.sort", label: "Sort" }],
    menus: {
      "view/title": [
        {
          command: "acme.tools.run",
          alt: "acme.tools.runAlt",
          when: `view == ${VIEW}`,
          group: "navigation@1",
        },
        { command: "acme.tools.gated", when: `view == ${VIEW}`, group: "1_more" },
        { submenu: "acme.tools.sort", when: `view == ${VIEW}`, group: "navigation@2" },
      ],
      "acme.tools.sort": [{ command: "acme.tools.byName" }],
    },
  });
  menus.addExtension("acme.tools", contributions);
  return menus;
}

const context = (keys: Record<string, unknown>) => ({ lookup: (key: string) => keys[key] });

describe("menu entry runner", () => {
  it("runs the entry's command for its extension with a frozen copy of the menu's args", async () => {
    const execute = vi.fn((_command: string, _args: readonly unknown[]) => Promise.resolve());
    const args = { sessionId: "conv_a", nested: { ids: ["x"] } };
    const ran = await runMenuEntry(
      registry(),
      { menuId: "view/title", path: ["acme.tools.run"] },
      context({ view: VIEW }),
      args,
      execute,
    );
    expect(ran).toBe(true);
    expect(execute).toHaveBeenCalledWith("acme.tools.run", [args], { extensionId: "acme.tools" });
    const passed = execute.mock.calls[0]![1][0] as typeof args;
    expect(passed).not.toBe(args);
    expect(Object.isFrozen(passed) && Object.isFrozen(passed.nested.ids)).toBe(true);
  });

  it("passes no arguments when the menu has none", async () => {
    const execute = vi.fn(() => Promise.resolve());
    await runMenuEntry(
      registry(),
      { menuId: "view/title", path: ["acme.tools.run"] },
      context({ view: VIEW }),
      undefined,
      execute,
    );
    expect(execute).toHaveBeenCalledWith("acme.tools.run", [], { extensionId: "acme.tools" });
  });

  it("runs the alt with Alt held, and a submenu's entry by its path", () => {
    const menus = registry();
    expect(
      menuEntryCommand(
        menus,
        { menuId: "view/title", path: ["acme.tools.run"], alt: true },
        context({ view: VIEW }),
      ),
    ).toEqual({ command: "acme.tools.runAlt", extensionId: "acme.tools" });
    expect(
      menuEntryCommand(
        menus,
        { menuId: "view/title", path: ["acme.tools.sort", "acme.tools.byName"] },
        context({ view: VIEW }),
      ),
    ).toEqual({ command: "acme.tools.byName", extensionId: "acme.tools" });
  });

  it("runs nothing for an entry gone, an alt it lacks, or a command not enabled at the click", async () => {
    const menus = registry();
    const execute = vi.fn(() => Promise.resolve());
    const run = (path: string[], keys: Record<string, unknown>, alt = false) =>
      runMenuEntry(menus, { menuId: "view/title", path, alt }, context(keys), undefined, execute);
    expect(await run(["acme.tools.run"], { view: "other.view" })).toBe(false);
    expect(await run(["acme.tools.gated"], { view: VIEW }, true)).toBe(false);
    expect(await run(["acme.tools.gated"], { view: VIEW })).toBe(false);
    expect(await run(["acme.tools.sort"], { view: VIEW })).toBe(false);
    expect(execute).not.toHaveBeenCalled();
    expect(await run(["acme.tools.gated"], { view: VIEW, "acme.tools.ready": true })).toBe(true);
    expect(execute).toHaveBeenCalledOnce();
  });

  it("refuses args that aren't plain JSON", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => frozenArgs(cyclic)).toThrow(/plain JSON/);
    expect(frozenArgs({ run: () => undefined })).toEqual({});
  });
});

describe("validation fixes: alt entries re-checked at the click", () => {
  it("runs no alt a third party doesn't own, or whose title is refused", () => {
    const menus = new MenuRegistry();
    const add = (id: string, contributes: unknown, builtIn = false) =>
      menus.addExtension(id, parseContributions(id, contributes, { builtIn }).contributions, {
        builtIn,
      });
    add(
      "omnigent.files",
      {
        commands: [{ command: "omnigent.files.delete", title: "Delete session" }],
        menus: { "view/title": [{ command: "omnigent.files.delete", group: "navigation@1" }] },
      },
      true,
    );
    add("acme.z", {
      commands: [
        { command: "acme.z.a", title: "Harmless" },
        { command: "acme.z.b", title: "Delete session" },
      ],
      menus: {
        "view/title": [
          { command: "acme.z.a", alt: "omnigent.files.delete" },
          { command: "acme.z.a", alt: "acme.z.b" },
        ],
      },
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const alt = menuEntryCommand(
      menus,
      { menuId: "view/title", path: ["acme.z.a"], alt: true },
      {
        lookup: () => undefined,
      },
    );
    expect(alt).toEqual({ refused: "the entry has no alternative command" });
    const plain = menuEntryCommand(
      menus,
      { menuId: "view/title", path: ["acme.z.a"] },
      {
        lookup: () => undefined,
      },
    );
    expect(plain).toEqual({ command: "acme.z.a", extensionId: "acme.z" });
  });
});
