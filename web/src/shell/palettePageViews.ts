// What each host palette page (`palettePages`) shows: its rows, query and copy, as QuickPick
// props either palette renders in place of its list. Loaded with the QuickPick palette, and by
// the legacy palette only once a page is asked for.

import type { ReactNode } from "react";

import type {
  QuickPickDialogProps,
  QuickPickItem,
  QuickPickSegment,
} from "@/components/ui/quick-pick";

import { PALETTE_PAGE_OVERLAY_CLASS, PALETTE_PAGE_TITLES, type PalettePageId } from "./palettePages";
import { useThemePickerModel } from "./useThemePickerModel";

/** A page's picker: the QuickPick props it sets while the palette shows it. */
export interface PalettePagePicker {
  label: string;
  placeholder: string;
  segments: readonly QuickPickSegment<unknown>[];
  query: string;
  onQueryChange: (query: string) => void;
  activeId: string | null;
  onActiveIdChange: (id: string) => void;
  selectionScope: string;
  /** On a child page of the page, such as Appearance; Escape and Backspace go back. */
  onBack?: () => void;
  backLabel: string;
  onActiveRowShown: (id: string) => void;
  emptyMessage: ReactNode;
  acceptLabel: string;
  /** "keepOpen" stays on the page; anything else closes the palette. */
  onAccept: (item: QuickPickItem<unknown>) => "keepOpen" | undefined;
}

export interface PalettePageView {
  /** The dialog's accessible name and description while the page shows. */
  title: string;
  description: string;
  /** Called when the palette closes without an accept, such as Escape or a click outside. */
  onCancel: () => void;
  picker: PalettePagePicker;
}

/** "Preferences: Color Theme": the theme picker's list and live preview, in the palette. */
function useColorThemePage(active: boolean, listed: boolean): PalettePageView {
  const model = useThemePickerModel(active, listed);
  const appearance = model.onAppearancePage;
  return {
    title: PALETTE_PAGE_TITLES.colorTheme,
    description:
      "Use the arrow keys to preview a theme or appearance, press Enter to keep it, or Escape to close.",
    onCancel: model.cancelPreviews,
    picker: {
      label: appearance ? "Select appearance" : PALETTE_PAGE_TITLES.colorTheme,
      placeholder: appearance ? "Select appearance…" : PALETTE_PAGE_TITLES.colorTheme,
      segments: [{ sourceId: "themes", ranking: "client", items: model.items }],
      ...model.pageProps,
      backLabel: "Back to themes",
      onActiveRowShown: model.previewRow,
      emptyMessage: appearance ? "No matching appearance" : "No matching themes",
      acceptLabel: appearance ? "Apply" : "Select",
      // The page's own rows only: the palette shows no other row while it is on the page.
      onAccept: (item) => model.accept(item as QuickPickItem<never>),
    },
  };
}

/**
 * The view of `shown`, the page the palette draws (null: its list), while `open`: a page
 * previews and keeps state only while open; a closing palette keeps its rows as it fades.
 */
export function usePalettePageView(
  shown: PalettePageId | null,
  open: boolean,
): PalettePageView | null {
  const colorTheme = useColorThemePage(open && shown === "colorTheme", shown === "colorTheme");
  return shown === "colorTheme" ? colorTheme : null;
}

/**
 * The QuickPickDialog props a page sets over the palette's own: its picker, and none of the
 * list's heading, status, history or filter. `leave` takes Backspace in the empty query where
 * the page has no child page open. The page's rows replace the palette's, so its accept only
 * ever sees them (hence the cast).
 */
export function pageDialogProps<Value>(
  view: PalettePageView,
  leave: () => void,
): Partial<QuickPickDialogProps<Value>> {
  const props: Partial<QuickPickDialogProps<unknown>> = {
    ...view.picker,
    title: view.title,
    description: view.description,
    overlayClassName: PALETTE_PAGE_OVERLAY_CLASS,
    onCancel: view.onCancel,
    onBack: view.picker.onBack,
    onEmptyBackspace: view.picker.onBack ? undefined : leave,
    heading: undefined,
    summary: undefined,
    status: undefined,
    listEnd: undefined,
    historyKey: undefined,
    filterQuery: undefined,
  };
  return props as unknown as Partial<QuickPickDialogProps<Value>>;
}
