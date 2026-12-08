// `contributes.icons`: parsing, the SVG check, the registry's refusals, and drawing in a
// tree row and a composer item (a mask in currentColor, the fallback when unknown).
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type * as omnigent from "omnigent";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ComposerItemsSlot, useComposerItemsView } from "@/components/composer/ComposerItemsSlot";
import { ExtensionRailView } from "@/shell/extensionViews/ExtensionRailView";
import { RailViewRegistry } from "@/shell/railViews";
import { workspaceBridge } from "@/shell/workspaceBridge";
import { checkIconFile } from "@/theme/brandAssets";
import { EventEmitter } from "@/vscodeExtensions/base";
import { CommandRegistry } from "@/vscodeExtensions/commands";
import { ComposerItemAlignment, composerItems } from "@/vscodeExtensions/composerItems";
import { ContextKeyService } from "@/vscodeExtensions/contextKeys";
import { parseContributions } from "@/vscodeExtensions/contributions";
import {
  ICON_CONTRIBUTION_LIMITS,
  parseIconContributions,
} from "@/vscodeExtensions/iconContributions";
import { sanitizeTreeItem } from "@/vscodeExtensions/treeView";
import { ViewsService } from "@/vscodeExtensions/viewsService";
import {
  isRailViewIconName,
  RAIL_VIEW_ICONS,
  railViewIcon,
  registerContributedIcons,
  updateContributedIconFiles,
} from "./railViewIcons";

vi.mock("@/vscodeExtensions/composerItemCommands", () => ({
  composerItemProvenance: (id: string) => `Name of ${id}`,
  runComposerItemCommand: vi.fn(),
}));

const EXT = "pub.icons";
const URL_A = "/__omnigent/extension-assets/pub.icons/0a1b2c3d/icons/swap.svg";
const SVG_FILE = { kind: "asset", url: URL_A, type: "image/svg+xml" };
const removers: (() => void)[] = [];

function registerSwap(files: Record<string, unknown> = { "icons/swap.svg": SVG_FILE }) {
  const { icons } = parseIconContributions(EXT, {
    [`${EXT}.swap`]: { description: "A swap", default: "./icons/swap.svg" },
  });
  const result = registerContributedIcons(EXT, icons, files as never);
  removers.push(result.remove);
  return result;
}

afterEach(() => {
  cleanup();
  for (const remove of removers.splice(0)) remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("parseIconContributions", () => {
  it("takes the extension's own ids with an .svg default", () => {
    const { icons, warnings } = parseIconContributions(
      EXT,
      {
        "pub.icons.swap": { description: " Swap ", default: "./icons/swap.svg" },
        "pub.icons.flag": { default: "icons/flag.SVG" },
      },
      (name) => Object.hasOwn(RAIL_VIEW_ICONS, name),
    );
    expect(warnings).toEqual([]);
    expect(icons).toEqual([
      { id: "pub.icons.swap", description: "Swap", path: "icons/swap.svg" },
      { id: "pub.icons.flag", description: undefined, path: "icons/flag.SVG" },
    ]);
  });

  it("refuses other ids, host names, fonts, paths outside the folder and other files", () => {
    const { icons, warnings } = parseIconContributions(
      EXT,
      {
        github: { default: "a.svg" },
        "other.ext.swap": { default: "a.svg" },
        "pub.icons.Upper": { default: "a.svg" },
        "pub.icons.": { default: "a.svg" },
        "pub.icons.font": { default: { fontPath: "./a.woff", fontCharacter: "\\E001" } },
        "pub.icons.up": { default: "../a.svg" },
        "pub.icons.abs": { default: "/etc/a.svg" },
        "pub.icons.url": { default: "https://example.com/a.svg" },
        "pub.icons.png": { default: "a.png" },
        "pub.icons.bad": "a.svg",
      },
      (name) => Object.hasOwn(RAIL_VIEW_ICONS, name),
    );
    expect(icons).toEqual([]);
    expect(warnings).toHaveLength(10);
    expect(warnings.join("\n")).toMatch(/icon fonts are not supported/);
    expect(parseIconContributions(EXT, ["x"]).warnings).toEqual([
      '"contributes.icons" must be an object of icon ids',
    ]);
  });

  it("caps the count per extension", () => {
    const many = Object.fromEntries(
      Array.from({ length: ICON_CONTRIBUTION_LIMITS.count + 3 }, (_, index) => [
        `${EXT}.i${index}`,
        { default: `i${index}.svg` },
      ]),
    );
    const { icons, warnings } = parseIconContributions(EXT, many);
    expect(icons).toHaveLength(ICON_CONTRIBUTION_LIMITS.count);
    expect(warnings[0]).toMatch(/more than 32 icons/);
  });
});

describe("checkIconFile", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const decode = (body: Uint8Array) => new TextDecoder().decode(body);

  it("rebuilds the SVG from the brand allow-list", () => {
    const result = checkIconFile(
      "a.svg",
      bytes(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" onload="alert(1)">' +
          "<script>alert(1)</script><foreignObject><div>x</div></foreignObject>" +
          '<path d="M0 0h24v24H0z" style="fill:red" fill="url(https://example.com/x)"/>' +
          '<use href="https://example.com/a.svg#x"/></svg>',
      ),
      ICON_CONTRIBUTION_LIMITS.bytes,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.type).toBe("image/svg+xml");
    expect(decode(result.body)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/><use/></svg>',
    );
  });

  it("refuses other files, oversized ones and markup it can't rebuild", () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
    expect(checkIconFile("a.png", bytes(svg), 16_384)).toEqual({
      ok: false,
      reason: "icons are .svg files",
    });
    const big = `<svg xmlns="http://www.w3.org/2000/svg"><desc>${"x".repeat(17_000)}</desc></svg>`;
    expect(checkIconFile("a.svg", bytes(big), 16_384).ok).toBe(false);
    expect(checkIconFile("a.svg", bytes("<!DOCTYPE svg><svg></svg>"), 16_384).ok).toBe(false);
    expect(checkIconFile("a.svg", bytes("<html></html>"), 16_384).ok).toBe(false);
  });
});

