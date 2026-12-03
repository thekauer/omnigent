// A toolbar's rows (menus plan MN7, validation 2 part B): a third party's inline button names its
// provenance, its icon the host draws on the toolbar is refused, a product's replacement draws in
// its built-in's place, the composer's disabled state disables the third-party buttons, and a click
// re-checks the entry under the policy of the mount that drew it.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import chatManifest from "@/builtinExtensions/omnigent.chat/package.json";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { startExtensionHost } from "@/vscodeExtensions/extensionHost";
import {
  standaloneWorkbenchScope,
  WorkbenchScopeProvider,
  type WorkbenchScope,
} from "@/workbench/workbenchScope";
import { MenuRegistry } from "./menuRegistry";
import { MenuIds } from "./menuItems";
import {
  mergeProductMenuConfigs,
  parseProductMenus,
  ProductMenusPolicy,
  standaloneProductMenus,
} from "./productMenus";
import { ToolbarItems } from "./ToolbarItems";

const runtime = startExtensionHost();
const lookup = () => true;
// A message's keys as its surface sets them (an assistant's, not pending): the copy and edit `when`s.
const messageLookup = (key: string) =>
  key === "chatMessageRole" ? "assistant" : key !== "chatMessagePending";
const SESSION = { sessionId: "sess_toolbar" };

let removers: (() => void)[] = [];
let disposables: { dispose: () => void }[] = [];

afterEach(() => {
  cleanup();
  for (const remove of removers) remove();
  removers = [];
  for (const disposable of disposables) disposable.dispose();
  disposables = [];
  standaloneProductMenus.set(null);
  vi.restoreAllMocks();
});

/** A third party's contributions, added to the window's registry for the test. */
function contribute(extensionId: string, contributes: unknown): void {
  const { contributions, warnings } = parseContributions(extensionId, contributes);
  expect(warnings).toEqual([]);
  removers.push(runtime.menus.addExtension(extensionId, contributions));
}

function policy(config: unknown): ProductMenusPolicy {
  const next = new ProductMenusPolicy();
  next.set(mergeProductMenuConfigs([parseProductMenus(config, "test")]) ?? null);
  return next;
}

/** A toolbar of `menuId`, drawn with the items the window's registry resolves for `product`. */
function drawToolbar(
  menuId: string,
  options: {
    scope?: WorkbenchScope;
    product?: ProductMenusPolicy;
    disabled?: boolean;
    renderBuiltIn?: () => null;
  } = {},
) {
  const items = runtime.menus.resolve(menuId, {
    lookup: runtime.contextKeys.lookup({}),
    ...(options.product ? { product: options.product.get() } : {}),
  });
  return render(
    <WorkbenchScopeProvider scope={options.scope ?? standaloneWorkbenchScope}>
      <ToolbarItems
        menuId={menuId}
        items={items}
        args={SESSION}
        overrides={{}}
        renderBuiltIn={options.renderBuiltIn ?? (() => null)}
        overflowLabel="More test actions"
        disabled={options.disabled ?? false}
      />
    </WorkbenchScopeProvider>,
  );
}

function command(id: string, handler = vi.fn(), owner = "acme.toolbar") {
  disposables.push(runtime.commands.register(owner, id, handler));
  return handler;
}

describe("a third party's inline toolbar button", () => {
  it("names its provenance in its tooltip, and keeps its title as its name", () => {
    command("acme.toolbar.tag");
    contribute("acme.toolbar", {
      commands: [{ command: "acme.toolbar.tag", title: "Tag thing", icon: "bot" }],
      menus: { [MenuIds.chatInput]: [{ command: "acme.toolbar.tag", group: "acme@0" }] },
    });
    drawToolbar(MenuIds.chatInput);
    const button = screen.getByRole("button", { name: "Tag thing" });
    expect(button).toHaveAttribute("title", "Tag thing (acme.toolbar)");
  });
});

describe("a host toolbar's icons a third party may not use", () => {
  it.each<[string, string]>([
    [MenuIds.chatInput, "plus"],
    [MenuIds.chatSelection, "messages-square"],
    [MenuIds.chatTitle, "messages-square"],
    [MenuIds.chatMessageTitle, "check"],
    ...["eye", "eye-off", "code", "list", "file-diff", "search", "folder-tree"].map(
      (icon): [string, string] => [MenuIds.editorTitle, icon],
    ),
    ...["list-tree", "search", "filter", "arrow-down-wide-narrow", "file-diff"].map(
      (icon): [string, string] => [MenuIds.scmTitle, icon],
    ),
  ])("refuses the %s icon '%s' on that toolbar, with a dev warning", (menuId, icon) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // A command id of its own per menu: the registry warns once per refused entry.
    const id = `acme.icons.${`${menuId}${icon}`.replace(/[^a-z]/gi, "")}`;
    contribute("acme.icons", {
      commands: [{ command: id, title: "Reserved icon", icon }],
      menus: { [menuId]: [{ command: id, group: "acme@0" }] },
    });
    const items = runtime.menus.resolve(menuId, { lookup });
    expect(items.map((item) => item.id)).not.toContain(id);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`uses the icon "${icon}"`));
  });

  it("keeps a third party's icon the host doesn't draw on that toolbar", () => {
    contribute("acme.icons", {
      commands: [{ command: "acme.icons.ok", title: "Ordinary icon", icon: "bot" }],
      menus: { [MenuIds.chatInput]: [{ command: "acme.icons.ok", group: "acme@0" }] },
    });
    const items = runtime.menus.resolve(MenuIds.chatInput, { lookup });
    expect(items.map((item) => item.id)).toContain("acme.icons.ok");
  });

  it("keeps a reserved icon on a menu that doesn't draw it as a toolbar control", () => {
    contribute("acme.icons", {
      commands: [{ command: "acme.icons.plus", title: "Plus in a list", icon: "plus" }],
      menus: { [MenuIds.chatInputAdd]: [{ command: "acme.icons.plus", group: "acme@0" }] },
    });
    const items = runtime.menus.resolve(MenuIds.chatInputAdd, { lookup });
    expect(items.map((item) => item.id)).toContain("acme.icons.plus");
  });
});

