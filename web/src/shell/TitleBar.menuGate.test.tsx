// The title bar's command buttons under the menus rules (menus plan MN2, "Validation 1 rules"):
// the recovery item draws and opens Settings under a product value that fails closed, and a
// button's command runs only while its entry is still drawn (its settings and `when`) and enabled.
import type * as ExtensionHostModule from "@/vscodeExtensions/extensionHost";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import workbenchManifest from "@/builtinExtensions/omnigent.workbench/package.json";
import { ConfigurationRegistry } from "@/configuration/configurationRegistry";
import { ConfigurationService } from "@/configuration/configurationService";
import { SettingsStore } from "@/configuration/settingsStore";
import { MENU_CUSTOMIZATIONS_SETTING, readMenuCustomizations } from "@/menus/menuCustomizations";
import { MenuRegistry } from "@/menus/menuRegistry";
import {
  mergeProductMenuConfigs,
  parseProductMenus,
  standaloneProductMenus,
} from "@/menus/productMenus";
import { CommandRegistry } from "@/vscodeExtensions/commands";
import { ContextKeyService } from "@/vscodeExtensions/contextKeys";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { useMountRequests } from "@/workbench/mountRequests";
import { OPEN_SETTINGS_COMMAND, registerRecoveryCommands } from "@/workbench/recoveryCommands";
import { type ContributedTitleBarEntry, contributedTitleBarEntries } from "@/workbench/titleBar";
import { TitleBar } from "./TitleBar";

const runtime = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@/vscodeExtensions/extensionHost", async (importOriginal) => ({
  ...(await importOriginal<typeof ExtensionHostModule>()),
  currentExtensionHost: () => runtime.current,
}));

const TOOLS = "acme.tools";
const RUN = "acme.tools.run";
const LEFT = "titleBar/left";

function settings(
  product?: unknown,
  { lock = false, user }: { lock?: boolean; user?: unknown } = {},
): ConfigurationService {
  const service = new ConfigurationService(new ConfigurationRegistry(), new SettingsStore());
  service.addExtension(
    "omnigent.workbench",
    parseContributions("omnigent.workbench", workbenchManifest.contributes, { builtIn: true })
      .contributions.configuration,
    undefined,
    { builtIn: true },
  );
  if (product !== undefined) {
    service.setPolicy(
      "product",
      lock
        ? { locked: { [MENU_CUSTOMIZATIONS_SETTING]: product } }
        : { defaults: { [MENU_CUSTOMIZATIONS_SETTING]: product } },
    );
  }
  if (user !== undefined) service.update(MENU_CUSTOMIZATIONS_SETTING, user);
  return service;
}

/** A window's runtime with the built-in workbench and one third-party command on the left. */
function startRuntime() {
  const menus = new MenuRegistry();
  menus.addExtension(
    "omnigent.workbench",
    parseContributions("omnigent.workbench", workbenchManifest.contributes, { builtIn: true })
      .contributions,
    { builtIn: true },
  );
  menus.addExtension(
    TOOLS,
    parseContributions(TOOLS, {
      commands: [{ command: RUN, title: "Run tools", enablement: "acme.tools.ready" }],
      menus: { [LEFT]: [{ command: RUN }] },
    }).contributions,
  );
  const commands = new CommandRegistry();
  const contextKeys = new ContextKeyService();
  const run = vi.fn();
  const registrations = [registerRecoveryCommands(commands), commands.register(TOOLS, RUN, run)];
  runtime.current = { menus, commands, contextKeys, isCommandEnabled: () => true };
  return {
    menus,
    contextKeys,
    run,
    dispose: () => registrations.forEach((item) => item.dispose()),
  };
}

const entry = (
  command: string,
  region: ContributedTitleBarEntry["region"],
  extensionId: string,
): ContributedTitleBarEntry => ({
  region,
  command,
  builtInItem: undefined,
  title: command === RUN ? "Run tools" : "Open Settings",
  icon: undefined,
  tooltip: undefined,
  when: undefined,
  extensionId,
  active: true,
});

let stop = () => {};
afterEach(() => {
  cleanup();
  standaloneProductMenus.set(null);
  contributedTitleBarEntries.set([]);
  runtime.current = undefined;
  useMountRequests.setState({ request: null });
  stop();
});

function draw() {
  render(
    <MemoryRouter>
      <TitleBar onOpenCommandCenter={vi.fn()} />
    </MemoryRouter>,
  );
}

describe("the recovery item under a product value that fails closed", () => {
  it("still draws in the title bar and opens Settings when clicked", () => {
    const { menus, run, dispose } = startRuntime();
    stop = dispose;
    // A product's value the schema doesn't take: every menu hides its entries but the recovery.
    // The recovery key is not set by hand: a closed product policy shows it in this mount.
    menus.setCustomizations(readMenuCustomizations(settings("not an object", { lock: true })));
    standaloneProductMenus.set(
      mergeProductMenuConfigs([parseProductMenus({ hidden: ["nocolon"] }, "test")]),
    );
    // The title bar draws what the registry keeps: the third party's button is gone, the recovery is not.
    act(() =>
      contributedTitleBarEntries.set([entry(OPEN_SETTINGS_COMMAND, "right", "omnigent.workbench")]),
    );
    draw();
    expect(screen.queryByRole("button", { name: "Run tools" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open Settings" }));
    expect(useMountRequests.getState().request?.action).toBe("openSettings");
    expect(run).not.toHaveBeenCalled();
  });
});

describe("a title bar button's command at its click", () => {
  it("runs nothing while the command is not enabled, and runs once it is", () => {
    const { contextKeys, run, dispose } = startRuntime();
    stop = dispose;
    act(() => contributedTitleBarEntries.set([entry(RUN, "left", TOOLS)]));
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Run tools" }));
    expect(run).not.toHaveBeenCalled();
    contextKeys.setHost("acme.tools.ready", true);
    fireEvent.click(screen.getByRole("button", { name: "Run tools" }));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("runs nothing when the settings hide its entry after it was drawn", () => {
    const { menus, contextKeys, run, dispose } = startRuntime();
    stop = dispose;
    contextKeys.setHost("acme.tools.ready", true);
    act(() => contributedTitleBarEntries.set([entry(RUN, "left", TOOLS)]));
    draw();
    // Hidden without a redraw: the click checks the menus again.
    menus.setCustomizations(
      readMenuCustomizations(settings(undefined, { user: { [LEFT]: { hidden: [RUN] } } })),
    );
    fireEvent.click(screen.getByRole("button", { name: "Run tools" }));
    expect(run).not.toHaveBeenCalled();
  });
});
