// Host palette pages in both ⌘K palettes: `workbench.action.selectTheme`, run from an extension
// row that continues in the palette, turns the open palette into the theme list in the same
// dialog (input cleared, "Select Color Theme"); arrowing previews, Escape reverts and closes,
// Enter keeps, Backspace in the empty query goes back to the list; and the command with no
// palette open opens ⌘K on the page.

import "@/test/withBuiltInThemes";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ComponentType, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { readThemePalette } from "@/lib/themePalette";
import { MenuRegistry } from "@/menus/menuRegistry";
import { useThemePickerStore } from "@/store/themePicker";
import { themeService } from "@/theme/themeService";
import {
  registerBuiltInCommands,
  SELECT_THEME_PICKER_COMMAND,
} from "@/vscodeExtensions/builtinCommands";
import { CommandRegistry } from "@/vscodeExtensions/commands";
import { ContextKeyService } from "@/vscodeExtensions/contextKeys";
import { parseContributions } from "@/vscodeExtensions/contributions";
import type * as ExtensionHostModule from "@/vscodeExtensions/extensionHost";
import { KeybindingService } from "@/vscodeExtensions/keybindings";

import { CommandPalette, type CommandPaletteProps } from "./CommandPalette";
import { palettePageOf, usePalettePageOpener, usePalettePagesStore } from "./palettePages";
import { QuickPickCommandPalette } from "./QuickPickCommandPalette";
import { WorkspaceBridge } from "./workspaceBridge";

