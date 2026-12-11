// ⌘K opened before server info answers: what the user typed and picked must survive the
// answer, whichever palette the quick_pick_palette flag then chooses.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { ServerInfo } from "@/lib/capabilities";
import { AppShellOverlays, type AppShellOverlaysProps } from "./AppShellOverlays";

const navigate = vi.fn();
vi.mock("@/lib/routing", () => ({
  useNavigate: () => navigate,
  useLocation: () => ({ pathname: "/", search: "", hash: "", state: null, key: "default" }),
  useRebasePath: () => (path: string) => path,
}));

let serverInfo: ServerInfo | "loading" = "loading";
vi.mock("@/lib/CapabilitiesContext", () => ({ useServerInfo: () => serverInfo }));
vi.mock("@/hooks/useConversations", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useConversations: () => ({ data: { pages: [{ data: [] }] }, isFetching: false }),
  useSessionSearch: () => ({ isFetching: false }),
  useProjects: () => ({ data: [] }),
}));
vi.mock("@/hooks/useSidebarData", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOptionalLoadedConversations: () => undefined,
}));
vi.mock("@/components/KeyboardShortcutsDialog", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  KeyboardShortcutsDialog: () => null,
}));
vi.mock("@/components/onboarding/HostImportReview", () => ({ ImportReviewGate: () => null }));
vi.mock("./RecentSessionsSwitcher", () => ({ RecentSessionsSwitcher: () => null }));
vi.mock("./ThemePicker", () => ({ ThemePicker: () => null }));

// The flag-on palette is lazy; load its chunk up front so the swap resolves promptly.
beforeAll(async () => {
  await import("./QuickPickCommandPalette");
});
beforeEach(() => {
  navigate.mockClear();
  serverInfo = "loading";
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

function overlaysProps(overrides: Partial<AppShellOverlaysProps>): AppShellOverlaysProps {
  return {
    isEmbedded: false,
    serverInfo,
    sessionSearch: false,
    commandPaletteOpen: true,
    setCommandPaletteOpen: vi.fn(),
    toggleLeftSidebar: vi.fn(),
    toggleRightPanel: vi.fn(),
    dismissTransientSidebar: vi.fn(),
    goToSession: vi.fn(),
    gridRoute: false,
    serverConversationId: undefined,
    updateOverlayHeight: 0,
    ...overrides,
  };
}

const input = () => screen.getByTestId("command-palette-input") as HTMLInputElement;
const selectedRow = () =>
  screen.getAllByRole("option").find((row) => row.getAttribute("aria-selected") === "true");

/** Lets a lazily loaded palette resolve. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 50);
    });
  });
}

describe("⌘K opened before server info answers", () => {
  it.each([
    ["stays off", false],
    ["turns on", true],
  ])("keeps the query and the picked row when the flag %s", async (_outcome, flagOn) => {
    const toggleLeftSidebar = vi.fn();
    const toggleRightPanel = vi.fn();
    const queryClient = new QueryClient();
    const overlays = (overrides: Partial<AppShellOverlaysProps> = {}) => (
      <QueryClientProvider client={queryClient}>
        <AppShellOverlays
          {...overlaysProps({ toggleLeftSidebar, toggleRightPanel, ...overrides })}
        />
      </QueryClientProvider>
    );
    const view = render(overlays());

    fireEvent.change(input(), { target: { value: "sidebar" } });
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    expect(selectedRow()?.textContent).toContain("Toggle workspace sidebar");

    serverInfo = { features: { quick_pick_palette: flagOn } } as unknown as ServerInfo;
    view.rerender(overlays());
    await settle();

    expect(input().value).toBe("sidebar");
    expect(selectedRow()?.textContent).toContain("Toggle workspace sidebar");
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(toggleRightPanel).toHaveBeenCalledTimes(1);
    expect(toggleLeftSidebar).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();

    // The flag picks the palette from the next opening.
    view.rerender(overlays({ commandPaletteOpen: false }));
    view.rerender(overlays());
    await settle();
    expect(input().value).toBe("");
    expect(document.querySelector("[cmdk-root]") === null).toBe(flagOn);
  });
});
