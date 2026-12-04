// The title bar under a product's menu value that fails closed, with the real `omnigent.workbench`
// manifest through the views service (not a hand-made entry): it draws no Settings item of its
// own (Settings stays reachable through its shortcut and ⌘K), in stock or when the menus close.
import type * as ExtensionHostModule from "@/vscodeExtensions/extensionHost";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { configurationService } from "@/configuration/configurationService";
import { MENU_CUSTOMIZATIONS_SETTING } from "@/menus/menuCustomizations";
import {
  mergeProductMenuConfigs,
  parseProductMenus,
  standaloneProductMenus,
} from "@/menus/productMenus";
import { startBuiltIns, type BuiltInHarness } from "@/test/builtInExtensions";
import { contributedTitleBarEntries } from "@/workbench/titleBar";
import { OPEN_SETTINGS_COMMAND } from "@/workbench/shellCommands";
import { useMountRequests } from "@/workbench/mountRequests";
import { TitleBar } from "./TitleBar";

const runtime = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@/vscodeExtensions/extensionHost", async (importOriginal) => ({
  ...(await importOriginal<typeof ExtensionHostModule>()),
  currentExtensionHost: () => runtime.current,
}));

let harness: BuiltInHarness | undefined;

afterEach(async () => {
  cleanup();
  configurationService.setPolicy("product", null);
  standaloneProductMenus.set(null);
  useMountRequests.setState({ request: null });
  runtime.current = undefined;
  await harness?.dispose();
  harness = undefined;
  contributedTitleBarEntries.set([]);
});

async function started(): Promise<BuiltInHarness> {
  harness = await startBuiltIns();
  runtime.current = harness.runtime;
  return harness;
}

/** A product value the schema doesn't take: every menu hides its entries. */
function failClosed(): void {
  configurationService.setPolicy("product", {
    locked: { [MENU_CUSTOMIZATIONS_SETTING]: "not an object" },
  });
}

function draw() {
  render(
    <MemoryRouter>
      <TitleBar onOpenCommandCenter={vi.fn()} />
    </MemoryRouter>,
  );
}

/** The title bar entries the views service publishes for Settings. */
function settingsEntries() {
  return contributedTitleBarEntries
    .getSnapshot()
    .filter((entry) => entry.command === OPEN_SETTINGS_COMMAND);
}

describe("the title bar with the real workbench manifest", () => {
  it("publishes no Settings item in stock", async () => {
    const h = await started();
    expect(h.runtime.contextKeys.lookup()("omnigent.menus.recovery")).toBeUndefined();
    expect(settingsEntries()).toEqual([]);
    draw();
    expect(screen.queryByRole("button", { name: "Open Settings" })).toBeNull();
  });

  it("draws no Settings item under a product value that fails closed", async () => {
    const h = await started();
    act(() => failClosed());
    expect(h.runtime.contextKeys.lookup()("omnigent.menus.recovery")).toBeUndefined();
    expect(settingsEntries()).toEqual([]);
    draw();
    expect(screen.queryByRole("button", { name: "Open Settings" })).toBeNull();
  });

  it("draws no Settings item under a menus policy that closes every menu", async () => {
    await started();
    // A malformed `hidden` entry closes every menu (`closed`).
    const product = mergeProductMenuConfigs([parseProductMenus({ hidden: ["nocolon"] }, "test")]);
    act(() => standaloneProductMenus.set(product));
    expect(settingsEntries()).toEqual([]);
    draw();
    expect(screen.queryByRole("button", { name: "Open Settings" })).toBeNull();
  });

  it("still opens Settings through the built-in command when the menus fail closed", async () => {
    const h = await started();
    act(() => failClosed());
    await act(() => h.runtime.commands.execute(OPEN_SETTINGS_COMMAND, [], () => {}));
    expect(useMountRequests.getState().request?.action).toBe("openSettings");
  });
});
