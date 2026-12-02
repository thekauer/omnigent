// The window's navigation and title bar stores, and the rail view title actions, under each
// mount's own product menus policy: a mount draws its entries as its policy keeps them, and a run
// from one mount never runs an entry only another mount draws.
import { describe, expect, it, vi } from "vitest";
import { RailViewRegistry } from "@/shell/railViews";
import { ProductKeyedEntries } from "@/menus/productKeyedEntries";
import type { ContributedNavigationEntry } from "@/workbench/sidebarNavigation";
import type { ContributedTitleBarEntry } from "@/workbench/titleBar";
import { ContextKeyService } from "./contextKeys";
import { parseContributions } from "./contributions";
import { KeybindingService } from "./keybindings";
import { ViewsService } from "./viewsService";

const VIEW = "acme.mounts.view";
const OPEN = "acme.mounts.open";
const RUN = "acme.mounts.run";

function setup() {
  const registry = new RailViewRegistry();
  const contextKeys = new ContextKeyService();
  const executeCommand = vi.fn((_command: string, _args: readonly unknown[]) =>
    Promise.resolve(undefined),
  );
  const keybindings = new KeybindingService({
    contextKeys,
    executeCommand: vi.fn(() => Promise.resolve(undefined)),
    logError: vi.fn(),
    target: new EventTarget() as unknown as Window,
  });
  const navigation = new ProductKeyedEntries<ContributedNavigationEntry>((entry) => [
    entry.id,
    entry.title,
    entry.active,
  ]);
  const titleBar = new ProductKeyedEntries<ContributedTitleBarEntry>((entry) => [
    entry.command,
    entry.title,
    entry.region,
    entry.active,
  ]);
  const views = new ViewsService({
    registry,
    contextKeys,
    executeCommand,
    keybindings,
    showError: vi.fn(),
    navigation,
    titleBar,
  });
  const { contributions } = parseContributions("acme.mounts", {
    views: { "omnigent.rightPanel": [{ id: VIEW, name: "Tools" }] },
    commands: [
      { command: OPEN, title: "Open tools" },
      { command: RUN, title: "Run tools" },
    ],
    menus: {
      "sidebar/navigation": [{ command: OPEN }],
      "titleBar/right": [{ command: OPEN }],
      "view/title": [{ command: RUN, when: `view == ${VIEW}` }],
    },
  });
  views.addExtension("acme.mounts", contributions);
  views.extensionSettled("acme.mounts");
  return { registry, views, navigation, titleBar, executeCommand };
}

describe("window stores resolve per mount's product menus policy", () => {
  it("keeps a navigation entry and a title bar entry out of the mount that hides them only", () => {
    const { navigation, titleBar } = setup();
    const hiding = {
      hidden: ["sidebar/navigation:acme.mounts.open", "titleBar/right:acme.mounts.open"],
    };
    expect(navigation.snapshotFor({}).map((entry) => entry.id)).toEqual([OPEN]);
    expect(titleBar.snapshotFor({}).map((entry) => entry.command)).toEqual([OPEN]);
    expect(navigation.snapshotFor(hiding)).toEqual([]);
    expect(titleBar.snapshotFor(hiding)).toEqual([]);
  });

  it("removes a contributed command a mount hides everywhere, and keeps it in the other", () => {
    const { navigation } = setup();
    const hiddenEverywhere = { hiddenCommands: [OPEN] };
    expect(navigation.snapshotFor(hiddenEverywhere)).toEqual([]);
    expect(navigation.snapshotFor({}).map((entry) => entry.id)).toEqual([OPEN]);
  });

  it("draws a view title action per mount, and a run goes through the mount that drew it", () => {
    const { views, executeCommand } = setup();
    const hiding = { hiddenCommands: [RUN] };
    const drawnHere = views.titleActions(VIEW, { product: hiding, enter: () => {} });
    expect(drawnHere).toEqual([]);
    const elsewhere = views.titleActions(VIEW, { product: {}, enter: () => {} });
    expect(elsewhere.map((action) => action.id)).toEqual([RUN]);
    elsewhere[0]!.run();
    expect(executeCommand).toHaveBeenCalledWith(RUN, [], expect.anything());
  });

  it("draws a view container's title actions per mount", () => {
    const { views } = setup();
    const CONTAINER_RUN = "acme.containers.run";
    const { contributions } = parseContributions("acme.containers", {
      commands: [{ command: CONTAINER_RUN, title: "Run for container" }],
      menus: { "viewContainer/title": [{ command: CONTAINER_RUN, group: "navigation" }] },
    });
    views.addExtension("acme.containers", contributions);
    views.extensionSettled("acme.containers");
    const hiding = { hiddenCommands: [CONTAINER_RUN] };
    expect(views.containerTitleActions("c1", { product: hiding, enter: () => {} })).toEqual([]);
    const elsewhere = views.containerTitleActions("c1", { product: {}, enter: () => {} });
    expect(elsewhere.map((action) => action.id)).toEqual([CONTAINER_RUN]);
  });

  it("enters the drawing mount before a view title action runs", async () => {
    const { views } = setup();
    const enter = vi.fn();
    const [action] = views.titleActions(VIEW, { product: {}, enter });
    await action!.run();
    expect(enter).toHaveBeenCalledTimes(1);
  });
});
