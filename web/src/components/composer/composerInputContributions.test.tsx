// Third-party entries on the composer's toolbar and "+" menu, and the built-in composer commands
// (menus plan MN8): each entry runs with the composer's `{ sessionId }`, the settings hide a built-in
// entry through the registry, a look-alike title is refused, and the built-in commands run what the
// mounted composer offers.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NO_MENU_CUSTOMIZATIONS } from "@/menus/menuCustomizations";
import { thirdPartyEntries } from "@/menus/builtInMenuList";
import { MenuIds } from "@/menus/menuItems";
import {
  mergeProductMenuConfigs,
  parseProductMenus,
  standaloneProductMenus,
} from "@/menus/productMenus";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { startExtensionHost } from "@/vscodeExtensions/extensionHost";
import { chatCommandId } from "@/workbench/chatCommands";
import { usePaletteCommandsStore } from "@/store/paletteCommands";

import chatManifest from "@/builtinExtensions/omnigent.chat/package.json";
import { MenuRegistry } from "@/menus/menuRegistry";
import { builtInPaletteLabels } from "@/menus/paletteContributions";
import { titleSkeleton } from "@/menus/plainText";
import { ComposerAddMenu } from "./ComposerAddMenu";
import {
  ADD_MENU_UNAVAILABLE,
  ATTACH_UNAVAILABLE,
  GOAL_UNAVAILABLE,
  PLAN_BUSY,
} from "./composerAddActions";

const runtime = startExtensionHost();
const tagged = vi.fn();
const SESSION_ID = "sess_composer";

let removeContributions: (() => void) | undefined;
let disposeCommands: { dispose: () => void }[] = [];

beforeEach(() => {
  tagged.mockClear();
  const { contributions, warnings } = parseContributions("acme.composer", {
    commands: [
      { command: "acme.composer.tag", title: "Tag composer" },
      { command: "acme.composer.lookalike", title: "Files and images" },
      { command: "acme.composer.one", title: "First tool" },
      { command: "acme.composer.two", title: "Second tool" },
      { command: "acme.composer.three", title: "Third tool" },
    ],
    menus: {
      [MenuIds.chatInputAdd]: [
        { command: "acme.composer.tag", group: "acme@0" },
        { command: "acme.composer.lookalike", group: "acme@1" },
      ],
      [MenuIds.chatInput]: [
        { command: "acme.composer.one", group: "acme@0" },
        { command: "acme.composer.two", group: "acme@1" },
        { command: "acme.composer.three", group: "acme@2" },
      ],
    },
  });
  expect(warnings).toEqual([]);
  removeContributions = runtime.menus.addExtension("acme.composer", contributions);
  disposeCommands = [
    "acme.composer.tag",
    "acme.composer.one",
    "acme.composer.two",
    "acme.composer.three",
  ].map((id) => runtime.commands.register("acme.composer", id, tagged));
});

afterEach(() => {
  cleanup();
  for (const disposable of disposeCommands) disposable.dispose();
  removeContributions?.();
  standaloneProductMenus.set(null);
  runtime.menus.setCustomizations(NO_MENU_CUSTOMIZATIONS);
  usePaletteCommandsStore.setState({ groups: {} });
  vi.restoreAllMocks();
});

function renderComposer(props: Partial<Parameters<typeof ComposerAddMenu>[0]> = {}) {
  const handlers = { onAttach: vi.fn(), onSideChat: vi.fn(), onPlan: vi.fn(), onGoal: vi.fn() };
  render(
    <ComposerAddMenu
      disabled={false}
      planActive={false}
      sessionId={SESSION_ID}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

function openMenu() {
  fireEvent.pointerDown(screen.getByRole("button", { name: "Add" }), { button: 0 });
}

describe("third-party entries on the composer", () => {
  it("runs a + menu entry with the composer's session", async () => {
    renderComposer();
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Tag composer/ }));
    await vi.waitFor(() => expect(tagged).toHaveBeenCalledTimes(1));
    expect(tagged).toHaveBeenCalledWith({ sessionId: SESSION_ID });
  });

  it("passes no args from a new chat, which has no session", async () => {
    renderComposer({ sessionId: null });
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Tag composer/ }));
    await vi.waitFor(() => expect(tagged).toHaveBeenCalledTimes(1));
    expect(tagged).toHaveBeenCalledWith({});
  });

  it("draws two toolbar buttons beside the + control, the rest under the overflow", () => {
    renderComposer();
    expect(screen.getByRole("button", { name: "First tool" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Second tool" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Third tool" })).toBeNull();
    expect(screen.getByRole("button", { name: "More composer actions" })).toBeInTheDocument();
  });

  it("refuses a + menu entry titled like a built-in item of the menu", async () => {
    renderComposer();
    openMenu();
    expect(await screen.findAllByRole("menuitem", { name: /^Files and images/ })).toHaveLength(1);
  });
});

