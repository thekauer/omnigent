// The "Select theme" picker, opened from ⌘K: the theme service's list (built-in themes,
// then each extension's). The highlighted theme, or appearance on its page, previews
// across the app; Escape, Back or a click outside restores the committed one, and Enter
// keeps it.

import { useEffect, useRef } from "react";
import { useHasRouting, useLocation } from "@/lib/routing";

import { QuickPickDialog } from "@/components/ui/quick-pick";
import { closeThemePicker, useThemePickerOpen, useThemePickerStore } from "@/store/themePicker";
import { useWorkbenchScope } from "@/workbench/workbenchScope";

import type { ThemePickerValue } from "./themePickerItems";
import { useThemePickerModel } from "./useThemePickerModel";

export function ThemePicker() {
  // Open only in the mount that asked, so another app on the page keeps its picker closed.
  const open = useThemePickerOpen(useWorkbenchScope().id);
  const replaced = useThemePickerStore((state) => state.replaced);
  const { onAppearancePage, items, pageProps, previewRow, cancelPreviews, accept } =
    useThemePickerModel(open);

  const inRouter = useHasRouting();
  // Replaced by another dialog: unmount now, so the closing picker can't take its Escape.
  if (replaced) return null;
  return (
    <>
      {open && inRouter && <CloseOnNavigation />}
      <QuickPickDialog<ThemePickerValue>
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) closeThemePicker();
        }}
        onCancel={cancelPreviews}
        // A clear backdrop shows the previewed palette across the whole app; the
        // picker frosts what's behind it, as menus do, so translucent surfaces stay readable.
        overlayClassName="bg-transparent supports-backdrop-filter:backdrop-blur-none"
        contentClassName="supports-backdrop-filter:backdrop-blur-xl"
        title="Select theme"
        description="Use the arrow keys to preview a theme or appearance, press Enter to keep it, or Escape to go back."
        label={onAppearancePage ? "Select appearance" : "Select theme"}
        placeholder={onAppearancePage ? "Select appearance…" : "Select theme…"}
        backLabel="Back to themes"
        segments={[{ sourceId: "themes", ranking: "client", items }]}
        {...pageProps}
        onActiveRowShown={previewRow}
        emptyMessage={onAppearancePage ? "No matching appearance" : "No matching themes"}
        acceptLabel={onAppearancePage ? "Apply" : "Select"}
        onAccept={accept}
      />
    </>
  );
}

/**
 * Closes the open picker when the route changes; closing reverts its previews. A route
 * still catching up with the address it had when the picker opened is not a change.
 */
function CloseOnNavigation() {
  // The path only: search parameters carry view state that changes without leaving the page.
  const path = useLocation().pathname;
  const opened = useRef<readonly string[]>([path, window.location.pathname]);
  useEffect(() => {
    if (!opened.current.includes(path)) closeThemePicker();
  }, [path]);
  return null;
}
