// Resize hook for the always-visible left sidebar (the conversations aside in
// AppShell/Sidebar). Mirrors useResizableInlinePanel's persistence + keyboard
// behavior, but for a LEFT-edge panel: the drag handle lives on the sidebar's
// right edge, so the live width tracks the cursor's distance from the
// viewport's left edge (``e.clientX``) and ArrowRight grows / ArrowLeft
// shrinks. It keeps its own store (one per mount) + preference key so resizing the
// sidebar never disturbs the right rail's inline-panel width (and vice versa).
//
// Unlike the inline panel this has no "boost" machinery - nothing auto-widens
// the sidebar - so the store is just a persisted, viewport-clamped width.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { readPanelSizePreference, writePanelSizePreference } from "@/lib/panelSizePreferences";
import {
  LayoutTokens,
  layoutTokensVersion,
  readLengthToken,
  subscribeLayoutTokens,
} from "@/workbench/layoutTokens";
import {
  LAYOUT_SLOTS,
  type LayoutStateStore,
  standaloneLayoutState,
} from "@/workbench/layoutState";
import type { LayoutService } from "@/workbench/layoutService";
import { useWorkbenchScope } from "@/workbench/workbenchScope";
import { isDesktopLayout } from "@/hooks/useIsMobileViewport";
import { SWIPE_SETTLE_FRACTION } from "./useSidebarSwipeToClose";

// Default 320px (20rem) - wider than the old fixed ``md:w-64`` (256px) sidebar
// so conversation titles have more room before truncating. The floor keeps the
// search box + "New session" button usable; the viewport-relative ceiling keeps
// the sidebar from consuming more than half of the desktop layout.
// The default, floor and ceiling are the layout tokens `ui-sidebar-width` (320px),
// `ui-sidebar-min-width` (220px) and `ui-sidebar-max-width` (50vw), so themes and products set
// them; these are the values they compute to when they can't be measured.
const DEFAULT_WIDTH_PX = 320;
const MIN_WIDTH_PX = 220;
const MAX_WIDTH_RATIO = 0.5;
// Dragging the edge this far below the floor collapses a sidebar that allows it,
// matching how far a close swipe has to travel.
const COLLAPSE_BELOW_PX = MIN_WIDTH_PX * (1 - SWIPE_SETTLE_FRACTION);

function defaultWidth(layout: LayoutService): number {
  return readLengthToken(LayoutTokens.sidebarWidth, () => DEFAULT_WIDTH_PX, layout);
}

/** The narrowest the chat stays beside the side bar, whatever the width tokens say. */
export const MIN_CHAT_WIDTH_PX = 360;

/**
 * `w` within the tokens' floor and ceiling, and never so wide that the chat (and the activity
 * bar beside the side bar) has less than {@link MIN_CHAT_WIDTH_PX}; the floor never exceeds
 * the ceiling, so absurd tokens can't hide the chat.
 */
export function clampSidebarWidth(
  w: number,
  floorToken: number,
  ceilingToken: number,
  windowWidth: number,
  besideWidth = 0,
): number {
  const room = Math.max(0, windowWidth - besideWidth - MIN_CHAT_WIDTH_PX);
  const ceiling = Math.max(0, Math.min(ceilingToken, room));
  const floor = Math.min(Math.max(0, floorToken), ceiling);
  return Math.max(floor, Math.min(w, ceiling));
}

/** The narrowest the side bar may be on this mount: the `ui-sidebar-min-width` token. */
function floorOf(layout: LayoutService): number {
  return readLengthToken(LayoutTokens.sidebarMinWidth, () => MIN_WIDTH_PX, layout);
}

/** The widest the side bar may be on this mount: the `ui-sidebar-max-width` token, else half the mount. */
function ceilingOf(layout: LayoutService): number {
  if (typeof window === "undefined") return Infinity;
  const rootWidth = layout.getRootSize().width;
  return readLengthToken(LayoutTokens.sidebarMaxWidth, () => rootWidth * MAX_WIDTH_RATIO, layout);
}

