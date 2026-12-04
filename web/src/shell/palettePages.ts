// Host pages ⌘K shows in place of its list, as VS Code's quick open turns into the picker a
// command opens: `workbench.action.selectTheme` turns the open palette into the theme list, at
// the same size and place, and opens ⌘K on it when no palette is open. Host only: the pages and
// what they render are the host's; an extension can open one through its command, and a command
// it declares with `"omnigent.continuesInPalette": true` runs with ⌘K still open, so a page the
// command opens shows in its place. Each page is asked for in one mount, so another app on the
// page keeps its own palette. Plain data; the pages' views are `palettePageViews`.

import { useCallback, useEffect, useRef } from "react";
import { create } from "zustand";

import { useWorkbenchScope } from "@/workbench/workbenchScope";

/** The host's palette pages. */
export type PalettePageId = "colorTheme";

/** Each page's accessible name, the palette dialog's title while it shows the page. */
export const PALETTE_PAGE_TITLES: Readonly<Record<PalettePageId, string>> = Object.freeze({
  colorTheme: "Select Color Theme",
});

/**
 * The backdrop while a page shows: clear, so a page that previews across the app (the themes)
 * shows the preview; the palette itself keeps its box.
 */
export const PALETTE_PAGE_OVERLAY_CLASS =
  "bg-transparent supports-backdrop-filter:backdrop-blur-none";

export interface PalettePageRequest {
  readonly page: PalettePageId;
  /** Increases with each request, so asking again is still a new request. */
  readonly sequence: number;
}

interface PalettePagesState {
  /** The page each mount's palette shows (or opens on), by `WorkbenchScope.id`. */
  readonly pages: Readonly<Record<string, PalettePageRequest>>;
}

export const usePalettePagesStore = create<PalettePagesState>(() => ({ pages: {} }));

let sequence = 0;
/** How often each mount's palette closed, so a command still running from a closed one is told. */
const closes = new Map<string, number>();
/** A palette row's command running with ⌘K open (`continueInPalette`): its mount's close count then. */
const continuing = new Map<string, number>();

/** Shows `page` in the palette of the mount `mountId`; its shell opens ⌘K on it if closed. */
export function showPalettePage(mountId: string, page: PalettePageId): void {
  // A row's command that continues in a palette the user closed meanwhile doesn't reopen it.
  const startedAt = continuing.get(mountId);
  if (startedAt !== undefined && startedAt !== (closes.get(mountId) ?? 0)) return;
  sequence += 1;
  const { pages } = usePalettePagesStore.getState();
  usePalettePagesStore.setState({ pages: { ...pages, [mountId]: { page, sequence } } });
}

/** Back to the palette's list in the mount `mountId`, or nothing to open on once it closed. */
export function leavePalettePage(mountId: string): void {
  const { pages } = usePalettePagesStore.getState();
  if (!(mountId in pages)) return;
  const { [mountId]: _left, ...rest } = pages;
  usePalettePagesStore.setState({ pages: rest });
}

/** The page the mount `mountId` shows or opens on now, if any. */
export function palettePageOf(mountId: string): PalettePageRequest | null {
  return usePalettePagesStore.getState().pages[mountId] ?? null;
}

/** The page the mount `mountId` shows or opens on, kept current. */
export function usePalettePageRequest(mountId: string): PalettePageRequest | null {
  return usePalettePagesStore((state) => state.pages[mountId] ?? null);
}

export interface PalettePage {
  /** The page the open palette shows; null while it lists its rows or is closed. */
  readonly page: PalettePageId | null;
  /** What the palette draws: while it closes, the page it showed, so its exit doesn't flash the list. */
  readonly shown: PalettePageId | null;
  /** Back to the list, such as Backspace in the page's empty query. */
  readonly leave: () => void;
}

/** The page ⌘K shows in its mount while `open`. */
export function usePalettePage(open: boolean): PalettePage {
  const mount = useWorkbenchScope().id;
  const request = usePalettePageRequest(mount);
  const page = open ? (request?.page ?? null) : null;
  const lastShown = useRef<PalettePageId | null>(null);
  if (open) lastShown.current = page;
  const leave = useCallback(() => leavePalettePage(mount), [mount]);
  return { page, shown: open ? page : lastShown.current, leave };
}

/**
 * Runs a palette row's command with ⌘K still open in the mount `mountId`: "keepOpen" once it
 * settled if it showed a page meanwhile, so the palette stays as that page, and undefined (close)
 * otherwise, also when it failed.
 */
export async function continueInPalette(
  mountId: string,
  run: () => unknown,
): Promise<"keepOpen" | undefined> {
  const before = palettePageOf(mountId)?.sequence ?? 0;
  const startedAt = closes.get(mountId) ?? 0;
  continuing.set(mountId, startedAt);
  try {
    await run();
  } catch {
    // The command reports its own failure; the palette only closes.
  } finally {
    if (continuing.get(mountId) === startedAt) continuing.delete(mountId);
  }
  return (palettePageOf(mountId)?.sequence ?? 0) > before ? "keepOpen" : undefined;
}

/**
 * The shell's side: ⌘K opens when a page is asked for in its mount (`open` is its open state,
 * `openPalette` opens it on its list of commands), and a close drops the page.
 */
export function usePalettePageOpener(
  mountId: string,
  open: boolean,
  openPalette: () => void,
): void {
  const request = usePalettePageRequest(mountId);
  const latestOpen = useRef(openPalette);
  latestOpen.current = openPalette;
  useEffect(() => {
    if (request !== null) latestOpen.current();
  }, [request]);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) {
      closes.set(mountId, (closes.get(mountId) ?? 0) + 1);
      leavePalettePage(mountId);
    }
    wasOpen.current = open;
  }, [open, mountId]);
}
