// Delivery of window.layout's visibility and view container events: microtask, coalesced, and
// bounded when a listener changes the layout itself.
import { afterEach, describe, expect, it } from "vitest";

import { LayoutStateStore } from "@/workbench/layoutState";
import { LayoutService, type Part, Parts, type PartController } from "@/workbench/layoutService";
import { ExtensionLayoutEvents, MAX_DELIVERY_ROUNDS } from "./layoutEvents";

let storeCount = 0;
function mount(): LayoutService {
  storeCount += 1;
  return new LayoutService(new LayoutStateStore(`omnigent:layout-events-test-${storeCount}`));
}

/** A part whose visibility the test sets; changes report through the layout service. */
function registerPart(layout: LayoutService, part: Part, visible = true) {
  const state = { visible };
  const controller: PartController = {
    isVisible: () => state.visible,
    setHidden: (hidden) => {
      state.visible = !hidden;
      layout.partChanged(part);
    },
  };
  layout.registerPart(part, controller);
  return state;
}

/** Lets every queued delivery run: deliveries are microtasks, so a macrotask comes after them all. */
function settle(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

const reported: unknown[] = [];
const reportError = (error: unknown) => reported.push(error);

afterEach(() => {
  reported.length = 0;
});

describe("window.layout event delivery", () => {
  it("does not nest a listener's own change: each is delivered after the listener returns, capped", async () => {
    const layout = mount();
    registerPart(layout, Parts.SIDEBAR_PART);
    const events = new ExtensionLayoutEvents(layout, reportError);
    let calls = 0;
    let depth = 0;
    let maxDepth = 0;
    events.visibility.event(() => {
      calls += 1;
      depth += 1;
      maxDepth = Math.max(maxDepth, depth);
      if (calls < 50) layout.togglePart(Parts.SIDEBAR_PART);
      depth -= 1;
    });
    layout.togglePart(Parts.SIDEBAR_PART);
    // Nothing is delivered inside the change itself.
    expect(calls).toBe(0);
    await settle();
    expect(maxDepth).toBe(1);
    expect(calls).toBe(MAX_DELIVERY_ROUNDS);
    expect(reported).toHaveLength(1);
    expect(String(reported[0])).toContain(`more than ${MAX_DELIVERY_ROUNDS} times`);
    events.dispose();
  });

  it("delivers in the order the parts changed, after the change, once per part", async () => {
    const layout = mount();
    const sidebar = registerPart(layout, Parts.SIDEBAR_PART);
    const titleBar = registerPart(layout, Parts.TITLEBAR_PART, false);
    const events = new ExtensionLayoutEvents(layout, reportError);
    const seen: string[] = [];
    events.visibility.event(({ part, visible }) => seen.push(`${part}:${visible}`));
    titleBar.visible = true;
    layout.partChanged(Parts.TITLEBAR_PART);
    sidebar.visible = false;
    layout.partChanged(Parts.SIDEBAR_PART);
    // Several changes to one part within a turn deliver its final state once.
    sidebar.visible = true;
    layout.partChanged(Parts.SIDEBAR_PART);
    sidebar.visible = false;
    layout.partChanged(Parts.SIDEBAR_PART);
    expect(seen).toEqual([]);
    await settle();
    expect(seen).toEqual([`${Parts.TITLEBAR_PART}:true`, `${Parts.SIDEBAR_PART}:false`]);
    events.dispose();
  });

  it("fires nothing for a part that ends where its last delivery left it", async () => {
    const layout = mount();
    const sidebar = registerPart(layout, Parts.SIDEBAR_PART);
    const events = new ExtensionLayoutEvents(layout, reportError);
    const seen: unknown[] = [];
    events.visibility.event((change) => seen.push(change));
    sidebar.visible = false;
    layout.partChanged(Parts.SIDEBAR_PART);
    sidebar.visible = true;
    layout.partChanged(Parts.SIDEBAR_PART);
    await settle();
    expect(seen).toEqual([]);
    events.dispose();
  });

  it("delivers the view container after the visibility events of the same turn", async () => {
    const layout = mount();
    const sidebar = registerPart(layout, Parts.SIDEBAR_PART);
    const events = new ExtensionLayoutEvents(layout, reportError);
    const order: string[] = [];
    events.visibility.event(({ visible }) => order.push(`visibility:${visible}`));
    events.activeViewContainer.event((container) => order.push(`container:${container}`));
    sidebar.visible = false;
    layout.partChanged(Parts.SIDEBAR_PART);
    await settle();
    expect(order).toEqual(["visibility:false", "container:undefined"]);
    events.dispose();
  });

  it("dispose cancels a pending delivery", async () => {
    const layout = mount();
    const sidebar = registerPart(layout, Parts.SIDEBAR_PART);
    const events = new ExtensionLayoutEvents(layout, reportError);
    const visibility: unknown[] = [];
    const containers: unknown[] = [];
    events.visibility.event((change) => visibility.push(change));
    events.activeViewContainer.event((container) => containers.push(container));
    sidebar.visible = false;
    layout.partChanged(Parts.SIDEBAR_PART);
    events.dispose();
    await settle();
    expect(visibility).toEqual([]);
    expect(containers).toEqual([]);
    expect(reported).toEqual([]);
  });
});
