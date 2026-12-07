// @vitest-environment node
import { describe, expect, it } from "vitest";
import { type LayoutItem, planComposerItems } from "./composerItemsLayout";

const items: LayoutItem[] = [
  { key: "jira", priority: 20, group: "links", width: 80 },
  { key: "safe", priority: 10, group: "links", width: 120 },
  { key: "cost", priority: 5, group: undefined, width: 60 },
  { key: "low", priority: 1, group: undefined, width: 40 },
];
const summaries = new Map([["links", { full: 36, icon: 20 }]]);

function describePlan(available: number) {
  const plan = planComposerItems(items, summaries, available, 4);
  return {
    units: plan.units.map((unit) =>
      unit.kind === "item"
        ? unit.key
        : `${unit.group}${unit.iconOnly ? ":icon" : ""}[${unit.keys.join(",")}]`,
    ),
    hidden: plan.hidden,
  };
}

describe("planComposerItems", () => {
  it("draws every item when they fit", () => {
    // 80 + 120 + 60 + 40 + 3 gaps.
    expect(describePlan(312)).toEqual({ units: ["jira", "safe", "cost", "low"], hidden: [] });
  });

  it("collapses the group into its summary first, where its first item was", () => {
    expect(describePlan(311)).toEqual({
      units: ["links[jira,safe]", "cost", "low"],
      hidden: [],
    });
  });

  it("then hides ungrouped items by priority, then keeps the summary's icon only", () => {
    // Summary 36 + cost 60 + low 40 + 2 gaps = 144.
    expect(describePlan(143)).toEqual({ units: ["links[jira,safe]", "cost"], hidden: ["low"] });
    expect(describePlan(99)).toEqual({ units: ["links[jira,safe]"], hidden: ["cost", "low"] });
    expect(describePlan(30)).toEqual({
      units: ["links:icon[jira,safe]"],
      hidden: ["cost", "low"],
    });
  });

  it("hides the summaries last, and nothing is left with no room", () => {
    expect(describePlan(0)).toEqual({ units: [], hidden: ["jira", "safe", "cost", "low"] });
  });

  it("collapses the group with the lowest top priority first", () => {
    const two: LayoutItem[] = [
      { key: "a1", priority: 50, group: "a", width: 100 },
      { key: "b1", priority: 10, group: "b", width: 100 },
      { key: "b2", priority: 9, group: "b", width: 100 },
    ];
    const widths = new Map([
      ["a", { full: 30, icon: 20 }],
      ["b", { full: 30, icon: 20 }],
    ]);
    const plan = planComposerItems(two, widths, 250, 4);
    expect(plan.units.map((unit) => (unit.kind === "item" ? unit.key : unit.group))).toEqual([
      "a1",
      "b",
    ]);
  });
});
