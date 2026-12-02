// Two mounts' title bars under their own product menus policies (menus plan, "Product control"):
// a button one mount's policy hides is drawn only in the other, and a click runs it only where it
// is drawn.
import type * as ExtensionHostModule from "@/vscodeExtensions/extensionHost";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MenuRegistry } from "@/menus/menuRegistry";
import { CommandRegistry } from "@/vscodeExtensions/commands";
import { ContextKeyService } from "@/vscodeExtensions/contextKeys";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { createWorkbenchScope, WorkbenchScopeProvider } from "@/workbench/workbenchScope";
import { type ContributedTitleBarEntry, contributedTitleBarEntries } from "@/workbench/titleBar";
import { TitleBar } from "./TitleBar";

const runtime = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@/vscodeExtensions/extensionHost", async (importOriginal) => ({
  ...(await importOriginal<typeof ExtensionHostModule>()),
  currentExtensionHost: () => runtime.current,
}));

const TOOLS = "acme.tools";
const RUN = "acme.tools.run";

function startRuntime() {
  const menus = new MenuRegistry();
  menus.addExtension(
    TOOLS,
    parseContributions(TOOLS, {
      commands: [{ command: RUN, title: "Run tools" }],
      menus: { "titleBar/right": [{ command: RUN }] },
    }).contributions,
  );
  const commands = new CommandRegistry();
  const run = vi.fn();
  const registration = commands.register(TOOLS, RUN, run);
  runtime.current = {
    menus,
    commands,
    contextKeys: new ContextKeyService(),
    isCommandEnabled: () => true,
  };
  return { run, dispose: () => registration.dispose() };
}

const entry: ContributedTitleBarEntry = {
  region: "right",
  command: RUN,
  builtInItem: undefined,
  title: "Run tools",
  icon: undefined,
  tooltip: undefined,
  when: undefined,
  extensionId: TOOLS,
  active: true,
};

let stop = () => {};
afterEach(() => {
  cleanup();
  contributedTitleBarEntries.set([]);
  runtime.current = undefined;
  stop();
});

const buttonOf = (container: HTMLElement) =>
  container.querySelector(`[data-titlebar-command="${RUN}"]`);

describe("two mounts' title bars under their own product menus policies", () => {
  it("draws the button where its policy keeps it, and runs it only there", async () => {
    const { run, dispose } = startRuntime();
    stop = dispose;
    contributedTitleBarEntries.set([entry]);
    const hiding = createWorkbenchScope("/title-a", "title-a");
    hiding.productMenus.set({ hidden: [`titleBar/right:${RUN}`] });
    const keeping = createWorkbenchScope("/title-b", "title-b");
    keeping.productMenus.set({});
    const first = render(
      <MemoryRouter>
        <WorkbenchScopeProvider scope={hiding}>
          <TitleBar onOpenCommandCenter={vi.fn()} />
        </WorkbenchScopeProvider>
      </MemoryRouter>,
    );
    const second = render(
      <MemoryRouter>
        <WorkbenchScopeProvider scope={keeping}>
          <TitleBar onOpenCommandCenter={vi.fn()} />
        </WorkbenchScopeProvider>
      </MemoryRouter>,
    );
    expect(buttonOf(first.container)).toBeNull();
    const button = buttonOf(second.container);
    expect(button).not.toBeNull();
    fireEvent.click(button!);
    await act(async () => {});
    expect(run).toHaveBeenCalledTimes(1);
    first.unmount();
    second.unmount();
  });
});
