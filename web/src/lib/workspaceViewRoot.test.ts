import { afterEach, describe, expect, it } from "vitest";
import {
  checkViewRoot,
  isUnderViewRoot,
  MAX_VIEW_ROOT_LENGTH,
  viewRootOf,
} from "./workspaceViewRoot";
import { readSessionWorkspaceState, SESSION_WORKSPACE_STATE_KEY } from "./sessionWorkspaceState";

afterEach(() => localStorage.clear());

describe("checkViewRoot", () => {
  it("keeps workspace-relative folders, drops trailing slashes, and clears on empty", () => {
    expect(checkViewRoot("universe")).toEqual({ ok: true, value: "universe" });
    expect(checkViewRoot("universe/apps/")).toEqual({ ok: true, value: "universe/apps" });
    expect(checkViewRoot("a//")).toEqual({ ok: true, value: "a" });
    expect(checkViewRoot("")).toEqual({ ok: true, value: undefined });
    expect(checkViewRoot("with space/ünïcode.d")).toEqual({
      ok: true,
      value: "with space/ünïcode.d",
    });
  });

  it("refuses what is not a workspace-relative folder", () => {
    expect(checkViewRoot(undefined)).toEqual({ ok: false, problem: "notString" });
    expect(checkViewRoot(3)).toEqual({ ok: false, problem: "notString" });
    expect(checkViewRoot("/etc")).toEqual({ ok: false, problem: "absolute" });
    expect(checkViewRoot("a\\b")).toEqual({ ok: false, problem: "backslash" });
    expect(checkViewRoot("a/../b")).toEqual({ ok: false, problem: "dotSegment" });
    expect(checkViewRoot("..")).toEqual({ ok: false, problem: "dotSegment" });
    expect(checkViewRoot("a/./b")).toEqual({ ok: false, problem: "dotSegment" });
    expect(checkViewRoot("a/%2e%2e/b")).toEqual({ ok: false, problem: "dotSegment" });
    expect(checkViewRoot("a/%2e%2e%2fb")).toEqual({ ok: false, problem: "escapedSeparator" });
    expect(checkViewRoot("a/%2fb")).toEqual({ ok: false, problem: "escapedSeparator" });
    expect(checkViewRoot("a/%5cb")).toEqual({ ok: false, problem: "escapedSeparator" });
    expect(checkViewRoot("a//b")).toEqual({ ok: false, problem: "emptySegment" });
    expect(checkViewRoot("a\nb")).toEqual({ ok: false, problem: "control" });
    expect(checkViewRoot("a‮b")).toEqual({ ok: false, problem: "control" });
  });

  it("caps the length at 1024 characters as set", () => {
    const longest = "a".repeat(MAX_VIEW_ROOT_LENGTH);
    expect(checkViewRoot(longest)).toEqual({ ok: true, value: longest });
    expect(checkViewRoot(`${longest}a`)).toEqual({ ok: false, problem: "tooLong" });
  });

  it("keeps only valid values for a session", () => {
    expect(viewRootOf("universe/")).toBe("universe");
    expect(viewRootOf("../x")).toBeUndefined();
    expect(viewRootOf(undefined)).toBeUndefined();
  });
});

describe("isUnderViewRoot", () => {
  it("is every path without a view root, and strictly inside one with it", () => {
    expect(isUnderViewRoot("anything/x", undefined)).toBe(true);
    expect(isUnderViewRoot("universe/apps/x.ts", "universe/apps")).toBe(true);
    expect(isUnderViewRoot("universe/apps", "universe/apps")).toBe(false);
    expect(isUnderViewRoot("universe/appsx/y.ts", "universe/apps")).toBe(false);
    expect(isUnderViewRoot("apps/x.ts", "universe/apps")).toBe(false);
  });
});

describe("the session store", () => {
  it("drops an invalid stored view root when it is read", () => {
    const stored = [{ id: "s1", state: { viewRoot: "../escape", open: true } }];
    localStorage.setItem(SESSION_WORKSPACE_STATE_KEY, JSON.stringify(stored));
    expect(readSessionWorkspaceState("s1")).toEqual({ open: true });
  });

  it("keeps a valid stored view root", () => {
    const stored = [{ id: "s1", state: { viewRoot: "universe/apps" } }];
    localStorage.setItem(SESSION_WORKSPACE_STATE_KEY, JSON.stringify(stored));
    expect(readSessionWorkspaceState("s1")).toEqual({ viewRoot: "universe/apps" });
  });
});
