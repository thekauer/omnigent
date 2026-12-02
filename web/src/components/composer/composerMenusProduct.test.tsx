// The composer's "+" menu under each mount's product menus policy (menus plan MN8):
// `hidden`, `hiddenCommands`, `replace` in place, `contributions` deny and `lock`, the ⌘K rows
// that follow `hiddenCommands`, and two mounts with two policies drawing their own menus.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CapabilitiesProvider } from "@/lib/CapabilitiesContext";
import { FALLBACK_SERVER_INFO } from "@/lib/capabilities";
import { MenuIds } from "@/menus/menuItems";
import type { MenuCustomizations, MenuIdRule } from "@/menus/menuCustomizations";
import type { ProductMenusConfig } from "@/menus/productMenus";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { startExtensionHost } from "@/vscodeExtensions/extensionHost";
import { chatCommandId } from "@/workbench/chatCommands";
import {
  activateWorkbenchScope,
  createWorkbenchScope,
  standaloneWorkbenchScope,
  WorkbenchScopeProvider,
} from "@/workbench/workbenchScope";
import { usePaletteCommandsStore, type PaletteCommand } from "@/store/paletteCommands";

import { ComposerAddMenu } from "./ComposerAddMenu";
import { ADD_MENU_UNAVAILABLE } from "./composerAddActions";

const runtime = startExtensionHost();
const SESSION_ID = "sess_product";
const TOOLS = "acme.composer";
const TAG = "acme.composer.tag";
const RULE = (pattern: string): MenuIdRule => ({ pattern }) as MenuIdRule;

let removeContributions: (() => void) | undefined;
let disposeCommands: { dispose: () => void }[] = [];

beforeEach(() => {
  const { contributions, warnings } = parseContributions(TOOLS, {
    commands: [{ command: TAG, title: "Tag composer" }],
    menus: { [MenuIds.chatInputAdd]: [{ command: TAG, group: "acme@0" }] },
  });
  expect(warnings).toEqual([]);
  removeContributions = runtime.menus.addExtension(TOOLS, contributions);
  disposeCommands = [runtime.commands.register(TOOLS, TAG, vi.fn())];
});

afterEach(() => {
  cleanup();
  for (const disposable of disposeCommands) disposable.dispose();
  removeContributions?.();
  runtime.menus.setCustomizations(new Map());
  activateWorkbenchScope(standaloneWorkbenchScope);
  usePaletteCommandsStore.setState({ groups: {} });
  vi.restoreAllMocks();
});

/** Draws a composer in its own mount under `product`; returns its container for queries. */
function renderComposer(product: ProductMenusConfig, props: { quickPick?: boolean } = {}) {
  const scope = createWorkbenchScope(`/composer-${Math.random()}`, "composer");
  scope.productMenus.set(product);
  // A mount's commands and product policy run while it is the active one.
  activateWorkbenchScope(scope);
  const view = render(
    <CapabilitiesProvider
      info={{
        ...FALLBACK_SERVER_INFO,
        features: { quick_pick_palette: props.quickPick === true },
      }}
    >
      <WorkbenchScopeProvider scope={scope}>
        <ComposerAddMenu
          disabled={false}
          planActive={false}
          sessionId={SESSION_ID}
          onAttach={vi.fn()}
          onSideChat={vi.fn()}
          onPlan={vi.fn()}
          onGoal={vi.fn()}
          paletteSource="composer:product"
        />
      </WorkbenchScopeProvider>
    </CapabilitiesProvider>,
  );
  return { ...view, scope, add: within(view.container).getByRole("button", { name: "Add" }) };
}

function openAddMenu(add: HTMLElement) {
  fireEvent.pointerDown(add, { button: 0 });
}

const menuItemNames = () => screen.queryAllByRole("menuitem").map((item) => item.textContent ?? "");
const hasItem = (name: RegExp) => menuItemNames().some((text) => name.test(text));

const commands = (): PaletteCommand[] =>
  Object.values(usePaletteCommandsStore.getState().groups).flatMap((group) => group.commands);

