// The change events of the layout's read side (layout plan L10), for one extension's `window.layout`.
// They listen to the layout service the window's extension host reaches, which follows the active
// mount: an activation switch reports every part, so each event fires only where its value differs
// from the last one delivered.
//
// Visibility and active-view-container events are delivered in a microtask, coalesced: one event per
// part per delivery, carrying the state at delivery time. A change that ends where the last delivery
// left it fires nothing. A listener's own changes are delivered after the listeners return, in a
// later microtask, and at most MAX_DELIVERY_ROUNDS deliveries run per turn: beyond that the changes
// are dropped and reported. Layout changes (sizes, the width class, the side bar's location) are
// coalesced by a timer: a drag reports at most once per LAYOUT_EVENT_DELAY_MS.

import { EventEmitter, type DisposableLike, type ErrorReporter } from "./base";
import {
  type LayoutService,
  type Part,
  PART_IDS,
  Parts,
  type PartVisibilityChange,
} from "@/workbench/layoutService";
import { layoutWidthOf } from "@/workbench/layoutViewport";

/** The shortest gap between two `onDidChangeLayout` events. */
export const LAYOUT_EVENT_DELAY_MS = 100;

/**
 * The most visibility or container deliveries one turn (one macrotask, with its microtasks) runs.
 * Listeners that keep changing the layout past this are cut off and reported.
 */
export const MAX_DELIVERY_ROUNDS = 10;

/** The view container the side bar shows, or undefined while the side bar is hidden. */
export function visibleViewContainer(layout: LayoutService): string | undefined {
  return layout.isVisible(Parts.SIDEBAR_PART) ? layout.getActiveViewContainer() : undefined;
}

/** What `onDidChangeLayout` compares: the width class, the side bar's location and every part's box. */
function layoutSnapshot(layout: LayoutService): string {
  return JSON.stringify({
    width: layoutWidthOf(layout.getViewport()),
    sideBarLocation: layout.getLocation(Parts.SIDEBAR_PART),
    sizes: PART_IDS.map((part) => layout.getSize(part) ?? null),
  });
}

export class ExtensionLayoutEvents {
  readonly visibility: EventEmitter<PartVisibilityChange>;
  readonly activeViewContainer: EventEmitter<string | undefined>;
  readonly layout: EventEmitter<void>;
  private readonly service: LayoutService;
  private readonly report: ErrorReporter;
  /** The visibility each part had when the listeners were last told (or when subscribed). */
  private readonly delivered = new Map<Part, boolean>();
  private deliveredContainer: string | undefined;
  /** Parts whose visibility changed since the last delivery, in the order they changed. */
  private readonly pendingParts = new Set<Part>();
  private containerPending = false;
  private scheduled = false;
  /** Deliveries run in the current turn; the count resets on the next macrotask. */
  private rounds = 0;
  private roundsReset: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private snapshot: string;
  private readonly subscriptions: (() => void)[];

  constructor(service: LayoutService, report: ErrorReporter) {
    this.service = service;
    this.report = report;
    this.visibility = new EventEmitter<PartVisibilityChange>(report);
    this.activeViewContainer = new EventEmitter<string | undefined>(report);
    this.layout = new EventEmitter<void>(report);
    for (const part of PART_IDS) this.delivered.set(part, service.isVisible(part));
    this.deliveredContainer = visibleViewContainer(service);
    this.snapshot = layoutSnapshot(service);
    this.subscriptions = [
      service.onDidChangePartVisibility(({ part }) => this.partVisibility(part)),
      service.onDidChangeSideBar(() => this.sideBar()),
      service.onDidChangeLayout(() => this.scheduleLayout()),
      service.onDidChangeViewport(() => this.scheduleLayout()),
      service.onDidChangeRootSize(() => this.scheduleLayout()),
    ];
  }

  private partVisibility(part: Part): void {
    this.pendingParts.add(part);
    if (part === Parts.SIDEBAR_PART) this.containerPending = true;
    this.request();
  }

  private sideBar(): void {
    this.containerPending = true;
    this.request();
  }

  /** Queues one delivery in a microtask; changes made meanwhile join it. */
  private request(): void {
    if (this.disposed || this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => this.flush());
  }

  private flush(): void {
    this.scheduled = false;
    if (this.disposed) return;
    if (this.rounds >= MAX_DELIVERY_ROUNDS) {
      this.drop();
      return;
    }
    if (this.rounds === 0) {
      this.roundsReset = setTimeout(() => {
        this.roundsReset = undefined;
        this.rounds = 0;
      }, 0);
    }
    this.rounds += 1;
    // A change a listener makes while this runs is queued, so it is delivered after the listeners
    // return, in a later microtask, never nested in one of them.
    this.deliver();
  }

  private deliver(): void {
    const parts = [...this.pendingParts];
    this.pendingParts.clear();
    for (const part of parts) {
      if (this.disposed) return;
      const visible = this.service.isVisible(part);
      if (this.delivered.get(part) === visible) continue;
      this.delivered.set(part, visible);
      this.visibility.fire(Object.freeze({ part, visible }));
    }
    if (!this.containerPending || this.disposed) return;
    this.containerPending = false;
    const container = visibleViewContainer(this.service);
    if (container === this.deliveredContainer) return;
    this.deliveredContainer = container;
    this.activeViewContainer.fire(container);
  }

  /** The cap: the changes still pending are not delivered; the listeners' state is brought up to date. */
  private drop(): void {
    for (const part of this.pendingParts) this.delivered.set(part, this.service.isVisible(part));
    this.pendingParts.clear();
    if (this.containerPending) {
      this.containerPending = false;
      this.deliveredContainer = visibleViewContainer(this.service);
    }
    this.report(
      new Error(
        `window.layout: listeners changed the layout more than ${MAX_DELIVERY_ROUNDS} times in one turn; the further visibility and view container changes were not delivered`,
      ),
    );
  }

  private scheduleLayout(): void {
    if (this.timer !== undefined || this.disposed) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      const snapshot = layoutSnapshot(this.service);
      if (snapshot === this.snapshot) return;
      this.snapshot = snapshot;
      this.layout.fire(undefined);
    }, LAYOUT_EVENT_DELAY_MS);
  }

  /** Stops listening and drops a pending delivery, of visibility, view container or layout. */
  dispose(): void {
    this.disposed = true;
    this.pendingParts.clear();
    this.containerPending = false;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    if (this.roundsReset !== undefined) clearTimeout(this.roundsReset);
    this.roundsReset = undefined;
    for (const unsubscribe of this.subscriptions) unsubscribe();
    const owned: DisposableLike[] = [this.visibility, this.activeViewContainer, this.layout];
    for (const emitter of owned) emitter.dispose();
  }
}
