// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createExtensionApi } from "./api";
import {
  ComposerItemAlignment,
  ComposerItemRegistry,
  MAX_COMPOSER_ITEM_ROWS,
  MAX_COMPOSER_ITEMS_PER_EXTENSION,
  checkComposerTooltip,
  composerPlainText,
  declaredGroupOf,
  matchesHostText,
  readsLikeHostChip,
} from "./composerItems";
import { parseContributions } from "./contributions";
import { hostServices } from "./testServices";

const { Left, Right, BeforeModelPicker } = ComposerItemAlignment;

function shown(registry: ComposerItemRegistry): string[] {
  return registry.getSnapshot().items.map((item) => item.key);
}

describe("ComposerItemRegistry", () => {
  it("keeps a number as a checked copy, republished only when its value changes", () => {
    const registry = new ComposerItemRegistry();
    const item = registry.create("acme.tools", "cost", BeforeModelPicker, 1);
    expect(item.alignment).toBe(BeforeModelPicker);
    item.text = "$1.23";
    item.show();
    item.number = { value: 1.234, format: { style: "currency", currency: "USD" } };
    expect(registry.getSnapshot().items[0]).toMatchObject({
      alignment: BeforeModelPicker,
      number: { value: 1.234, format: { style: "currency", currency: "USD" } },
    });
    const before = registry.getSnapshot();
    item.number = { value: 1.234, format: { style: "currency", currency: "USD" } };
    expect(registry.getSnapshot()).toBe(before);
    // A value that is not finite is refused: the item shows its text.
    item.number = { value: Number.NaN };
    expect(registry.getSnapshot().items[0].number).toBeUndefined();
    item.number = undefined;
    expect(registry.getSnapshot().items[0].number).toBeUndefined();
  });

  it("shows an item after show() once it has text or an icon, and publishes updates", () => {
    const registry = new ComposerItemRegistry();
    const listener = vi.fn();
    registry.subscribe(listener);
    const item = registry.create("acme.tools", "jira", Left, 5);
    expect(item.id).toBe("acme.tools:jira");
    item.show();
    expect(shown(registry)).toEqual([]);
    item.icon = "ticket";
    expect(shown(registry)).toEqual(["acme.tools:jira"]);
    item.text = "ABC-1";
    item.tone = "warning";
    expect(registry.getSnapshot().items[0]).toMatchObject({
      text: "ABC-1",
      icon: "ticket",
      tone: "warning",
      priority: 5,
    });
    const before = registry.getSnapshot();
    item.text = "ABC-1";
    expect(registry.getSnapshot()).toBe(before);
    item.hide();
    expect(shown(registry)).toEqual([]);
    item.show();
    item.dispose();
    expect(shown(registry)).toEqual([]);
    const calls = listener.mock.calls.length;
    item.text = "after";
    item.show();
    expect(listener).toHaveBeenCalledTimes(calls);
  });

  it("orders left before right, higher priority further left, then by key", () => {
    const registry = new ComposerItemRegistry();
    const make = (id: string, alignment: number, priority: number) => {
      const item = registry.create("acme.tools", id, alignment, priority);
      item.text = id;
      item.show();
    };
    make("right-low", Right, 1);
    make("left-low", Left, 1);
    make("right-high", Right, 9);
    make("left-high", Left, 9);
    make("b-tie", Left, 1);
    expect(shown(registry)).toEqual([
      "acme.tools:left-high",
      "acme.tools:b-tie",
      "acme.tools:left-low",
      "acme.tools:right-high",
      "acme.tools:right-low",
    ]);
  });

  it("caps an extension's items and suffixes duplicate ids", () => {
    const registry = new ComposerItemRegistry();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const first = registry.create("acme.tools", "same", Left, 0);
    const second = registry.create("acme.tools", "same", Left, 0);
    expect(second.id).toBe("acme.tools:same#2");
    for (let index = 2; index < MAX_COMPOSER_ITEMS_PER_EXTENSION; index += 1) {
      registry.create("acme.tools", `item${index}`, Left, 0);
    }
    const past = registry.create("acme.tools", "past", Left, 0);
    past.text = "never";
    past.show();
    expect(shown(registry)).not.toContain(past.id);
    // Another extension has its own cap.
    const other = registry.create("other.ext", "one", Left, 0);
    other.text = "ok";
    other.show();
    expect(shown(registry)).toEqual(["other.ext:one"]);
    first.dispose();
    warn.mockRestore();
  });

  it("sanitizes text: one line, control and bidi characters dropped, capped", () => {
    const registry = new ComposerItemRegistry();
    const item = registry.create("acme.tools", "x", Left, 0);
    item.text = "AB‮C\u0007-1\nnext";
    item.show();
    expect(registry.getSnapshot().items[0]?.text).toBe("ABC-1 next");
    item.text = "x".repeat(80);
    expect(Array.from(registry.getSnapshot().items[0]!.text)).toHaveLength(32);
    expect(composerPlainText("a​b⁦c", 10)).toBe("abc");
  });

  it("refuses text that reads like a host chip and host chip icons", () => {
    const registry = new ComposerItemRegistry();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const item = registry.create("acme.tools", "x", Left, 0);
    item.show();
    for (const text of ["#123", "!42", "3 PRs", "1 PR", "＃１２", "#l2", "42%", "PR unavailable"]) {
      item.text = text;
      expect(shown(registry), text).toEqual([]);
    }
    item.text = "ABC-123";
    item.icon = "git-branch";
    expect(registry.getSnapshot().items[0]).toMatchObject({ text: "ABC-123", icon: undefined });
    item.icon = "folder";
    expect(registry.getSnapshot().items[0]?.icon).toBeUndefined();
    item.icon = "no-such-icon";
    expect(registry.getSnapshot().items[0]?.icon).toBeUndefined();
    expect(readsLikeHostChip("Jira 3")).toBe(false);
    // Other scripts' digits and Greek look-alikes.
    expect(readsLikeHostChip("#\u09e7\u09e8")).toBe(true);
    expect(readsLikeHostChip("3 \u03c1Rs")).toBe(true);
    item.accessibilityInformation = { label: "#12" };
    expect(registry.getSnapshot().items[0]?.accessibilityLabel).toBeUndefined();
    warn.mockRestore();
  });

  it("matches the host's own texts by skeleton", () => {
    expect(matchesHostText("Main", ["main"])).toBe(true);
    expect(matchesHostText("feature-l", ["feature_1"])).toBe(true);
    expect(matchesHostText("ABC-1", ["main", "my-repo"])).toBe(false);
    expect(matchesHostText("", ["", "main"])).toBe(false);
  });

  it("checks list tooltips: rows capped, plain, commands copied", () => {
    const args = [{ url: "https://example.com" }];
    const checked = checkComposerTooltip({
      title: "Tickets‮",
      rows: [...Array.from({ length: 30 }, (_, index) => ({ label: `row ${index}` }))].map(
        (row, index) =>
          index === 0
            ? {
                ...row,
                icon: "git-pull-request",
                description: "d".repeat(200),
                command: { command: "acme.tools.open", arguments: args },
              }
            : row,
      ),
    });
    expect(checked.tooltip).toBeUndefined();
    expect(checked.tooltipList?.title).toBe("Tickets");
    expect(checked.tooltipList?.rows).toHaveLength(MAX_COMPOSER_ITEM_ROWS);
    const first = checked.tooltipList!.rows[0]!;
    expect(first.icon).toBeUndefined();
    expect(Array.from(first.description!)).toHaveLength(120);
    expect(first.command).toEqual({ command: "acme.tools.open", arguments: args });
    expect(first.command!.arguments).not.toBe(args);
    expect(Object.isFrozen(first.command)).toBe(true);
    expect(checkComposerTooltip("x".repeat(300)).tooltip).toHaveLength(200);
    expect(checkComposerTooltip({ rows: [{ label: "" }] }).tooltipList).toBeUndefined();
  });

  it("takes only the extension's own declared groups", () => {
    const registry = new ComposerItemRegistry();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const remove = registry.registerGroups("acme.tools", [
      { id: "acme.tools.links", extensionId: "acme.tools", label: "Links", icon: "paperclip" },
      { id: "other.ext.links", extensionId: "other.ext", label: "Theirs", icon: undefined },
    ]);
    const item = registry.create("acme.tools", "x", Left, 0);
    item.text = "ABC-1";
    item.group = "acme.tools.links";
    item.show();
    const snapshot = registry.getSnapshot();
    expect(declaredGroupOf(snapshot.items[0]!, snapshot.groups)?.label).toBe("Links");
    expect(snapshot.groups.has("other.ext.links")).toBe(false);
    item.group = "other.ext.links";
    expect(registry.getSnapshot().items[0]?.group).toBeUndefined();
    remove();
    item.group = "acme.tools.links";
    const after = registry.getSnapshot();
    expect(declaredGroupOf(after.items[0]!, after.groups)).toBeUndefined();
    warn.mockRestore();
  });

  it("keeps each extension's groups its own, even under another's id prefix", () => {
    const registry = new ComposerItemRegistry();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    registry.registerGroups("acme", [
      { id: "acme.tools.links", extensionId: "acme", label: "Squatter", icon: undefined },
    ]);
    registry.registerGroups("acme.tools", [
      { id: "acme.tools.links", extensionId: "acme.tools", label: "Links", icon: undefined },
    ]);
    const item = registry.create("acme.tools", "x", Left, 0);
    item.text = "ABC-1";
    item.group = "acme.tools.links";
    item.show();
    const snapshot = registry.getSnapshot();
    expect(declaredGroupOf(snapshot.items[0]!, snapshot.groups)?.label).toBe("Links");
    warn.mockRestore();
  });

  it("are what window.createComposerItem makes, removed when the extension stops", () => {
    const composerItems = new ComposerItemRegistry();
    const services = hostServices({ composerItems });
    const handle = createExtensionApi("acme.tools", services, vi.fn());
    expect(handle.api.ComposerItemAlignment.Right).toBe(2);
    const item = handle.api.window.createComposerItem(
      "jira",
      handle.api.ComposerItemAlignment.Left,
      3,
    );
    expect(item.id).toBe("acme.tools:jira");
    item.text = "ABC-1";
    item.show();
    const anonymous = handle.api.window.createComposerItem(handle.api.ComposerItemAlignment.Right);
    expect(anonymous.alignment).toBe(2);
    expect(shown(composerItems)).toEqual(["acme.tools:jira"]);
    handle.dispose();
    expect(shown(composerItems)).toEqual([]);
  });
});