describe("registerContributedIcons", () => {
  it("adds served icons to the names the host accepts, and removes them again", () => {
    const { warnings, remove } = registerSwap();
    expect(warnings).toEqual([]);
    expect(isRailViewIconName("pub.icons.swap")).toBe(true);
    expect(railViewIcon("pub.icons.swap")).toBeDefined();
    remove();
    expect(isRailViewIconName("pub.icons.swap")).toBe(false);
    expect(railViewIcon("pub.icons.swap")).toBeUndefined();
  });

  it("lets only the registration that added an icon remove it", () => {
    const first = registerSwap();
    first.remove();
    registerSwap();
    first.remove();
    expect(isRailViewIconName("pub.icons.swap")).toBe(true);
  });

  it("refuses host names, an id already taken, and files that were not served here", () => {
    const hostName = registerContributedIcons(
      EXT,
      [{ id: "github", description: undefined, path: "icons/swap.svg" }],
      { "icons/swap.svg": SVG_FILE },
    );
    removers.push(hostName.remove);
    expect(hostName.warnings).toEqual(["icon github: a host icon name; left out"]);
    expect(railViewIcon("github")).toBe(RAIL_VIEW_ICONS.github);

    registerSwap();
    const again = registerContributedIcons(
      "pub.other",
      [{ id: "pub.icons.swap", description: undefined, path: "x.svg" }],
      { "x.svg": SVG_FILE },
    );
    removers.push(again.remove);
    expect(again.warnings).toEqual(["icon pub.icons.swap: already contributed; left out"]);
    again.remove();
    expect(isRailViewIconName("pub.icons.swap")).toBe(true);
    for (const remove of removers.splice(0)) remove();

    for (const file of [
      undefined,
      { kind: "json", data: {} },
      { kind: "asset", url: "https://example.com/x.svg", type: "image/svg+xml" },
      { kind: "asset", url: "javascript:alert(1)", type: "image/svg+xml" },
      { kind: "asset", url: "/__omnigent/extension-assets/../x.svg", type: "image/svg+xml" },
      { kind: "asset", url: "/v1/sessions/x.svg", type: "image/svg+xml" },
      { kind: "asset", url: URL_A, type: "image/png" },
    ]) {
      const result = registerSwap(file === undefined ? {} : { "icons/swap.svg": file });
      expect(result.warnings, JSON.stringify(file)).toEqual([
        "icon pub.icons.swap: icons/swap.svg was not served (see the dev server's warnings)",
      ]);
      expect(isRailViewIconName("pub.icons.swap")).toBe(false);
    }
  });

  it("draws a mask in currentColor, and the fallback once its file stops being served", () => {
    registerSwap();
    const Icon = railViewIcon("pub.icons.swap")!;
    const { container, rerender } = render(<Icon className="size-4" />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("data-contributed-icon")).toBe("pub.icons.swap");
    expect(svg.getAttribute("class")).toBe("size-4");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.childNodes).toHaveLength(0);
    expect(svg.style.backgroundColor).toBe("currentcolor");
    expect(svg.getAttribute("style")).toContain(`url("${URL_A}")`);
    updateContributedIconFiles(EXT, {});
    rerender(<Icon className="size-4" />);
    const fallback = container.querySelector("svg")!;
    expect(fallback.getAttribute("data-contributed-icon")).toBeNull();
    expect(fallback.getAttribute("class")).toContain("lucide-puzzle");
  });
});

