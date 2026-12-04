// A host palette page (`palettePages`) inside the legacy ⌘K dialog, in place of its list: the
// page's QuickPick, inline. Lazy, so the default bundle loads it only once a page is asked for.

import { type MutableRefObject, useEffect, useLayoutEffect } from "react";

import { QuickPick } from "@/components/ui/quick-pick";

import type { PalettePageId } from "./palettePages";
import { usePalettePageView } from "./palettePageViews";

export interface PalettePageContentProps {
  /** The page the palette draws (also while it closes). */
  page: PalettePageId;
  open: boolean;
  /** Closes the palette, such as once the page's choice is kept. */
  onClose: () => void;
  /** Back to the palette's list: Backspace in the empty query. */
  onLeave: () => void;
  /** Set to the page's Back while it has a child page open, for the dialog's Escape. */
  backRef: MutableRefObject<(() => void) | null>;
  /** Told when the page mounts and unmounts, so the list stays until the page can replace it. */
  onMountedChange: (mounted: boolean) => void;
  fillHeight?: boolean;
}

export function PalettePageContent({
  page,
  open,
  onClose,
  onLeave,
  backRef,
  onMountedChange,
  fillHeight,
}: PalettePageContentProps) {
  // Before paint, so the list and the page never show together or both missing.
  useLayoutEffect(() => {
    onMountedChange(true);
    return () => onMountedChange(false);
  }, [onMountedChange]);
  const view = usePalettePageView(page, open);
  const back = view?.picker.onBack ?? null;
  useEffect(() => {
    backRef.current = back;
    return () => {
      backRef.current = null;
    };
  }, [back, backRef]);
  if (!view) return null;
  const { onAccept, ...picker } = view.picker;
  return (
    <QuickPick<unknown>
      {...picker}
      onAccept={(item) => {
        const result = onAccept(item);
        if (result !== "keepOpen") onClose();
        return result;
      }}
      onClose={() => {
        view.onCancel();
        onClose();
      }}
      onEmptyBackspace={back ? undefined : onLeave}
      autoFocus
      fillHeight={fillHeight}
    />
  );
}

export default PalettePageContent;