function clamp(w: number, layout: LayoutService): number {
  // No viewport available off the DOM (SSR / node test env) - this runs during
  // render, so guard before reading ``window`` to avoid a hard throw.
  const floor = floorOf(layout);
  if (typeof window === "undefined") return Math.max(floor, w);
  // The mount's box: the window, or an embed's root (decision 14).
  const rootWidth = layout.getRootSize().width;
  const ceiling = ceilingOf(layout);
  // A phone's drawer goes over the chat: only beside it does the chat need its room.
  if (!isDesktopLayout(layout)) return Math.max(floor, Math.min(w, ceiling));
  return clampSidebarWidth(w, floor, ceiling, rootWidth, activityBarBeside(layout));
}

/** The activity bar's width when it sits beside the side bar (it shares the mount's box). */
function activityBarBeside(layout: LayoutService): number {
  if (typeof document === "undefined") return 0;
  const bar = (layout.getRoot() ?? document).querySelector<HTMLElement>(
    '[data-part="activitybar"][data-location="default"]',
  );
  return bar ? bar.getBoundingClientRect().width : 0;
}

// ---------------------------------------------------------------------------
// Width store, one per mount's layout state (independent of the inline panel /
// push-panel stores)
// ---------------------------------------------------------------------------

/**
 * ``preferred`` mirrors the persisted user choice; ``stored`` is the effective
 * (viewport-clamped) width. Keeping the preference in memory lets a resize
 * re-derive the effective width from it, springing back to the larger choice
 * when space returns, without touching disk. Each mount's layout state has its
 * own, so two embeds keep their own dragged width.
 */
class SidebarWidthStore {
  preferred: number | null;
  stored: number | null;
  private readonly listeners = new Set<() => void>();
  private readonly state: LayoutStateStore;

  constructor(state: LayoutStateStore) {
    this.state = state;
    this.preferred = readPanelSizePreference("sidebarWidthPx", state);
    this.stored = this.preferred;
    // View: Reset Layout clears the layout state: the dragged width goes with it.
    state.subscribe((change) => {
      if (change.slots !== undefined && !change.slots.includes(LAYOUT_SLOTS.panelSizes)) return;
      this.reload();
    });
  }

  persist(value: number | null): void {
    this.preferred = value;
    writePanelSizePreference("sidebarWidthPx", value, this.state);
  }

  setRaw(value: number | null, persist = false): void {
    if (value === this.stored) return;
    this.stored = value;
    if (persist) this.persist(value);
    for (const listener of [...this.listeners]) listener();
  }

  set(next: number | ((prev: number | null) => number), persist = false): void {
    this.setRaw(typeof next === "function" ? next(this.stored) : next, persist);
  }

  /** Back to the token's width: the edge's double-click, and View: Reset Layout. */
  reset = (): void => {
    this.persist(null);
    this.setRaw(null);
  };

  reload(): void {
    this.preferred = readPanelSizePreference("sidebarWidthPx", this.state);
    this.setRaw(this.preferred);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): number | null => this.stored;
}

// Weak: an embed's store goes with its unmounted workbench.
const widthStores = new WeakMap<LayoutStateStore, SidebarWidthStore>();

function widthStoreOf(state: LayoutStateStore): SidebarWidthStore {
  let store = widthStores.get(state);
  if (!store) {
    store = new SidebarWidthStore(state);
    widthStores.set(state, store);
  }
  return store;
}

function getServerSnapshot(): number | null {
  return null;
}

