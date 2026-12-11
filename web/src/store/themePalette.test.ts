import { afterEach, expect, it } from "vitest";
import { DEFAULT_CUSTOM_THEME, STORAGE_KEY as CUSTOM_THEME_STORAGE_KEY } from "@/lib/customTheme";
import { STORAGE_KEY as PALETTE_STORAGE_KEY } from "@/lib/themePalette";
import { themeService } from "@/theme/themeService";
import { followThemePaletteChanges, reloadThemePalette } from "./themePalette";

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  reloadThemePalette();
  document.documentElement.style.removeProperty("--custom-dark-background");
});

it("applies a palette another window stored, when its storage event arrives", () => {
  const stop = followThemePaletteChanges();
  try {
    // Another window writes the palette key; this window's follower re-reads it.
    localStorage.setItem(PALETTE_STORAGE_KEY, JSON.stringify("github"));
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: PALETTE_STORAGE_KEY,
        newValue: JSON.stringify("github"),
      }),
    );
    expect(document.documentElement.getAttribute("data-theme")).toBe("github");
    expect(themeService.getChoice()).toBe("github");
  } finally {
    stop();
  }
});

it("applies a custom theme another window stored, when its storage event arrives", () => {
  const stop = followThemePaletteChanges();
  try {
    const theme = { ...DEFAULT_CUSTOM_THEME, darkTint: "#1a2b3c" };
    localStorage.setItem(CUSTOM_THEME_STORAGE_KEY, JSON.stringify(theme));
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: CUSTOM_THEME_STORAGE_KEY,
        newValue: JSON.stringify(theme),
      }),
    );
    expect(document.documentElement.style.getPropertyValue("--custom-dark-background")).toBe(
      "#1a2b3c",
    );
  } finally {
    stop();
  }
});
