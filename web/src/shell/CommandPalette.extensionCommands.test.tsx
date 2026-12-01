// Extensions' commands in both ⌘K palettes (menus plan MN4): listed under "Extensions" as
// `Category: Title` with their key and their extension's name, greyed while their enablement doesn't hold, run on accept.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type ComponentType, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MenuRegistry } from "@/menus/menuRegistry";
import { CommandRegistry } from "@/vscodeExtensions/commands";
import { ContextKeyService } from "@/vscodeExtensions/contextKeys";
import { parseContributions } from "@/vscodeExtensions/contributions";
import type * as ExtensionHostModule from "@/vscodeExtensions/extensionHost";
import { KeybindingService } from "@/vscodeExtensions/keybindings";
import { CommandPalette, type CommandPaletteProps } from "./CommandPalette";
import { QuickPickCommandPalette } from "./QuickPickCommandPalette";

const runtime = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock("@/vscodeExtensions/extensionHost", async (importOriginal) => ({
  ...(await importOriginal<typeof ExtensionHostModule>()),
  currentExtensionHost: () => runtime.current,
}));
vi.mock("@/lib/routing", () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/", search: "", hash: "", state: null, key: "default" }),
}));
vi.mock("@/lib/CapabilitiesContext", () => ({
  useServerInfo: () => ({ session_search_scope: true }),
}));
vi.mock("@/hooks/useConversations", () => ({
  useConversations: () => ({ data: { pages: [] }, isFetching: false }),
  useSessionSearch: () => ({ isFetching: false }),
  useProjects: () => ({ data: [] }),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function fakeRuntime() {
  const menus = new MenuRegistry();
  const contextKeys = new ContextKeyService();
  const commands = new CommandRegistry();
  const keybindings = new KeybindingService({
    contextKeys,
    executeCommand: () => Promise.resolve(undefined),
    logError: vi.fn(),
    isMac: false,
    target: new EventTarget() as unknown as Window,
  });
  const { contributions } = parseContributions("acme.tools", {
    commands: [
      { command: "acme.tools.run", title: "Run", category: "Acme" },
      { command: "acme.tools.gated", title: "Gated", enablement: "acme.tools.ready" },
      { command: "acme.tools.hidden", title: "Hidden" },
    ],
    keybindings: [{ command: "acme.tools.run", key: "ctrl+alt+y" }],
    menus: { commandPalette: [{ command: "acme.tools.hidden", when: "false" }] },
  });
  menus.addExtension("acme.tools", contributions);
  keybindings.add("acme.tools", contributions.keybindings);
  const ran = vi.fn();
  commands.register("acme.tools", "acme.tools.run", ran);
  commands.register("acme.tools", "acme.tools.gated", ran);
  runtime.current = {
    menus,
    contextKeys,
    commands,
    keybindings,
    displayNameOf: () => "Acme Tools",
  };
  const execute = vi.spyOn(commands, "execute");
  return { ran, execute };
}

function renderPalette(Palette: ComponentType<CommandPaletteProps>) {
  function Shell() {
    const [open, setOpen] = useState(true);
    return (
      <Palette
        open={open}
        onOpenChange={setOpen}
        onToggleLeftSidebar={vi.fn()}
        onToggleRightSidebar={vi.fn()}
      />
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Shell />
    </QueryClientProvider>,
  );
}

describe.each([
  ["QuickPick", QuickPickCommandPalette],
  ["legacy", CommandPalette],
] as const)("%s ⌘K: extensions' commands", (_name, Palette) => {
  it("lists them with their key, greys a disabled one, hides one by `when`, runs on accept", async () => {
    const { ran, execute } = fakeRuntime();
    renderPalette(Palette);
    const run = await screen.findByRole("option", { name: /Acme: Run/ });
    expect(run).toHaveTextContent("Ctrl");
    // Each row names its extension, in both palettes (MN4's provenance).
    expect(run).toHaveTextContent("Acme Tools");
    const gated = screen.getByRole("option", { name: /Gated/ });
    expect(
      gated.getAttribute("aria-disabled") === "true" || gated.hasAttribute("data-disabled"),
    ).toBe(true);
    expect(screen.queryByRole("option", { name: /Hidden/ })).toBeNull();
    fireEvent.click(run);
    await waitFor(() => expect(ran).toHaveBeenCalledOnce());
    // For the command's owner, as its other buttons run it.
    expect(execute).toHaveBeenCalledWith("acme.tools.run", [], expect.any(Function), {
      extensionId: "acme.tools",
    });
  });
});