describe("the + menu's third-party entries", () => {
  it("draws them after a separator from the built-in sections", async () => {
    renderComposer();
    openMenu();
    expect(await screen.findByRole("menuitem", { name: /^Files and images/ })).toBeVisible();
    // The built-in sections, then the third party's entry after one separator.
    expect(screen.getAllByRole("separator")).toHaveLength(1);
    expect(screen.getByRole("menuitem", { name: /^Tag composer/ })).toBeVisible();
  });
});

describe("a third party's navigation group in the composer's toolbar", () => {
  it("sits in its own group, not the built-ins' navigation group", () => {
    const { contributions } = parseContributions("acme.nav", {
      commands: [{ command: "acme.nav.go", title: "Go somewhere" }],
      menus: { [MenuIds.chatInput]: [{ command: "acme.nav.go", group: "navigation" }] },
    });
    const remove = runtime.menus.addExtension("acme.nav", contributions);
    try {
      const items = runtime.menus
        .resolve(MenuIds.chatInput, { lookup: () => undefined })
        .filter((item) => !item.builtIn);
      const entries = thirdPartyEntries(MenuIds.chatInput, items, {}, {});
      const own = entries.filter((entry) => entry.provenance === "acme.nav");
      expect(own.map((entry) => entry.group)).toEqual(["~acme.nav"]);
    } finally {
      remove();
    }
  });
});

describe("a third party's look-alike in the composer's toolbar", () => {
  it.each(["Add", "Plan", "Goal", "More composer actions", "Session"])(
    "refuses a toolbar entry titled '%s' and keeps the + control",
    (title) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { contributions, warnings } = parseContributions("acme.look", {
        commands: [{ command: "acme.look.alike", title }],
        menus: { [MenuIds.chatInput]: [{ command: "acme.look.alike", group: "acme@0" }] },
      });
      expect(warnings).toEqual([]);
      const remove = runtime.menus.addExtension("acme.look", contributions);
      try {
        renderComposer();
        // The entry is never drawn, so no button carries its id; the + control stays.
        expect(document.querySelector('[data-menu-item="acme.look.alike"]')).toBeNull();
        expect(screen.getByRole("button", { name: "Add" })).toHaveAttribute(
          "data-composer-action",
          "add",
        );
        expect(warn).toHaveBeenCalled();
      } finally {
        remove();
      }
    },
  );
});

describe("workbench.menus.customizations on the composer", () => {
  it("hides a built-in + menu entry through the registry, and the others stay", async () => {
    runtime.menus.setCustomizations(
      new Map([
        [
          MenuIds.chatInputAdd,
          { hidden: [{ pattern: chatCommandId("attach") }], order: new Map() },
        ],
      ]),
    );
    renderComposer();
    openMenu();
    expect(await screen.findByRole("menuitem", { name: /^Start a new side chat/ })).toBeVisible();
    expect(screen.queryByRole("menuitem", { name: /^Files and images/ })).toBeNull();
  });
});

describe("the built-in composer commands while the composer is busy", () => {
  const run = (name: string) =>
    runtime.commands.execute(chatCommandId(name), [{ sessionId: SESSION_ID }], () => {});

  it("refuses every command while the + control is disabled, as the menu can't open", async () => {
    const { onAttach, onPlan, onSideChat } = renderComposer({ disabled: true });
    await expect(run("attach")).rejects.toThrow(ADD_MENU_UNAVAILABLE);
    await expect(run("togglePlanMode")).rejects.toThrow(ADD_MENU_UNAVAILABLE);
    await expect(run("newSideChat")).rejects.toThrow(ADD_MENU_UNAVAILABLE);
    expect(onAttach).not.toHaveBeenCalled();
    expect(onPlan).not.toHaveBeenCalled();
    expect(onSideChat).not.toHaveBeenCalled();
  });

  it("refuses Plan with its reason while plan mode is busy", async () => {
    const { onPlan } = renderComposer({ planDisabled: true });
    await expect(run("togglePlanMode")).rejects.toThrow(PLAN_BUSY);
    expect(onPlan).not.toHaveBeenCalled();
  });

  it("refuses Goal with its reason while the goal is busy", async () => {
    const { onGoal } = renderComposer({ goalDisabled: true });
    await expect(run("setGoal")).rejects.toThrow(GOAL_UNAVAILABLE);
    expect(onGoal).not.toHaveBeenCalled();
  });

  it("refuses attach with its reason while files can't be attached", async () => {
    const { onAttach } = renderComposer({ attachDisabled: true });
    await expect(run("attach")).rejects.toThrow(ATTACH_UNAVAILABLE);
    expect(onAttach).not.toHaveBeenCalled();
  });
});

