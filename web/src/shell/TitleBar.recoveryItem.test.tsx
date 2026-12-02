// The recovery item in the title bar, with the real `omnigent.workbench` manifest through the
// views service (not a hand-made entry): it draws only while a product's menu value fails closed,
// and its click opens Settings for the mount that runs it.
import type * as ExtensionHostModule from "@/vscodeExtensions/extensionHost";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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
import { MENU_RECOVERY_CONTEXT_KEY, OPEN_SETTINGS_COMMAND } from "@/workbench/recoveryCommands";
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

/** A product value the schema doesn't take: every menu hides its entries but the recovery. */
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

describe("the recovery item in the title bar, from the real manifest", () => {
  it("is absent in stock", async () => {
    const h = await started();
    expect(h.runtime.contextKeys.lookup()(MENU_RECOVERY_CONTEXT_KEY)).toBeFalsy();
    // Published, but inactive: its `when` doesn't hold in stock.
    const published = contributedTitleBarEntries
      .getSnapshot()
      .filter((entry) => entry.command === OPEN_SETTINGS_COMMAND);
    expect(published.every((entry) => !entry.active)).toBe(true);
    draw();
    expect(screen.queryByRole("button", { name: "Open Settings" })).toBeNull();
  });

  it("draws under a product value that fails closed, and clicking it opens Settings", async () => {
    const h = await started();
    act(() => failClosed());
    expect(h.runtime.contextKeys.lookup()(MENU_RECOVERY_CONTEXT_KEY)).toBe(true);
    draw();
    const button = screen.getByRole("button", { name: "Open Settings" });
    expect(button.getAttribute("data-titlebar-command")).toBe(OPEN_SETTINGS_COMMAND);
    fireEvent.click(button);
    const request = useMountRequests.getState().request;
    expect(request?.action).toBe("openSettings");
  });

  it("goes away when the product value is fixed again", async () => {
    const h = await started();
    act(() => failClosed());
    act(() => configurationService.setPolicy("product", null));
    expect(h.runtime.contextKeys.lookup()(MENU_RECOVERY_CONTEXT_KEY)).toBeFalsy();
    draw();
    expect(screen.queryByRole("button", { name: "Open Settings" })).toBeNull();
  });

  it("draws under a product's menus policy that closes the menus, with the window's key unset", async () => {
    const h = await started();
    // A malformed `hidden` entry closes every menu (`closed`); no setting, so the key stays unset.
    const product = mergeProductMenuConfigs([parseProductMenus({ hidden: ["nocolon"] }, "test")]);
    act(() => standaloneProductMenus.set(product));
    expect(h.runtime.contextKeys.lookup()(MENU_RECOVERY_CONTEXT_KEY)).toBeFalsy();
    const published = contributedTitleBarEntries
      .getSnapshot()
      .filter((entry) => entry.command === OPEN_SETTINGS_COMMAND);
    expect(published.some((entry) => entry.active)).toBe(true);
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Open Settings" }));
    expect(useMountRequests.getState().request?.action).toBe("openSettings");
  });
});
