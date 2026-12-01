// ⌘K's `>` command mode in both palettes: off by default (`>` is typed like any character and
// searched), on with `omnigent.quickOpen.commandMode`: only commands, filtered by the rest of the
// query, no session request; deleting `>` returns to the full list; `openWith` shows a query once.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ComponentType, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configurationService } from "@/configuration/configurationService";
import { CommandPalette, type CommandPaletteProps } from "./CommandPalette";
import { QuickPickCommandPalette } from "./QuickPickCommandPalette";
import { COMMAND_MODE_SETTING, type PaletteOpenQuery } from "./quickAccess";

vi.mock("@/lib/routing", () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/", search: "", hash: "", state: null, key: "default" }),
}));
vi.mock("@/lib/CapabilitiesContext", () => ({
  useServerInfo: () => ({ session_search_scope: true }),
}));
const useConversations = vi.fn();
const useSessionSearch = vi.fn();
vi.mock("@/hooks/useConversations", () => ({
  useConversations: (...args: unknown[]) => useConversations(...args),
  useSessionSearch: (...args: unknown[]) => useSessionSearch(...args),
  useProjects: () => ({ data: [] }),
}));

const SESSIONS = [{ id: "s1", title: "Theme work", agent_name: null, archived: false }];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  useConversations.mockReturnValue({ data: { pages: [{ data: SESSIONS }] }, isFetching: false });
  useSessionSearch.mockImplementation((query: string) => ({
    isFetching: false,
    data: query ? { pages: [{ data: SESSIONS }] } : undefined,
  }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  configurationService.update(COMMAND_MODE_SETTING, undefined, "memory");
  useConversations.mockReset();
  useSessionSearch.mockReset();
});

function renderPalette(
  Palette: ComponentType<CommandPaletteProps>,
  openWith: PaletteOpenQuery | null = null,
) {
  function Shell() {
    const [open, setOpen] = useState(true);
    return (
      <Palette
        open={open}
        onOpenChange={setOpen}
        onToggleLeftSidebar={vi.fn()}
        onToggleRightSidebar={vi.fn()}
        openWith={openWith}
      />
    );
  }
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <Shell />
    </QueryClientProvider>,
  );
}

function type(text: string) {
  const input = screen.getByTestId("command-palette-input") as HTMLInputElement;
  fireEvent.change(input, { target: { value: text } });
  // Past the session search's debounce.
  act(() => {
    vi.advanceTimersByTime(400);
  });
  return input;
}

/** The session search queries the palette asked for (enabled ones only). */
function searchedQueries(): string[] {
  return useSessionSearch.mock.calls
    .filter(([, , options]) => (options as { enabled?: boolean }).enabled)
    .map(([query]) => query as string);
}

function labels(): string[] {
  return screen.getAllByRole("option").map((row) => (row.textContent ?? "").trim());
}

describe.each([
  ["QuickPick", QuickPickCommandPalette],
  ["legacy", CommandPalette],
] as const)("%s ⌘K: `>` command mode", (_name, Palette) => {
  it("is off by default: `>theme` is searched as typed", () => {
    renderPalette(Palette);
    type(">theme");
    expect(searchedQueries()).toContain(">theme");
    expect(screen.getByTestId("command-palette-input")).toHaveValue(">theme");
  });

  it("with the setting on, lists only commands, filtered without the `>`, and sends no search", () => {
    configurationService.update(COMMAND_MODE_SETTING, true, "memory");
    renderPalette(Palette);
    expect(screen.getByText("Theme work")).toBeInTheDocument();
    useSessionSearch.mockClear();
    type(">toggle");
    expect(searchedQueries()).toEqual([]);
    expect(screen.queryByText("Theme work")).toBeNull();
    const rows = labels();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => /toggle/i.test(row))).toBe(true);
    // Deleting the `>` returns to the full list, sessions and search included.
    type("toggle");
    expect(searchedQueries()).toContain("toggle");
  });

  it("with the setting on, doesn't load the recent sessions for a command query", () => {
    configurationService.update(COMMAND_MODE_SETTING, true, "memory");
    renderPalette(Palette, { query: ">", id: 1 });
    const enabled = useConversations.mock.calls.at(-1)?.[2] as { enabled?: boolean };
    expect(enabled.enabled).toBe(false);
    type("x");
    const after = useConversations.mock.calls.at(-1)?.[2] as { enabled?: boolean };
    expect(after.enabled).toBe(true);
  });

  it("with the setting on, leaves the session switcher's `>` alone", () => {
    configurationService.update(COMMAND_MODE_SETTING, true, "memory");
    function Switcher() {
      const [open, setOpen] = useState(true);
      return (
        <Palette
          sessionsOnly
          open={open}
          onOpenChange={setOpen}
          onToggleLeftSidebar={vi.fn()}
          onToggleRightSidebar={vi.fn()}
          openWith={{ query: ">", id: 7 }}
        />
      );
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Switcher />
      </QueryClientProvider>,
    );
    const input = screen.getByTestId("command-palette-input");
    // `openWith` is not for the switcher, and a typed `>` is part of a session's name.
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: ">" } });
    expect(screen.queryByText("No matching commands")).toBeNull();
  });

  it("with the setting on, says so when no command matches", () => {
    configurationService.update(COMMAND_MODE_SETTING, true, "memory");
    renderPalette(Palette);
    type(">zzzz-no-such-command");
    expect(screen.getByText("No matching commands")).toBeInTheDocument();
  });

  it("opens with `openWith`'s query, once", () => {
    configurationService.update(COMMAND_MODE_SETTING, true, "memory");
    renderPalette(Palette, { query: ">", id: 1 });
    const input = screen.getByTestId("command-palette-input");
    expect(input).toHaveValue(">");
    expect(screen.queryByText("Theme work")).toBeNull();
    type(">tog");
    expect(input).toHaveValue(">tog");
  });
});