describe("contributes.composerItemGroups and composerItems", () => {
  it("parses groups under the extension's id, capped at three, with allowed icons", () => {
    const { contributions, warnings } = parseContributions("acme.tools", {
      composerItemGroups: [
        { id: "acme.tools.links", label: "Links", icon: "paperclip" },
        { id: "other.links", label: "Not mine" },
        { id: "acme.tools.branchy", label: "Branchy", icon: "git-branch" },
        { id: "acme.tools.c", label: "C" },
        { id: "acme.tools.d", label: "D" },
      ],
    });
    expect(contributions.composerItemGroups.map((group) => group.id)).toEqual([
      "acme.tools.links",
      "acme.tools.branchy",
    ]);
    expect(contributions.composerItemGroups[1]?.icon).toBeUndefined();
    expect(warnings.join("\n")).toMatch(/at most 3/);
  });

  it("takes built-in composer items from built-ins only", () => {
    const raw = { composerItems: [{ builtInItem: "pullRequests", priority: 7 }] };
    expect(parseContributions("acme.tools", raw).contributions.composerItems).toEqual([]);
    expect(
      parseContributions("omnigent.pull-requests", raw, { builtIn: true }).contributions
        .composerItems,
    ).toEqual([{ builtInItem: "pullRequests", alignment: Left, priority: 7 }]);
  });
});