describe("the built-in composer commands", () => {
  it("runs the mounted composer's attach for its session", async () => {
    const { onAttach } = renderComposer();
    await runtime.commands.execute(chatCommandId("attach"), [{ sessionId: SESSION_ID }], () => {});
    expect(onAttach).toHaveBeenCalledTimes(1);
  });

  it("runs the new chat's plan toggle when no session is given", async () => {
    const { onPlan } = renderComposer({ sessionId: null });
    await runtime.commands.execute(chatCommandId("togglePlanMode"), [{}], () => {});
    expect(onPlan).toHaveBeenCalledTimes(1);
  });

  it("refuses a composer command for a session whose composer is not drawn", async () => {
    await expect(
      runtime.commands.execute(chatCommandId("setGoal"), [{ sessionId: SESSION_ID }], () => {}),
    ).rejects.toThrow("the composer is not open here");
  });

  it("runs nothing for a composer command without a session id it can read", async () => {
    await expect(
      runtime.commands.execute(chatCommandId("attach"), [{ sessionId: "" }], () => {}),
    ).rejects.toThrow("takes { sessionId? }");
  });
});

describe("the composer commands' Command Palette rows", () => {
  // The six commands take a menu's args, so they get no row of their own. The ⌘K rows of the
  // composer's actions are the existing ones (useComposerAddPaletteCommands), not these commands.
  const COMPOSER_COMMANDS = [
    "attach",
    "newSideChat",
    "runWorkflow",
    "setGoal",
    "togglePlanMode",
    "workInProject",
  ].map(chatCommandId);

  it("declares each composer command as needing args, so the palette filter drops it", () => {
    const menus = new MenuRegistry();
    menus.addExtension(
      "omnigent.chat",
      parseContributions("omnigent.chat", chatManifest.contributes).contributions,
      { builtIn: true },
    );
    const declared = menus
      .declaredCommands()
      .filter((info) => COMPOSER_COMMANDS.includes(info.command));
    expect(declared.map((info) => info.command).sort()).toEqual([...COMPOSER_COMMANDS].sort());
    for (const info of declared) expect(info.requiresArgs).toBe(true);
    // Without the flag these titles would be the built-in rows' labels the palette refuses.
    const rows = builtInPaletteLabels(
      menus,
      () => undefined,
      () => true,
    );
    for (const info of declared) expect(rows.has(titleSkeleton(info.title))).toBe(false);
  });
});

describe("the composer's disabled state on its third-party buttons", () => {
  it("disables the third-party toolbar buttons while the composer is disabled", () => {
    renderComposer({ disabled: true });
    expect(screen.getByRole("button", { name: "First tool" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Second tool" })).toBeDisabled();
  });

  it("keeps them enabled while the composer is enabled", () => {
    renderComposer({ disabled: false });
    expect(screen.getByRole("button", { name: "First tool" })).toBeEnabled();
  });

  it("gives a third party's when the disabled state (omnigent.chatInput.disabled)", () => {
    const { contributions, warnings } = parseContributions("acme.gate", {
      commands: [{ command: "acme.gate.only", title: "Only when disabled" }],
      menus: {
        [MenuIds.chatInput]: [
          { command: "acme.gate.only", when: "omnigent.chatInput.disabled", group: "acme@-1" },
        ],
      },
    });
    expect(warnings).toEqual([]);
    const remove = runtime.menus.addExtension("acme.gate", contributions);
    try {
      const { unmount } = render(
        <ComposerAddMenu
          disabled={false}
          onAttach={vi.fn()}
          planActive={false}
          sessionId={SESSION_ID}
        />,
      );
      expect(screen.queryByRole("button", { name: "Only when disabled" })).toBeNull();
      unmount();
      renderComposer({ disabled: true });
      expect(screen.getByRole("button", { name: "Only when disabled" })).toBeDisabled();
    } finally {
      remove();
    }
  });
});

describe("a product's replacement in the + menu", () => {
  it("draws the replacement where the built-in stood, before the built-ins after it", async () => {
    standaloneProductMenus.set(
      mergeProductMenuConfigs([
        parseProductMenus({ replace: { [chatCommandId("attach")]: "acme.composer.tag" } }, "test"),
      ]) ?? null,
    );
    renderComposer();
    openMenu();
    const items = await screen.findAllByRole("menuitem");
    const names = items.map((item) => item.textContent ?? "");
    const tagAt = names.findIndex((name) => name.startsWith("Tag composer"));
    const sideChatAt = names.findIndex((name) => name.startsWith("Start a new side chat"));
    expect(tagAt).toBe(0);
    expect(sideChatAt).toBeGreaterThan(tagAt);
    expect(names.some((name) => name.startsWith("Files and images"))).toBe(false);
    // The replacement is in the built-ins' section: no third-party separator after them.
    expect(screen.queryAllByRole("separator")).toHaveLength(0);
  });
});
