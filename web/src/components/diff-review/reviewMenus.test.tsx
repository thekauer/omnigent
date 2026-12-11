// The diff review's file and folder menus as the `scm/*` menus (menus plan MN10): stock lists
// today's actions in today's order (no separators, no third-party entries), the `omnigent.scm.can*`
// keys say which actions a menu lists, and every action the review can offer has a command.
import { describe, expect, it } from "vitest";

import { fileCommands, type FileCommandFacts } from "@/shell/fileCommands/model";
import { resolveBuiltInMenu } from "@/menus/builtInMenuList";
import type { DiffReviewFileAction } from "./diffReviewFileAction";
import {
  REVIEW_FILE_MENU,
  REVIEW_FOLDER_MENU,
  REVIEW_MENU_SOURCE,
  reviewCommandNameOf,
  reviewFileArgs,
  reviewMenuKeys,
  reviewMenuRows,
} from "./reviewMenus";
import { REVIEW_FILE_COMMANDS } from "@/workbench/reviewFileCommands";

/** An action as a review offers it: only its id matters to the mapping. */
const action = (id: string): DiffReviewFileAction =>
  ({ id, label: id, icon: () => null, run: () => {} }) as unknown as DiffReviewFileAction;

/** The stock header's list for a changed file with every action offered, in the order the review builds it. */
const STOCK_FILE_ORDER = [
  "markdown-diff-view",
  "open-in-new-tab",
  "view-file",
  "open-on-code-host",
  "copy-path",
  "copy-relative-path",
  "copy-previous-path",
  "copy-link",
  "reveal",
  "open-in-vscode",
  "open-in-cursor",
];

function listedKeys(ids: readonly string[]) {
  return reviewMenuKeys(ids.map(action), "changes");
}

function menuOrder(menuId: string, ids: readonly string[]): string[] {
  const keys = listedKeys(ids);
  return resolveBuiltInMenu(menuId, REVIEW_MENU_SOURCE, keys).map((item) => item.id);
}

describe("review file menu, stock", () => {
  it("lists every offered action in stock order", () => {
    expect(menuOrder(REVIEW_FILE_MENU, STOCK_FILE_ORDER)).toEqual(
      STOCK_FILE_ORDER.map((id) => `omnigent.scm.${reviewCommandNameOf(action(id))}`),
    );
  });

  it("lists only what the review offers now", () => {
    expect(menuOrder(REVIEW_FILE_MENU, ["view-file", "copy-path"])).toEqual([
      "omnigent.scm.viewFile",
      "omnigent.scm.copyPath",
    ]);
    expect(menuOrder(REVIEW_FILE_MENU, [])).toEqual([]);
  });

  it("draws the built-in items in one group (no separators, as stock)", () => {
    const items = resolveBuiltInMenu(
      REVIEW_FILE_MENU,
      REVIEW_MENU_SOURCE,
      listedKeys(STOCK_FILE_ORDER),
    );
    expect(new Set(items.map((item) => item.groupName))).toEqual(new Set(["a"]));
    expect(items.every((item) => item.builtIn === true)).toBe(true);
  });

  it("keeps a copy-path hidden from the menu when the header copies it (the keys)", () => {
    const keys = listedKeys(STOCK_FILE_ORDER.filter((id) => id !== "copy-path"));
    expect(keys["omnigent.scm.canCopyPath"]).toBeUndefined();
    expect(keys["omnigent.scm.canCopyRelativePath"]).toBe(true);
  });

  it("the folder menu lists the toggle, then the copy actions", () => {
    expect(
      menuOrder(REVIEW_FOLDER_MENU, ["collapse-folder", "copy-path", "copy-relative-path"]),
    ).toEqual([
      "omnigent.scm.toggleFolder",
      "omnigent.scm.copyPath",
      "omnigent.scm.copyRelativePath",
    ]);
    expect(menuOrder(REVIEW_FOLDER_MENU, ["expand-folder"])).toEqual(["omnigent.scm.toggleFolder"]);
  });
});

describe("review actions and commands", () => {
  it("every action the review can list for a file has a review command", () => {
    const facts: FileCommandFacts = {
      directory: false,
      deleted: false,
      relativePath: "src/a.ts",
      absolutePath: "/w/src/a.ts",
      openable: true,
      newTabOpenable: true,
      rootable: true,
      linkable: true,
      shareOffered: false,
      share: { available: false },
      revealable: true,
      fileManager: "Finder",
      editors: ["vscode", "cursor"],
      codeHostLink: { label: "Open on GitHub", url: "https://example.invalid/a" },
      previousPath: "src/old.ts",
    };
    const ids = fileCommands(facts).map((command) => command.id);
    // `open`, `open-as-root` and `share` are not review actions (the review opens files itself,
    // lists no roots, and offers no share link).
    const reviewable = ids.filter(
      (id) => id !== "open" && id !== "open-as-root" && id !== "share",
    );
    for (const id of reviewable) {
      expect(reviewCommandNameOf(action(id)), id).toBeDefined();
    }
    expect(REVIEW_FILE_COMMANDS.map(({ name }) => name).length).toBe(12);
  });

  it("maps the review's own actions and the folder toggle", () => {
    expect(reviewCommandNameOf(action("view-file"))).toBe("viewFile");
    expect(reviewCommandNameOf(action("markdown-diff-view"))).toBe("toggleRich");
    expect(reviewCommandNameOf(action("expand-folder"))).toBe("toggleFolder");
    expect(reviewCommandNameOf(action("not-an-action"))).toBeUndefined();
  });

  it("offers rows by command name, disabled when the action is", () => {
    const rows = reviewMenuRows([
      { ...action("copy-link"), disabledReason: "Needs a session" } as DiffReviewFileAction,
      action("reveal"),
    ]);
    expect(rows.map(({ name, disabled }) => [name, disabled])).toEqual([
      ["copyLink", true],
      ["reveal", false],
    ]);
  });

  it("the args are a frozen { path, previousPath?, change }", () => {
    expect(reviewFileArgs("src/a.ts", undefined)).toEqual({ path: "src/a.ts", change: "modified" });
    expect(Object.isFrozen(reviewFileArgs("src/a.ts", undefined))).toBe(true);
  });
});