/** Reset module-level state. Only for use in tests. */
export function resetSidebarWidthStoreForTesting(): void {
  widthStores.get(standaloneLayoutState)?.reload();
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/** Where a side bar drag measures from when its element isn't found: the mount's own edge. */
function sideBarFallbackEdge(side: "left" | "right", layout: LayoutService): number {
  const bounds = layout.getRoot()?.getBoundingClientRect();
  if (side === "left") return bounds?.left ?? 0;
  return bounds?.right ?? (typeof window === "undefined" ? 0 : window.innerWidth);
}

/**
 * Makes the desktop left sidebar resizable via a drag handle on its right
 * edge. Persists the chosen width across reloads and re-clamps on viewport
 * resize so the sidebar can't overflow a shrunken window.
 *
 * Returns the current pixel width and handle props to spread onto the resize
 * handle element. Pointer events drive the drag, so mouse, pen and touch all
 * resize. Callers render the handle on desktop and beside a docked mobile
 * sidebar, not on the phone overlay drawer.
 *
 * With `onCollapse`, the drag may continue below the minimum width: the live
 * width follows the pointer, and releasing far enough below the floor calls
 * `onCollapse` and keeps the width the drag started from.
 *
 * A string argument is the side ("left" or "right"), as the workbench's side
 * bars pass it; an options object carries `side` alongside `onCollapse`.
 */
export function useResizableSidebar(
  options: { onCollapse?: () => void; side?: "left" | "right" } | "left" | "right" = {},
) {
  const { onCollapse, side = "left" } = typeof options === "string" ? { side: options } : options;
  const { layout, state } = useWorkbenchScope();
  const store = widthStoreOf(state);
  const raw = useSyncExternalStore(store.subscribe, store.getSnapshot, getServerSnapshot);
  // A theme setting the width tokens re-renders with their new values.
  useSyncExternalStore(subscribeLayoutTokens, layoutTokensVersion, layoutTokensVersion);
  // The root's width is read at render, so a re-render follows its changes, its first measure
  // included (the ref callback measures during commit, before this effect could subscribe).
  useSyncExternalStore(
    useCallback((listener: () => void) => layout.onDidChangeRootSize(listener), [layout]),
    () => layout.getRootSize().width,
    () => 0,
  );
  const sideRef = useRef(side);
  sideRef.current = side;
  const width = clamp(raw ?? defaultWidth(layout), layout);
  // The pointer driving the current drag, so a second finger can't take it over.
  const activePointerId = useRef<number | null>(null);
  const dragStartWidth = useRef<number | null>(null);
  // Below the floor while dragging toward a collapse; null otherwise.
  const [collapsingWidth, setCollapsingWidth] = useState<number | null>(null);
  const collapsingWidthRef = useRef<number | null>(null);
  const onCollapseRef = useRef(onCollapse);
  onCollapseRef.current = onCollapse;
  // The side bar's outer edge when the drag began (its left edge on the left, its right edge
  // on the right): the width is the cursor's distance from it, whatever sits beside it.
  const anchor = useRef(0);
  // Mirrors the active drag for rendering, so the open/close width animation can
  // stay off while the user drags the edge.
  const [resizing, setResizing] = useState(false);

  // Re-clamp on viewport resize so a shrunken window pulls the sidebar back
  // under the ceiling; widening re-derives from the persisted preference so the
  // user's chosen width springs back when space returns.
  useEffect(
    () =>
      layout.onDidChangeRootSize(() => {
        store.set((prev) => clamp(store.preferred ?? prev ?? defaultWidth(layout), layout));
      }),
    [layout, store],
  );

  // Removes the drag's document listeners; set while a drag is live.
  const stopFollowing = useRef<(() => void) | null>(null);

  const endDrag = useCallback(
    (released: boolean) => {
      if (activePointerId.current === null) return;
      activePointerId.current = null;
      stopFollowing.current?.();
      stopFollowing.current = null;
      setResizing(false);
      const collapseAt = collapsingWidthRef.current;
      collapsingWidthRef.current = null;
      setCollapsingWidth(null);
      if (released && collapseAt !== null && collapseAt <= COLLAPSE_BELOW_PX) {
        // Reopening restores the width the user had, not the floor.
        store.set(dragStartWidth.current ?? defaultWidth(layout));
        onCollapseRef.current?.();
      }
      // Persist once on release to avoid a synchronous localStorage write per move.
      store.persist(store.stored);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    },
    [layout, store],
  );

  const moveTo = useCallback(
    (clientX: number) => {
      // Width is the pointer's distance from the side bar's outer edge.
      const distance =
        sideRef.current === "left" ? clientX - anchor.current : anchor.current - clientX;
      store.set(clamp(distance, layout));
      const below = onCollapseRef.current && distance < MIN_WIDTH_PX ? Math.max(0, distance) : null;
      collapsingWidthRef.current = below;
      setCollapsingWidth(below);
    },
    [layout, store],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (activePointerId.current !== null || e.button !== 0) return;
      e.preventDefault();
      const aside = (e.currentTarget as HTMLElement | null)?.closest?.("aside");
      const box = aside?.getBoundingClientRect();
      anchor.current = box
        ? sideRef.current === "left"
          ? box.left
          : box.right
        : // Without the side bar's element, the mount's own edge: an embed's root needn't start at x 0.
          sideBarFallbackEdge(sideRef.current, layout);
      const pointerId = e.pointerId;
      // Capture keeps the resize cursor while the pointer leaves the thin strip;
      // it throws for a pointer the browser no longer tracks.
      try {
        e.currentTarget.setPointerCapture?.(pointerId);
      } catch {
        // The document listeners below still follow the drag.
      }
      activePointerId.current = pointerId;
      dragStartWidth.current = store.stored ?? defaultWidth(layout);
      setResizing(true);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      // The drag follows the document from press to release, so it still ends
      // when the handle unmounts mid-drag, as when the sidebar closes under it.
      const ours = (event: PointerEvent) => event.pointerId === pointerId;
      const onMove = (event: PointerEvent) => {
        if (!ours(event)) return;
        // A mouse released where no pointerup reaches the page ends the drag.
        if ((event.buttons & 1) === 0) endDrag(true);
        else moveTo(event.clientX);
      };
      const onUp = (event: PointerEvent) => {
        if (ours(event)) endDrag(true);
      };
      // A cancelled pointer, lost capture (the handle went away) or a blurred
      // window never collapses the sidebar.
      const onLost = (event: PointerEvent) => {
        if (ours(event)) endDrag(false);
      };
      const onBlur = () => endDrag(false);
      document.addEventListener("pointermove", onMove, true);
      document.addEventListener("pointerup", onUp, true);
      document.addEventListener("pointercancel", onLost, true);
      document.addEventListener("lostpointercapture", onLost, true);
      window.addEventListener("blur", onBlur);
      stopFollowing.current = () => {
        document.removeEventListener("pointermove", onMove, true);
        document.removeEventListener("pointerup", onUp, true);
        document.removeEventListener("pointercancel", onLost, true);
        document.removeEventListener("lostpointercapture", onLost, true);
        window.removeEventListener("blur", onBlur);
      };
    },
    [endDrag, layout, moveTo, store],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const step = 20;
      // Right edge of a left panel: ArrowRight widens, ArrowLeft narrows (mirrored on the right).
      const widen = side === "left" ? "ArrowRight" : "ArrowLeft";
      const narrow = side === "left" ? "ArrowLeft" : "ArrowRight";
      if (e.key === widen) {
        e.preventDefault();
        store.set((prev) => clamp((prev ?? width) + step, layout), true);
      } else if (e.key === narrow) {
        e.preventDefault();
        store.set((prev) => clamp((prev ?? width) - step, layout), true);
      }
    },
    [width, side, store, layout],
  );

  useEffect(() => () => endDrag(false), [endDrag]);

  return {
    /** Current sidebar width in px: viewport-clamped, or below the floor mid-collapse. */
    width: collapsingWidth ?? width,
    /** True while the user drags the resize handle. */
    resizing,
    handleProps: {
      onPointerDown,
      onKeyDown,
      // Double-click: back to the theme's width (`ui-sidebar-width`).
      onDoubleClick: store.reset,
      role: "separator" as const,
      "aria-orientation": "vertical" as const,
      "aria-label": "Resize sidebar",
      "aria-valuenow": Math.round(width),
      "aria-valuemin": Math.round(floorOf(layout)),
      "aria-valuemax": Math.round(ceilingOf(layout)),
      tabIndex: 0,
    },
  };
}
