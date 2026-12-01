import { create } from "zustand";

import { activeWorkbenchScope } from "@/workbench/workbenchScope";

import type { PaletteCommand } from "./paletteCommands";

// The "Select theme" picker that ⌘K opens, and the command that opens it. It opens in one
// mount, the one that asked (the active mount by default), so another app on the page keeps
// its own picker closed.

export const SELECT_THEME_COMMAND: Pick<PaletteCommand, "id" | "label" | "keywords"> = {
  id: "select-theme",
  label: "Select theme…",
  keywords: ["color", "colour", "palette", "appearance", "dark mode", "light mode", "scheme"],
};

interface ThemePickerState {
  open: boolean;
  /** The workbench mount (`WorkbenchScope.id`) the picker is open in. */
  mountId: string | null;
  /**
   * Another dialog took the picker's place. It goes at once rather than
   * animating out, so it never sits behind the new dialog taking its keys.
   */
  replaced: boolean;
  /**
   * Something asked for the picker at least once in this window, such as the
   * `workbench.action.selectTheme` command: the shell mounts it from then on, also
   * where the palette that lists "Select theme…" is not shown.
   */
  requested: boolean;
}

export const useThemePickerStore = create<ThemePickerState>(() => ({
  open: false,
  mountId: null,
  replaced: false,
  requested: false,
}));

export function openThemePicker(mountId?: string): void {
  // Not an event or other value passed by a handler: only a mount's id names one.
  const mount = typeof mountId === "string" ? mountId : activeWorkbenchScope().id;
  useThemePickerStore.setState({ open: true, mountId: mount, replaced: false, requested: true });
}

export function closeThemePicker(): void {
  useThemePickerStore.setState({ open: false });
}

/**
 * Close the picker because another dialog, such as the command palette, opened in its place in
 * the mount `mountId`; a picker open in another mount stays.
 */
export function replaceThemePicker(mountId: string): void {
  const { open, mountId: openIn } = useThemePickerStore.getState();
  if (!open || openIn !== mountId) return;
  useThemePickerStore.setState({ open: false, replaced: true });
}

/** Whether the picker is open in the mount `mountId`. */
export function useThemePickerOpen(mountId: string): boolean {
  return useThemePickerStore((state) => state.open && state.mountId === mountId);
}

/** Whether the shell should mount the picker although its palette row isn't shown. */
export function useThemePickerRequested(): boolean {
  return useThemePickerStore((state) => state.requested);
}