describe("the + menu under a product policy", () => {
  it("draws every built-in item without a policy", () => {
    const view = renderComposer({});
    openAddMenu(view.add);
    expect(hasItem(/^Files and images/)).toBe(true);
    expect(hasItem(/^Set goal|^Goal/)).toBe(true);
    expect(hasItem(/^Tag composer/)).toBe(true);
  });

  it("hides one built-in item through `hidden`, and the others stay", () => {
    const view = renderComposer({ hidden: [`chat/input/add:${chatCommandId("attach")}`] });
    openAddMenu(view.add);
    expect(hasItem(/^Files and images/)).toBe(false);
    expect(hasItem(/^Tag composer/)).toBe(true);
  });

  it("replaces a built-in item in place with the product's command", () => {
    const view = renderComposer({ replace: { [chatCommandId("attach")]: TAG } });
    openAddMenu(view.add);
    expect(hasItem(/^Files and images/)).toBe(false);
    expect(hasItem(/^Tag composer/)).toBe(true);
  });

  it("denies a third party's entries the product's contributions name", () => {
    const view = renderComposer({ contributions: { [MenuIds.chatInputAdd]: { deny: [TOOLS] } } });
    openAddMenu(view.add);
    expect(hasItem(/^Tag composer/)).toBe(false);
    expect(hasItem(/^Files and images/)).toBe(true);
  });

  it("keeps a menu the product locks from the user's hiding", () => {
    const userHides: MenuCustomizations = new Map([
      [MenuIds.chatInputAdd, { hidden: [RULE(chatCommandId("attach"))], order: new Map() }],
    ]);
    // The product's lock reads no user value: the user's hide stays out of the locked mount.
    runtime.menus.setCustomizations(userHides, new Map());
    const unlocked = renderComposer({});
    openAddMenu(unlocked.add);
    expect(hasItem(/^Files and images/)).toBe(false);
    cleanup();
    const locked = renderComposer({ lock: [MenuIds.chatInputAdd] });
    openAddMenu(locked.add);
    expect(hasItem(/^Files and images/)).toBe(true);
  });
});

describe("the built-in composer commands under a product policy", () => {
  const run = (name: string) =>
    runtime.commands.execute(chatCommandId(name), [{ sessionId: SESSION_ID }], () => {});

  it("refuses a command the product hides, and the menu omits its item", () => {
    const view = renderComposer({ hiddenCommands: [chatCommandId("setGoal")] });
    openAddMenu(view.add);
    expect(hasItem(/^Set goal|^Goal/)).toBe(false);
    expect(hasItem(/^Files and images/)).toBe(true);
    return expect(run("setGoal")).rejects.toThrow("is hidden by the product");
  });

  it("does not run the handler of a hidden command", async () => {
    const onGoal = vi.fn();
    const scope = createWorkbenchScope(`/hidden-${Math.random()}`, "hidden");
    scope.productMenus.set({ hiddenCommands: [chatCommandId("setGoal")] });
    activateWorkbenchScope(scope);
    render(
      <WorkbenchScopeProvider scope={scope}>
        <ComposerAddMenu
          disabled={false}
          planActive={false}
          sessionId={SESSION_ID}
          onAttach={vi.fn()}
          onGoal={onGoal}
          onPlan={vi.fn()}
        />
      </WorkbenchScopeProvider>,
    );
    await expect(run("setGoal")).rejects.toThrow();
    expect(onGoal).not.toHaveBeenCalled();
  });

  it("drops a hidden command's ⌘K row and keeps the others", () => {
    renderComposer({ hiddenCommands: [chatCommandId("setGoal")] }, { quickPick: true });
    const labels = commands().map((command) => command.label);
    expect(labels).not.toContain("Set goal…");
    expect(labels).toContain("Attach files and images…");
  });

  it("lists every ⌘K row without a policy", () => {
    renderComposer({}, { quickPick: true });
    expect(commands().map((command) => command.label)).toContain("Set goal…");
  });

  it("refuses with the menu's message when the + control is disabled", async () => {
    const scope = createWorkbenchScope(`/disabled-${Math.random()}`, "disabled");
    activateWorkbenchScope(scope);
    render(
      <WorkbenchScopeProvider scope={scope}>
        <ComposerAddMenu
          disabled
          planActive={false}
          sessionId={SESSION_ID}
          onAttach={vi.fn()}
          onPlan={vi.fn()}
        />
      </WorkbenchScopeProvider>,
    );
    await expect(run("attach")).rejects.toThrow(ADD_MENU_UNAVAILABLE);
  });
});

describe("two mounts with two policies", () => {
  it("hides an item in the mount whose policy hides it, and keeps it in the other", () => {
    const hiding = renderComposer({ hidden: [`chat/input/add:${chatCommandId("attach")}`] });
    openAddMenu(hiding.add);
    expect(hasItem(/^Files and images/)).toBe(false);
    hiding.unmount();
    const keeping = renderComposer({});
    openAddMenu(keeping.add);
    expect(hasItem(/^Files and images/)).toBe(true);
  });
});
