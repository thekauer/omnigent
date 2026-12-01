import { describe, expect, it, vi } from "vitest";
import { RailViewRegistry } from "@/shell/railViews";
import { ContextKeyService } from "./contextKeys";
import { parseContributions } from "./contributions";
import { KeybindingService } from "./keybindings";
import { MAX_THIRD_PARTY_INLINE_ITEMS, ViewsService } from "./viewsService";

const VIEW = "acme.view.tools";

function setup() {
  const registry = new RailViewRegistry();
  const contextKeys = new ContextKeyService();
  const executeCommand = vi.fn((_command: string, _args: readonly unknown[]) =>
    Promise.resolve(undefined),
  );
  const keybindings = new KeybindingService({
    contextKeys,
    executeCommand: vi.fn(() => Promise.resolve(undefined)),
    logError: vi.fn(),
    target: new EventTarget() as unknown as Window,
  });
  const views = new ViewsService({
    registry,
    contextKeys,
    executeCommand,
    keybindings,
    showError: vi.fn(),
  });
  const load = (extensionId: string, contributes: unknown, displayName?: string) => {
    const { contributions } = parseContributions(extensionId, contributes);
    keybindings.add(extensionId, contributions.keybindings);
    views.addExtension(extensionId, contributions, displayName ? { displayName } : {});
    views.extensionSettled(extensionId);
  };
  load("acme.view", {
    views: { "omnigent.rightPanel": [{ id: VIEW, name: "Tools" }] },
    commands: [
      { command: "acme.view.a", title: "A" },
      { command: "acme.view.b", title: "B" },
      { command: "acme.view.c", title: "C" },
      { command: "acme.view.alt", title: "A alternately" },
      { command: "acme.view.gated", title: "Gated", enablement: "acme.view.ready" },
    ],
    keybindings: [
      { command: "acme.view.a", key: "ctrl+alt+y" },
      // Holds only under the surface's own key: a key press never sees it.
      { command: "acme.view.b", key: "ctrl+alt+i", when: `view == ${VIEW}` },
    ],
    menus: {
      "view/title": ["a", "b", "c"]
        .map((name, index) => ({
          command: `acme.view.${name}`,
          ...(name === "a" ? { alt: "acme.view.alt" } : {}),
          when: `view == ${VIEW}`,
          group: `navigation@${index}`,
        }))
        .concat([{ command: "acme.view.gated", when: `view == ${VIEW}`, group: "2_more" }]),
    },
  });
  const actions = () => registry.get(VIEW)!.actions;
  return { load, actions, executeCommand, contextKeys, views };
}

describe("view/title menu entries", () => {
  it("draw the view owner's entries inline, uncapped, with keys, alt and enablement", async () => {
    const { actions, executeCommand, contextKeys } = setup();
    expect(actions().map((action) => [action.id, action.group])).toEqual([
      ["acme.view.a", "navigation"],
      ["acme.view.b", "navigation"],
      ["acme.view.c", "navigation"],
      ["acme.view.gated", "overflow"],
    ]);
    const a = actions()[0]!;
    expect(a.keybinding).toEqual(["Ctrl", "Alt", "Y"]);
    expect(actions()[1]!.keybinding).toBeUndefined();
    expect(a.alt!.keybinding).toBeUndefined();
    expect(a.provenance).toBeUndefined();
    await a.alt!.run();
    expect(executeCommand).toHaveBeenLastCalledWith("acme.view.alt", [], {
      extensionId: "acme.view",
    });
    const gated = actions()[3]!;
    expect(gated.enabled).toBe(false);
    await gated.run();
    expect(executeCommand).toHaveBeenCalledTimes(1);
    contextKeys.set("acme.view.ready", true);
    expect(actions()[3]!.enabled).toBeUndefined();
    await actions()[3]!.run();
    expect(executeCommand).toHaveBeenLastCalledWith("acme.view.gated", [], {
      extensionId: "acme.view",
    });
  });

  it("cap a third party's inline buttons in another's view; the rest go to its own \"...\" group with its name", () => {
    const { load, actions } = setup();
    load(
      "other.ext",
      {
        commands: [1, 2, 3].map((index) => ({
          command: `other.ext.c${index}`,
          title: `C${index}`,
        })),
        menus: {
          "view/title": [1, 2, 3].map((index) => ({
            command: `other.ext.c${index}`,
            when: `view == ${VIEW}`,
            group: "navigation",
          })),
        },
      },
      "Other Tools",
    );
    const others = actions().filter((action) => action.id.startsWith("other.ext."));
    expect(others.map((action) => action.group)).toEqual([
      ...Array<string>(MAX_THIRD_PARTY_INLINE_ITEMS).fill("navigation"),
      "overflow",
    ]);
    expect(others.every((action) => action.provenance === "Other Tools")).toBe(true);
    // A name that reads as the host's, or isn't plain text, isn't shown: the id is.
    load(
      "spoof.ext",
      {
        commands: [{ command: "spoof.ext.go", title: "Go" }],
        menus: { "view/title": [{ command: "spoof.ext.go", when: `view == ${VIEW}` }] },
      },
      "Omnigent\u202e",
    );
    expect(actions().find((action) => action.id === "spoof.ext.go")?.provenance).toBe("spoof.ext");
    expect(others[2]!.overflowGroup).toBe("~other.ext");
    // After the owner's own entries, never interleaved.
    expect(actions().findIndex((action) => action.id === "other.ext.c1")).toBeGreaterThan(
      actions().findIndex((action) => action.id === "acme.view.c"),
    );
  });

  it("follow the settings' hiding and order as they change", () => {
    const { actions, views } = setup();
    views.menus.setCustomizations(
      new Map([
        [
          "view/title",
          {
            hidden: [{ pattern: "acme.view.b" }],
            order: new Map([["acme.view.c", [{ group: "navigation@-1" }]]]),
          },
        ],
      ]),
    );
    expect(actions().map((action) => action.id)).toEqual([
      "acme.view.c",
      "acme.view.a",
      "acme.view.gated",
    ]);
  });
});

describe("validation fixes: provenance names", () => {
  it("shows no third party's name that reads as the product's, and the id instead", () => {
    const registry = new RailViewRegistry();
    const contextKeys = new ContextKeyService();
    const keybindings = new KeybindingService({
      contextKeys,
      executeCommand: vi.fn(() => Promise.resolve(undefined)),
      logError: vi.fn(),
      target: new EventTarget() as unknown as Window,
    });
    const views = new ViewsService({
      registry,
      contextKeys,
      executeCommand: vi.fn(() => Promise.resolve(undefined)),
      keybindings,
      showError: vi.fn(),
      brandNames: () => ["Acme Cloud"],
    });
    const { contributions } = parseContributions("acme.tools", {});
    views.addExtension("acme.tools", contributions, { displayName: "Acme Cloud Tools" });
    views.extensionSettled("acme.tools");
    expect(views.displayNameOf("acme.tools")).toBeUndefined();
    const other = parseContributions("acme.other", {}).contributions;
    views.addExtension("acme.other", other, { displayName: "Tools" });
    views.extensionSettled("acme.other");
    expect(views.displayNameOf("acme.other")).toBe("Tools");
  });
});
