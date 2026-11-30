import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SIDEBAR_VIEW,
  readSidebarViewPreferences,
  writeSidebarViewPreferences,
} from "./sidebarViewPreferences";
import {
  LAYOUT_SLOTS,
  LAYOUT_STATE_STORAGE_KEY,
  LayoutStateStore,
  standaloneLayoutState as layoutState,
} from "@/workbench/layoutState";

const seed = (value: unknown) => layoutState.set(LAYOUT_SLOTS.conversationsView, value);

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("sidebarViewPreferences", () => {
  it("defaults when nothing is stored", () => {
    expect(readSidebarViewPreferences(layoutState)).toEqual(DEFAULT_SIDEBAR_VIEW);
  });

  it.each(["status", "created", "updated", "harness"] as const)(
    "round-trips %s grouping",
    (grouping) => {
      const view = { grouping, ordering: "created", show: ["updated", "branch"] } as const;
      writeSidebarViewPreferences(view, layoutState);
      expect(readSidebarViewPreferences(layoutState)).toEqual(view);
    },
  );

  it("restores saved Status grouping from the key it was kept in before the layout state", () => {
    localStorage.setItem(
      "omnigent:sidebar-view",
      JSON.stringify({ grouping: "status", ordering: "created", show: ["branch"] }),
    );
    expect(readSidebarViewPreferences(layoutState)).toEqual({
      grouping: "status",
      ordering: "created",
      show: ["branch"],
    });
    expect(localStorage.getItem("omnigent:sidebar-view")).toBeNull();
    expect(localStorage.getItem(LAYOUT_STATE_STORAGE_KEY)).toContain('"grouping":"status"');
  });

  it("falls back per field on unknown or corrupt values", () => {
    seed({ grouping: "project", ordering: "status", show: ["pr", "branch", 3] });
    expect(readSidebarViewPreferences(layoutState)).toEqual({
      grouping: "default",
      ordering: "updated",
      show: ["branch"],
    });

    localStorage.clear();
    localStorage.setItem("omnigent:sidebar-view", "{not json");
    expect(readSidebarViewPreferences(layoutState)).toEqual(DEFAULT_SIDEBAR_VIEW);
  });

  it("round-trips a Custom order and drops a malformed one", () => {
    const custom = { base: "created", since: 100, ids: ["b", "a"] } as const;
    writeSidebarViewPreferences(
      { grouping: "status", ordering: "custom", show: [], custom },
      layoutState,
    );
    expect(readSidebarViewPreferences(layoutState)).toMatchObject({ ordering: "custom", custom });

    seed({ ordering: "custom", custom: { base: "custom", since: 1, ids: [] } });
    expect(readSidebarViewPreferences(layoutState)).toEqual(DEFAULT_SIDEBAR_VIEW);
    seed({ ordering: "custom", custom: { base: "updated", since: 1, ids: ["a", 2, "a"] } });
    expect(readSidebarViewPreferences(layoutState).custom?.ids).toEqual(["a"]);
  });

  it("treats unreadable or full storage as defaults without throwing", () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage is disabled", "SecurityError");
    });
    expect(readSidebarViewPreferences(layoutState)).toEqual(DEFAULT_SIDEBAR_VIEW);
    expect(getItem).toHaveBeenCalledWith(LAYOUT_STATE_STORAGE_KEY);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    expect(() => writeSidebarViewPreferences(DEFAULT_SIDEBAR_VIEW, layoutState)).not.toThrow();
  });

  it("normalizes show fields to menu order", () => {
    seed({ show: ["branch", "updated", "branch"] });
    expect(readSidebarViewPreferences(layoutState).show).toEqual(["updated", "branch"]);
  });
});

describe("sidebarViewPreferences per mount", () => {
  it("keep each mount's list preferences in its own layout state", () => {
    const embed = new LayoutStateStore();
    embed.setScope("embed:/lists");
    const custom = { base: "created" as const, since: 1, ids: ["a"] };

    writeSidebarViewPreferences({ grouping: "harness", ordering: "created", show: [] }, embed);

    expect(readSidebarViewPreferences(embed)).toMatchObject({
      grouping: "harness",
      ordering: "created",
    });
    expect(readSidebarViewPreferences(layoutState)).toEqual(DEFAULT_SIDEBAR_VIEW);
    writeSidebarViewPreferences({ ...DEFAULT_SIDEBAR_VIEW, custom }, layoutState);
    expect(readSidebarViewPreferences(embed).grouping).toBe("harness");
  });
});