const runtime = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock("@/vscodeExtensions/extensionHost", async (importOriginal) => ({
  ...(await importOriginal<typeof ExtensionHostModule>()),
  currentExtensionHost: () => runtime.current,
}));
vi.mock("@/lib/routing", () => ({
  useNavigate: () => vi.fn(),
  useHasRouting: () => false,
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

const ROW = /Preferences: Color Theme/;

/** An extension whose palette rows continue in the palette, one running the host's theme picker. */
function fakeRuntime() {
  const menus = new MenuRegistry();
  const contextKeys = new ContextKeyService();
  const commands = new CommandRegistry();
  registerBuiltInCommands(commands, {
    contextKeys,
    workspace: new WorkspaceBridge(),
    themes: themeService,
  });
  const keybindings = new KeybindingService({
    contextKeys,
    executeCommand: () => Promise.resolve(undefined),
    logError: vi.fn(),
    isMac: false,
    target: new EventTarget() as unknown as Window,
  });
  const { contributions } = parseContributions("acme.tools", {
    commands: [
      {
        command: "acme.tools.colorTheme",
        title: "Color Theme",
        category: "Preferences",
        "omnigent.continuesInPalette": true,
      },
      // Continues in the palette but shows no page: the palette closes once it ran.
      { command: "acme.tools.nothing", title: "Nothing", "omnigent.continuesInPalette": true },
    ],
  });
  menus.addExtension("acme.tools", contributions);
  commands.register("acme.tools", "acme.tools.nothing", () => {});
  commands.register("acme.tools", "acme.tools.colorTheme", () =>
    commands.execute(SELECT_THEME_PICKER_COMMAND, [], () => {}),
  );
  runtime.current = {
    menus,
    contextKeys,
    commands,
    keybindings,
    displayNameOf: () => "Acme Tools",
  };
  return commands;
}

/** The palette under a shell that opens it on a page, as the app shell does. */
function renderPalette(Palette: ComponentType<CommandPaletteProps>, initiallyOpen = true) {
  function Shell() {
    const [open, setOpen] = useState(initiallyOpen);
    usePalettePageOpener("window", open, () => setOpen(true));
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
      <ThemeProvider>
        <TooltipProvider>
          <Shell />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

function dataTheme(): string | null {
  return document.documentElement.getAttribute("data-theme");
}

function activeOption(): HTMLElement | null {
  const id = screen
    .getByRole("combobox", { name: "Select Color Theme" })
    .getAttribute("aria-activedescendant");
  return id ? document.getElementById(id) : null;
}

/** Types into the palette and accepts the extension's row; returns the palette's dialog. */
async function openThemePage(): Promise<HTMLElement> {
  const input = await screen.findByTestId("command-palette-input");
  await userEvent.type(input, "color theme");
  const row = await screen.findByRole("option", { name: ROW });
  const dialog = row.closest<HTMLElement>("[role=dialog]")!;
  await userEvent.click(row);
  await screen.findByRole("combobox", { name: "Select Color Theme" });
  return dialog;
}

beforeEach(() => {
  localStorage.clear();
  themeService.select(null);
  document.documentElement.removeAttribute("data-theme");
});

afterEach(() => {
  cleanup();
  usePalettePagesStore.setState({ pages: {} });
  useThemePickerStore.setState({ open: false, mountId: null, replaced: false, requested: false });
  document.documentElement.classList.remove("dark", "light");
});

describe.each([
  ["QuickPick", QuickPickCommandPalette],
  ["legacy", CommandPalette],
] as const)("%s ⌘K: the Color Theme page", (_name, Palette) => {
  it("turns the open palette into the theme list in the same dialog", async () => {
    fakeRuntime();
    renderPalette(Palette);
    const dialog = await openThemePage();
    const field = screen.getByRole("combobox", { name: "Select Color Theme" });
    // The same dialog, not a picker opened in its place, with the query cleared.
    expect(dialog.isConnected).toBe(true);
    expect(screen.getAllByRole("dialog")).toEqual([dialog]);
    expect(dialog).toContainElement(field);
    expect(dialog).toHaveAccessibleName("Select Color Theme");
    expect(field).toHaveValue("");
    expect(field).toHaveAttribute("placeholder", "Select Color Theme");
    await waitFor(() => expect(field).toHaveFocus());
    expect(screen.getByRole("option", { name: /^Nord/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: ROW })).toBeNull();
    expect(useThemePickerStore.getState().open).toBe(false);
  });

  it("previews while arrowing, and Escape reverts and closes", async () => {
    fakeRuntime();
    renderPalette(Palette);
    await openThemePage();
    const before = dataTheme();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(activeOption()).toHaveTextContent("GitHub");
    await waitFor(() => expect(dataTheme()).toBe("github"));
    expect(readThemePalette()).toBe("omni");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(dataTheme()).toBe(before);
    expect(readThemePalette()).toBe("omni");
    expect(palettePageOf("window")).toBeNull();
  });

  it("keeps the theme on Enter and closes", async () => {
    fakeRuntime();
    renderPalette(Palette);
    await openThemePage();
    await userEvent.keyboard("Nord");
    await waitFor(() => expect(dataTheme()).toBe("nord"));
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(dataTheme()).toBe("nord");
    expect(readThemePalette()).toBe("nord");
  });

  it("goes back to the list on Backspace in the empty query, reverting the preview", async () => {
    fakeRuntime();
    renderPalette(Palette);
    const dialog = await openThemePage();
    const before = dataTheme();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    await waitFor(() => expect(dataTheme()).toBe("github"));
    await userEvent.keyboard("{Backspace}");
    const row = await screen.findByRole("option", { name: ROW });
    expect(dialog).toContainElement(row);
    expect(screen.queryByRole("combobox", { name: "Select Color Theme" })).toBeNull();
    await waitFor(() => expect(dataTheme()).toBe(before));
    // Back where the user left it: the query, with focus in it.
    const input = screen.getByTestId("command-palette-input");
    expect(input).toHaveValue("color theme");
    await waitFor(() => expect(input).toHaveFocus());
  });

  it("goes back from Appearance to the themes on Escape, without closing", async () => {
    fakeRuntime();
    renderPalette(Palette);
    await openThemePage();
    await userEvent.click(screen.getByRole("option", { name: /Appearance/ }));
    await screen.findByRole("combobox", { name: "Select appearance" });
    await userEvent.keyboard("{Escape}");
    await screen.findByRole("combobox", { name: "Select Color Theme" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("opens ⌘K on the theme page when the command runs with no palette open", async () => {
    const commands = fakeRuntime();
    renderPalette(Palette, false);
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(() => commands.execute(SELECT_THEME_PICKER_COMMAND, [], () => {}));
    const field = await screen.findByRole("combobox", { name: "Select Color Theme" });
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Select Color Theme");
    await waitFor(() => expect(field).toHaveFocus());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // The next ⌘K opens on its list again.
    expect(palettePageOf("window")).toBeNull();
  });

  it("closes once a continuing row's command ran if it showed no page", async () => {
    fakeRuntime();
    renderPalette(Palette);
    const input = await screen.findByTestId("command-palette-input");
    await userEvent.type(input, "nothing");
    await userEvent.click(await screen.findByRole("option", { name: /Nothing/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(palettePageOf("window")).toBeNull();
  });
});

describe("a continuing row's command", () => {
  it("doesn't reopen ⌘K on its page once the user closed the palette while it ran", async () => {
    const commands = fakeRuntime();
    let release: () => void = () => {};
    commands.register("acme.tools", "acme.tools.slow", async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      await commands.execute(SELECT_THEME_PICKER_COMMAND, [], () => {});
    });
    const { contributions } = parseContributions("acme.tools", {
      commands: [
        { command: "acme.tools.slow", title: "Slow", "omnigent.continuesInPalette": true },
      ],
    });
    act(() =>
      (runtime.current as { menus: MenuRegistry }).menus.addExtension("acme.tools", contributions),
    );
    renderPalette(CommandPalette);
    const input = await screen.findByTestId("command-palette-input");
    await userEvent.type(input, "slow");
    await userEvent.click(await screen.findByRole("option", { name: /Slow/ }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await act(async () => release());
    expect(palettePageOf("window")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    // A later call, from a key say, still opens it.
    await act(() => commands.execute(SELECT_THEME_PICKER_COMMAND, [], () => {}));
    expect(await screen.findByRole("combobox", { name: "Select Color Theme" })).toBeInTheDocument();
  });
});