describe("a product's replacement in a toolbar", () => {
  it("draws in its built-in's place, among the built-ins in their order", () => {
    // The chat extension's own manifest, so the message toolbar has its built-in items.
    const builtIns = new MenuRegistry();
    const { contributions } = parseContributions("omnigent.chat", chatManifest.contributes, {
      builtIn: true,
    });
    builtIns.addExtension("omnigent.chat", contributions, { builtIn: true });
    const { contributions: acme } = parseContributions("acme.replace", {
      commands: [{ command: "acme.replace.copy", title: "Acme copy" }],
    });
    builtIns.addExtension("acme.replace", acme);
    const product = policy({ replace: { "omnigent.chat.copyMessage": "acme.replace.copy" } });
    const items = builtIns.resolve(MenuIds.chatMessageTitle, {
      lookup: messageLookup,
      product: product.get(),
    });
    const expected = items
      .filter((item) => item.builtIn || item.replacesBuiltIn === true)
      .map((item) => (item.builtIn ? `built-in-${item.id}` : item.id));
    expect(items.some((item) => item.replacesBuiltIn === true)).toBe(true);
    const { container } = render(
      <ToolbarItems
        menuId={MenuIds.chatMessageTitle}
        items={items}
        args={{ sessionId: "sess_x", messageId: "msg_1", role: "assistant" }}
        overrides={{}}
        renderBuiltIn={(item) => (
          <button type="button" data-testid={`built-in-${item.id}`}>
            built-in
          </button>
        )}
        overflowLabel="More message actions"
      />,
    );
    const drawn = Array.from(
      container.querySelectorAll("[data-testid^='built-in-'], [data-menu-item]"),
    ).map((node) => node.getAttribute("data-testid") ?? node.getAttribute("data-menu-item"));
    expect(drawn).toEqual(expected);
    // The copy's place is the built-in copy's: the replacement is not after the last built-in.
    expect(drawn.indexOf("acme.replace.copy")).toBeLessThan(drawn.length - 1);
  });
});

describe("a disabled toolbar", () => {
  it("disables the third-party buttons, and their clicks run nothing", async () => {
    const run = command("acme.toolbar.disabled");
    contribute("acme.toolbar", {
      commands: [{ command: "acme.toolbar.disabled", title: "Gated tool", icon: "bot" }],
      menus: { [MenuIds.chatInput]: [{ command: "acme.toolbar.disabled", group: "acme@0" }] },
    });
    drawToolbar(MenuIds.chatInput, { disabled: true });
    const button = screen.getByRole("button", { name: "Gated tool" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("keeps the third-party buttons enabled while the composer is enabled", async () => {
    const run = command("acme.toolbar.enabled");
    contribute("acme.toolbar", {
      commands: [{ command: "acme.toolbar.enabled", title: "Open tool", icon: "bot" }],
      menus: { [MenuIds.chatInput]: [{ command: "acme.toolbar.enabled", group: "acme@0" }] },
    });
    drawToolbar(MenuIds.chatInput);
    fireEvent.click(screen.getByRole("button", { name: "Open tool" }));
    await vi.waitFor(() => expect(run).toHaveBeenCalledWith(SESSION));
  });
});

describe("a click's re-check under the drawing mount's policy", () => {
  it("runs the entry its mount draws, though the window's active policy hides it", async () => {
    const run = command("acme.toolbar.scoped");
    contribute("acme.toolbar", {
      commands: [{ command: "acme.toolbar.scoped", title: "Scoped tool", icon: "bot" }],
      menus: { [MenuIds.chatInput]: [{ command: "acme.toolbar.scoped", group: "acme@0" }] },
    });
    // The window's policy (what a click read before the fix) hides it on this menu; this mount's
    // doesn't. (`hiddenCommands` is window-wide by design, so it isn't the case here.)
    standaloneProductMenus.set(
      mergeProductMenuConfigs([
        parseProductMenus({ hidden: [`${MenuIds.chatInput}:acme.toolbar.scoped`] }, "window"),
      ]) ?? null,
    );
    const mountB = policy({});
    const scopeB: WorkbenchScope = {
      ...standaloneWorkbenchScope,
      id: "mount-b",
      productMenus: mountB,
    };
    drawToolbar(MenuIds.chatInput, { scope: scopeB, product: mountB });
    fireEvent.click(screen.getByRole("button", { name: "Scoped tool" }));
    await vi.waitFor(() => expect(run).toHaveBeenCalledWith(SESSION));
  });

  it("refuses the entry in the mount whose policy hides it, while the window's shows it", async () => {
    const run = command("acme.toolbar.hidden");
    contribute("acme.toolbar", {
      commands: [{ command: "acme.toolbar.hidden", title: "Hidden here", icon: "bot" }],
      menus: { [MenuIds.chatInput]: [{ command: "acme.toolbar.hidden", group: "acme@0" }] },
    });
    // The window's policy shows it; mount A hides it, so mount A draws nothing for it.
    const mountA = policy({ hidden: [`${MenuIds.chatInput}:acme.toolbar.hidden`] });
    const scopeA: WorkbenchScope = {
      ...standaloneWorkbenchScope,
      id: "mount-a",
      productMenus: mountA,
    };
    const { container } = drawToolbar(MenuIds.chatInput, { scope: scopeA, product: mountA });
    expect(within(container).queryByRole("button", { name: "Hidden here" })).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });
});
