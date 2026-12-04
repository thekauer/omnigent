// The theme picker's list and live preview, for the standalone "Select theme" dialog and the
// palette's Color Theme page: the theme service's list (built-in themes, then each
// extension's), and the appearance page. The highlighted theme, or appearance on its page,
// previews across the app; leaving any way restores the committed one, and accepting keeps it.

import { useTheme } from "next-themes";
import { useEffect, useMemo } from "react";

import { normalizeThemeMode, type ThemeMode } from "@/components/theme/themeMode";
import { useResolvedThemeMode } from "@/components/theme/useResolvedThemeMode";
import {
  type QuickPickItem,
  type QuickPickPageProps,
  useQuickPickPages,
} from "@/components/ui/quick-pick";
import { useLivePreview } from "@/hooks/useLivePreview";
import { customThemeSwatches, readCustomTheme } from "@/lib/customTheme";
import { useHostTheme } from "@/lib/embedded";
import { setThemeModePreview } from "@/store/themeModePreview";
import { useThemeChoice, useThemeEntries } from "@/store/themePalette";
import { themeService } from "@/theme/themeService";

import {
  appearancePageItems,
  CURRENT_THEME_ITEM_ID,
  modeItemId,
  type ThemePickerPageId,
  type ThemePickerValue,
  themePageItems,
} from "./themePickerItems";

export interface ThemePickerModel {
  /** On the light, dark or system page rather than the themes. */
  onAppearancePage: boolean;
  items: QuickPickItem<ThemePickerValue>[];
  /** The QuickPick props of the current page (its query, active row and Back). */
  pageProps: QuickPickPageProps;
  /** Previews the row `id`, as the picker's active row. */
  previewRow: (id: string) => void;
  /** Restores the committed theme and appearance. */
  cancelPreviews: () => void;
  /** Keeps the accepted theme (undefined: done) or opens or leaves the appearance page. */
  accept: (item: QuickPickItem<ThemePickerValue>) => "keepOpen" | undefined;
}

/**
 * The picker while `active`: one theme preview per activation, and one appearance preview per
 * visit to its page. `listed` (default `active`) keeps the rows while a closing picker fades.
 */
export function useThemePickerModel(active: boolean, listed: boolean = active): ThemePickerModel {
  const choice = useThemeChoice();
  const entries = useThemeEntries();
  const { theme, setTheme } = useTheme();
  const mode = normalizeThemeMode(theme);
  const isDark = useResolvedThemeMode() === "dark";
  const followsHost = useHostTheme() !== undefined;
  const pages = useQuickPickPages<ThemePickerPageId>("themes", CURRENT_THEME_ITEM_ID);
  const { reset } = pages;
  // However it closed, the next opening starts on the themes page.
  useEffect(() => {
    if (!active) reset();
  }, [active, reset]);

  // One theme preview per opening, and one appearance preview per visit to
  // its page, so Back reverts the appearance and leaving any way reverts both.
  const themePreview = useLivePreview<string | null>({
    active,
    // The committed theme shows as "no preview", so a revert shows what is stored now.
    readCommitted: () => null,
    apply: (id) => themeService.preview(id ?? undefined),
    commit: (id) => {
      if (id !== null) themeService.select(id);
      else themeService.preview(undefined);
    },
  });
  const onAppearancePage = pages.page.id === "appearance";
  // The appearance baseline is "no override", so reverting always shows the
  // latest saved mode, even one another window saved meanwhile.
  const modePreview = useLivePreview<ThemeMode | null>({
    active: active && onAppearancePage,
    readCommitted: () => null,
    apply: setThemeModePreview,
    commit: (chosen) => {
      if (chosen !== null) setTheme(chosen);
      setThemeModePreview(null);
    },
  });

  const items = useMemo(() => {
    if (!listed) return [];
    if (onAppearancePage) return appearancePageItems({ mode, followsHost });
    return themePageItems({
      entries,
      choice,
      mode,
      isDark,
      followsHost,
      customSwatches: customThemeSwatches(readCustomTheme()),
    });
  }, [listed, onAppearancePage, entries, choice, mode, isDark, followsHost]);

  const valueById = useMemo(() => new Map(items.map((item) => [item.id, item.value])), [items]);
  // The active row previews, whether the keys, the pointer or a filter made it active.
  const previewRow = (id: string) => {
    const value = valueById.get(id);
    const entry =
      value?.kind === "theme" ? entries.find((item) => item.id === value.id) : undefined;
    // An unavailable theme has nothing to show: the committed one stays.
    themePreview.preview(value?.kind === "theme" && entry?.available !== false ? value.id : null);
    modePreview.preview(value?.kind === "mode" ? value.mode : null);
  };

  const cancelPreviews = () => {
    modePreview.cancel();
    themePreview.cancel();
  };
  const accept = (item: QuickPickItem<ThemePickerValue>) => {
    const value = item.value;
    if (value.kind === "appearance") {
      pages.push("appearance", modeItemId(mode));
      return "keepOpen" as const;
    }
    if (value.kind === "mode") {
      modePreview.commit(value.mode);
      pages.pop();
      return "keepOpen" as const;
    }
    themePreview.commit(value.id);
    return undefined;
  };

  return {
    onAppearancePage,
    items,
    pageProps: pages.pickerProps,
    previewRow,
    cancelPreviews,
    accept,
  };
}
