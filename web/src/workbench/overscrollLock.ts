// The phone layout's overscroll back-navigation lock (`omnigent.window.lockOverscrollNavigation`,
// default false, as upstream): when on, the standalone app's <html> carries
// `data-omnigent-overscroll-lock`, which index.css keys on, so an edge swipe on a touch phone
// can't trigger the browser's back navigation. A product or an extension turns it on.

import {
  type ConfigurationService,
  configurationService,
} from "@/configuration/configurationService";

export const LOCK_OVERSCROLL_NAVIGATION_SETTING = "omnigent.window.lockOverscrollNavigation";
export const OVERSCROLL_LOCK_ATTRIBUTE = "data-omnigent-overscroll-lock";

/** Keeps the standalone document's mark in step with the setting. */
export function applyOverscrollLockAttribute(
  configuration: ConfigurationService = configurationService,
): () => void {
  if (typeof document === "undefined") return () => {};
  const html = document.documentElement;
  const sync = () => {
    if (configuration.getValue(LOCK_OVERSCROLL_NAVIGATION_SETTING) === true) {
      html.setAttribute(OVERSCROLL_LOCK_ATTRIBUTE, "");
    } else {
      html.removeAttribute(OVERSCROLL_LOCK_ATTRIBUTE);
    }
  };
  sync();
  // The setting's value or its defaults (an extension's arrive with it).
  const offValue = configuration.onDidChangeConfiguration(sync);
  const offSchema = configuration.onDidChangeSchema(sync);
  return () => {
    offValue();
    offSchema();
  };
}