describe("contributed icons in the host's surfaces", () => {
  it("draw in a tree row; an unknown name draws no icon, as before", async () => {
    registerSwap();
    const VIEW = "pub.icons.view";
    const registry = new RailViewRegistry();
    const commands = new CommandRegistry();
    const views = new ViewsService({
      registry,
      contextKeys: new ContextKeyService(),
      executeCommand: (command, args) => commands.execute(command, args, () => {}),
      showError: () => {},
    });
    const { contributions, warnings } = parseContributions(EXT, {
      views: { "omnigent.rightPanel": [{ id: VIEW, name: "Icons", icon: "pub.icons.swap" }] },
    });
    expect(warnings).toEqual([]);
    expect(contributions.views[0]?.icon).toBe("pub.icons.swap");
    views.addExtension(EXT, contributions);
    views.extensionSettled(EXT);
    const rows = [
      { id: "a", label: "Swap row", iconPath: "pub.icons.swap" },
      { id: "b", label: "Unknown row", iconPath: "pub.icons.nope" },
    ];
    const provider: omnigent.TreeDataProvider<(typeof rows)[number]> = {
      onDidChangeTreeData: new EventEmitter<void>().event,
      getChildren: (element) => Promise.resolve(element ? [] : rows),
      getTreeItem: (row) => ({ ...row, command: { command: "pub.icons.open" } }),
    };
    views.createTreeView(EXT, VIEW, { treeDataProvider: provider }, vi.fn());
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ExtensionRailView viewId={VIEW} settled conversationId="c1" registry={registry} />
      </QueryClientProvider>,
    );
    const swap = (await screen.findByText("Swap row")).closest("button")!;
    const icon = swap.querySelector("svg[data-contributed-icon]")!;
    expect(icon.getAttribute("class")).toBe("size-3.5 shrink-0 text-muted-foreground");
    const unknown = screen.getByText("Unknown row").closest("button")!;
    expect(unknown.querySelector("svg")).toBeNull();
    expect(sanitizeTreeItem({ label: "x", iconPath: "pub.icons.nope" }, "h").node.icon).toBe(
      undefined,
    );
  });

  it("draw on a composer item, while the host chips' icons stay refused", async () => {
    registerSwap();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    vi.spyOn(workspaceBridge, "getState").mockReturnValue({
      ...workspaceBridge.getState(),
      sessionId: "s1",
    });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
    const handle = composerItems.create(EXT, "swap", ComposerItemAlignment.Left, 0);
    removers.push(() => handle.dispose());
    handle.text = "SWAP-1";
    handle.icon = "git-branch";
    handle.show();
    function Bar() {
      const view = useComposerItemsView({ sessionId: "s1", owner: true, hostTexts: [] });
      return <ComposerItemsSlot view={view} slot="after" />;
    }
    render(<Bar />);
    await waitFor(() => expect(document.querySelector("[data-composer-item]")).not.toBeNull());
    // A host chip's icon is still dropped: the item draws no icon.
    expect(document.querySelector("[data-composer-item] svg")).toBeNull();
    act(() => {
      handle.icon = "pub.icons.swap";
    });
    await waitFor(() =>
      expect(
        document.querySelector("[data-composer-item] svg[data-contributed-icon]"),
      ).not.toBeNull(),
    );
    act(() => {
      handle.icon = "pub.icons.nope";
    });
    await waitFor(() =>
      expect(document.querySelector("[data-composer-item] svg[data-contributed-icon]")).toBeNull(),
    );
  });
});
