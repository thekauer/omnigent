import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import {
  keybindingText,
  MENU_BUNDLES,
  MenuEntries,
  type MenuViewEntry,
  OverflowMenu,
  shownEntry,
} from "./MenuView";

afterEach(cleanup);

function entries(runs: string[]): MenuViewEntry[] {
  return [
    {
      id: "acme.tools.more",
      title: "More",
      group: "1_more",
      keybinding: ["Ctrl", "Alt", "Y"],
      run: () => void runs.push("more"),
      alt: {
        id: "acme.tools.moreAlt",
        title: "More alternately",
        run: () => void runs.push("alt"),
      },
    },
    {
      id: "acme.tools.gated",
      title: "Gated",
      group: "1_more",
      enabled: false,
      run: () => void runs.push("gated"),
    },
    {
      id: "acme.tools.pin",
      title: "Pin",
      group: "2_state",
      toggled: true,
      run: () => void runs.push("pin"),
    },
    {
      id: "other.ext.go",
      title: "Go",
      group: "~other.ext",
      provenance: "Other",
      run: () => void runs.push("go"),
    },
  ];
}

async function openOverflow(runs: string[]) {
  render(<OverflowMenu menuId="view/title" entries={entries(runs)} />);
  await userEvent.click(screen.getByRole("button", { name: "More actions" }));
  return screen.getByRole("menu");
}

describe("MenuView", () => {
  it("draws nothing for a toolbar without overflow entries", () => {
    const { container } = render(<OverflowMenu menuId="view/title" entries={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("subscribes to no Alt listener for overflow menus without entries (stock bubbles)", () => {
    const add = vi.spyOn(window, "addEventListener");
    const { container } = render(
      <div>
        {Array.from({ length: 50 }, (_, index) => (
          <OverflowMenu key={index} menuId="chat/message/title" entries={[]} />
        ))}
      </div>,
    );
    expect(container.querySelector("[data-menu-overflow]")).toBeNull();
    expect(add.mock.calls.filter(([type]) => type === "keydown")).toEqual([]);
    add.mockRestore();
  });

  it("subscribes to the Alt listeners once an overflow menu has entries", () => {
    const add = vi.spyOn(window, "addEventListener");
    render(<OverflowMenu menuId="view/title" entries={entries([])} />);
    expect(add.mock.calls.filter(([type]) => type === "keydown")).toHaveLength(1);
    add.mockRestore();
  });

  it("draws the overflow's groups with separators, hooks, toggles, disabled rows, keys and provenance", async () => {
    const menu = await openOverflow([]);
    expect(menu).toHaveAttribute("data-menu", "view/title");
    expect(screen.getByRole("button", { name: "More actions", hidden: true })).toHaveAttribute(
      "data-menu-overflow",
      "view/title",
    );
    const ids = [...menu.querySelectorAll("[data-menu-item]")].map((row) =>
      row.getAttribute("data-menu-item"),
    );
    expect(ids).toEqual(["acme.tools.more", "acme.tools.gated", "acme.tools.pin", "other.ext.go"]);
    expect(menu.querySelectorAll('[role="separator"]')).toHaveLength(2);
    expect(screen.getByRole("menuitem", { name: /More/ })).toHaveTextContent("Ctrl+Alt+Y");
    expect(screen.getByRole("menuitem", { name: /Gated/ })).toHaveAttribute("data-disabled");
    expect(screen.getByRole("menuitemcheckbox", { name: /Pin/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitem", { name: /Go/ })).toHaveTextContent("GoOther");
  });

  it("runs an entry, and its alt while Alt is held", async () => {
    const runs: string[] = [];
    await openOverflow(runs);
    act(() => {
      fireEvent.keyDown(window, { key: "Alt", altKey: true });
    });
    const alt = screen.getByRole("menuitem", { name: /More alternately/ });
    expect(alt).toHaveAttribute("data-menu-item", "acme.tools.moreAlt");
    fireEvent.click(alt);
    expect(runs).toEqual(["alt"]);
    act(() => {
      fireEvent.keyUp(window, { key: "Alt", altKey: false });
    });
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /^More/ }));
    expect(runs).toEqual(["alt", "more"]);
  });

  it("draws the same rows in a context menu", () => {
    const run = vi.fn();
    render(
      <ContextMenu>
        <ContextMenuTrigger>target</ContextMenuTrigger>
        <ContextMenuContent data-menu="acme/context">
          <MenuEntries
            entries={[{ id: "acme.tools.run", title: "Run", group: "", run }]}
            bundle={MENU_BUNDLES.context}
            altHeld={false}
          />
        </ContextMenuContent>
      </ContextMenu>,
    );
    fireEvent.contextMenu(screen.getByText("target"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Run" }));
    expect(run).toHaveBeenCalledOnce();
  });

  it("shows only the alt's own state while Alt is held, never the primary's", () => {
    const primary: MenuViewEntry = {
      id: "acme.tools.run",
      title: "Run",
      group: "",
      enabled: false,
      keybinding: ["Ctrl", "Y"],
      run: () => undefined,
      alt: { id: "acme.tools.runAlt", title: "Run alternately", run: () => undefined },
    };
    const shown = shownEntry(primary, true);
    expect(shown.id).toBe("acme.tools.runAlt");
    expect(shown.enabled).toBeUndefined();
    expect(shown.keybinding).toBeUndefined();
    expect(shownEntry(primary, false)).toBe(primary);
  });

  it("names a third party's submenu in the menu", async () => {
    render(
      <OverflowMenu
        menuId="view/title"
        entries={[
          {
            id: "other.ext.sort",
            title: "Sort",
            group: "",
            provenance: "Other",
            run: () => undefined,
            items: [{ id: "other.ext.byName", title: "By name", group: "", run: () => undefined }],
          },
        ]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getByRole("menuitem", { name: /Sort/ })).toHaveTextContent("SortOther");
  });

  it("joins key caps per platform", () => {
    expect(keybindingText(["⌘", "⇧", "Y"], true)).toBe("⌘⇧Y");
    expect(keybindingText(["Ctrl", "Shift", "Y"], false)).toBe("Ctrl+Shift+Y");
  });
});
