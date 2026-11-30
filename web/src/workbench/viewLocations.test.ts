import { beforeEach, describe, expect, it } from "vitest";
import { LAYOUT_SLOTS, LayoutStateStore } from "./layoutState";
import { ProductLayoutPolicy } from "./productLayout";
import {
  HOST_CONTAINER_OWNER,
  RIGHT_PANEL_CONTAINER,
  ViewContainerRegistry,
} from "./viewContainers";
import { configurationService } from "@/configuration/configurationService";
import { resetViewLocations } from "./layoutCommands";
import { VIEW_HIDDEN_SETTING, VIEW_LOCATIONS_SETTING } from "./layoutSettings";
import {
  generatedContainerId,
  generatedContainers,
  readViewLocations,
  viewContainerFor,
} from "./viewLocations";
import { readViewsLayout } from "./viewsLayout";

const tree = { id: "acme.tools.list", name: "Things", icon: "list", containerId: "acme.tools" };
const builtIn = {
  id: "omnigent.inbox.list",
  name: "Inbox",
  containerId: "omnigent.inbox",
  builtInView: "inboxList",
};
const railTab = { id: "omnigent.files.view", name: "Files", builtInTab: "files" };

function setup() {
  const store = new LayoutStateStore("test:layout-state", {});
  const policy = new ProductLayoutPolicy();
  const registry = new ViewContainerRegistry({ warn: () => {} });
  for (const [id, location] of [
    ["acme.tools", "sidebar"],
    ["omnigent.inbox", "sidebar"],
    ["acme.panel", "auxiliarybar"],
  ] as const) {
    registry.register({
      id,
      title: id,
      icon: undefined,
      location,
      extensionId: id,
      builtIn: false,
      order: 0,
    });
  }
  return { store, policy, registry };
}

/** The user's `workbench.views.locations`, as typed into the settings JSON. */
function put(locations: Record<string, unknown> | undefined): void {
  configurationService.update(VIEW_LOCATIONS_SETTING, locations);
}

beforeEach(() => localStorage.clear());

describe("view locations", () => {
  it("puts a view in the container the settings JSON names, and back once it's removed", () => {
    const { store, policy, registry } = setup();
    put({ "acme.tools.list": "omnigent.inbox" });
    expect(viewContainerFor(tree, readViewLocations(store, policy), policy, registry)).toBe(
      "omnigent.inbox",
    );
    // Nothing is stored in the layout state.
    expect(store.get(LAYOUT_SLOTS.viewLocations)).toBeUndefined();
    put(undefined);
    expect(viewContainerFor(tree, readViewLocations(store, policy), policy, registry)).toBe(
      "acme.tools",
    );
  });

  it("draws a tree view in the secondary side bar, a host component's view only in side bars", () => {
    const { store, policy, registry } = setup();
    put({ [tree.id]: RIGHT_PANEL_CONTAINER, [builtIn.id]: "acme.panel" });
    let locations = readViewLocations(store, policy);
    expect(viewContainerFor(tree, locations, policy, registry)).toBe(RIGHT_PANEL_CONTAINER);
    expect(viewContainerFor(builtIn, locations, policy, registry)).toBe("omnigent.inbox");
    put({ [builtIn.id]: "acme.tools" });
    locations = readViewLocations(store, policy);
    expect(viewContainerFor(builtIn, locations, policy, registry)).toBe("acme.tools");
  });

  it("ignores an entry whose container went away or can't draw the view, and a rail tab's", () => {
    const { store, policy, registry } = setup();
    put({
      "acme.tools.list": "acme.gone",
      "omnigent.inbox.list": "acme.panel",
      "omnigent.files.view": "acme.tools",
    });
    const locations = readViewLocations(store, policy);
    expect(viewContainerFor(tree, locations, policy, registry)).toBe("acme.tools");
    expect(viewContainerFor(builtIn, locations, policy, registry)).toBe("omnigent.inbox");
    expect(viewContainerFor(railTab, locations, policy, registry)).toBe(RIGHT_PANEL_CONTAINER);
  });

  it("keeps only well-formed entries, the settings JSON's over the layout state's old ones", () => {
    const { store, policy } = setup();
    store.set(LAYOUT_SLOTS.viewLocations, { a: "b", c: 3, d: "", e: "old" });
    expect(readViewLocations(store, policy)).toEqual({ a: "b", e: "old" });
    put({ e: "new" });
    expect(readViewLocations(store, policy)).toEqual({ a: "b", e: "new" });
    store.set(LAYOUT_SLOTS.viewLocations, ["a"]);
    expect(readViewLocations(store, policy)).toEqual({ e: "new" });
  });

  it("makes a side bar entry for a view put in a generated container, titled by it there", () => {
    const { registry, policy, store } = setup();
    put({ [tree.id]: generatedContainerId(tree.id), [builtIn.id]: generatedContainerId(tree.id) });
    const views = [builtIn, tree];
    const entries = generatedContainers(views, readViewLocations(store, policy), policy, registry);
    expect(entries).toEqual([
      {
        id: generatedContainerId(tree.id),
        title: "Things",
        icon: "list",
        location: "sidebar",
        extensionId: HOST_CONTAINER_OWNER,
        builtIn: false,
        order: 0,
      },
    ]);
    // Its first view gone back, the entry stays while another view is in it.
    put({ [builtIn.id]: generatedContainerId(tree.id) });
    expect(
      generatedContainers(views, readViewLocations(store, policy), policy, registry)[0]?.title,
    ).toBe("Inbox");
    put(undefined);
    expect(generatedContainers(views, readViewLocations(store, policy), policy, registry)).toEqual(
      [],
    );
  });

  it("View: Reset View Locations removes the setting and the old slot, not the rest", () => {
    const { store } = setup();
    put({ [tree.id]: "omnigent.inbox" });
    configurationService.update(VIEW_HIDDEN_SETTING, [builtIn.id]);
    store.set(LAYOUT_SLOTS.viewLocations, { [builtIn.id]: "acme.tools" });
    resetViewLocations(store);
    expect(configurationService.inspect(VIEW_LOCATIONS_SETTING).userValue).toBeUndefined();
    expect(configurationService.inspect(VIEW_HIDDEN_SETTING).userValue).toEqual([builtIn.id]);
    expect(store.get(LAYOUT_SLOTS.viewLocations)).toBeUndefined();
  });

  it("keeps every view in place while the product locks view locations", () => {
    const { store, policy, registry } = setup();
    put({ [tree.id]: "omnigent.inbox" });
    configurationService.update(VIEW_HIDDEN_SETTING, [builtIn.id]);
    policy.set({ lockViewLocations: true });
    // The user's locations and hidden views don't apply.
    expect(viewContainerFor(tree, readViewLocations(store, policy), policy, registry)).toBe(
      "acme.tools",
    );
    expect(readViewsLayout(store, policy)[builtIn.id]?.hidden).toBeUndefined();
    // Lifted, they are back.
    policy.set(null);
    expect(viewContainerFor(tree, readViewLocations(store, policy), policy, registry)).toBe(
      "omnigent.inbox",
    );
    expect(readViewsLayout(store, policy)[builtIn.id]?.hidden).toBe(true);
  });
});
