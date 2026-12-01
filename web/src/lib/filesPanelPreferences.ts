// The Files and Changes tabs' settings in the settings document (layout plan L1):
// `omnigent.files.sortOrder`, the app-global sort of the changed files and the Files tab, and
// `omnigent.files.showHidden`, whether a workspace shows dot files until its eye toggle says
// otherwise. The built-in `omnigent.files` extension registers both; this module holds their
// names, defaults and the device key the sort is kept in unless view state persists.

import { type ChangedSort, isValidSort } from "@/lib/changedSort";

export const FILES_SORT_ORDER_SETTING = "omnigent.files.sortOrder";
export const FILES_SHOW_HIDDEN_SETTING = "omnigent.files.showHidden";

// Alphabetical, with folders first in the tree; the other sorts stay a choice away.
export const DEFAULT_FILES_SORT_ORDER: ChangedSort = "alpha";
// Hidden (dot-prefixed) files are shown by default; the eye toggle hides them.
export const DEFAULT_FILES_SHOW_HIDDEN = true;

/**
 * Where the sort is kept on this device (as upstream): `{ "sort": "<order>" }`. With
 * `omnigent.workbench.persistViewState` off the sort is read and written here; with it on it
 * is the `omnigent.files.sortOrder` setting, this key its fallback while the setting is unset.
 */
export const LEGACY_FILES_PANEL_STORAGE_KEY = "omnigent:files-panel-preferences";

/** The sort `value` names, or undefined. */
export function filesSortOrder(value: unknown): ChangedSort | undefined {
  return typeof value === "string" && isValidSort(value) ? value : undefined;
}

/** The sort kept on this device, or undefined (none, malformed, no `window`). Never throws. */
export function readDeviceFilesSortOrder(): ChangedSort | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(LEGACY_FILES_PANEL_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
    return filesSortOrder((parsed as Record<string, unknown>).sort);
  } catch {
    return undefined;
  }
}

/** Keeps the sort on this device; a quota or access error is swallowed. */
export function writeDeviceFilesSortOrder(sort: ChangedSort): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LEGACY_FILES_PANEL_STORAGE_KEY, JSON.stringify({ sort }));
  } catch {
    // localStorage quota or access errors shouldn't break the app.
  }
}
