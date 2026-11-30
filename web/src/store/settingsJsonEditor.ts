import { create } from "zustand";

import { activeWorkbenchScope } from "@/workbench/workbenchScope";

// The settings JSON editor (theming plan M10b): a dialog any surface opens, such as
// Settings > Appearance and the command palette's "Preferences: Open Settings (JSON)". It opens in
// one mount, the one that asked (the active mount by default), so another app on the page keeps
// its own dialog closed.

interface SettingsJsonEditorState {
  open: boolean;
  /** The workbench mount (`WorkbenchScope.id`) the dialog is open in. */
  mountId: string | null;
}

export const useSettingsJsonEditorStore = create<SettingsJsonEditorState>(() => ({
  open: false,
  mountId: null,
}));

export function openSettingsJsonEditor(mountId: string = activeWorkbenchScope().id): void {
  useSettingsJsonEditorStore.setState({ open: true, mountId });
}

export function closeSettingsJsonEditor(): void {
  useSettingsJsonEditorStore.setState({ open: false, mountId: null });
}

/** Whether the settings JSON editor is open in the mount `mountId`. */
export function useSettingsJsonEditorOpen(mountId: string): boolean {
  return useSettingsJsonEditorStore((state) => state.open && state.mountId === mountId);
}
