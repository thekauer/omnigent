import { describe, expect, it } from "vitest";

import { resolveBuiltInMenu } from "@/menus/builtInMenuList";
import type { ProductMenusConfig } from "@/menus/productMenus";
import { FILE_ROW_COMMANDS, fileCommandId } from "@/workbench/fileCommands";
import { FILES_MENU_SOURCE, fileNameKeys } from "./fileMenuSource";

function rowKeys(shown: readonly string[]): Record<string, boolean> {
  return Object.fromEntries(FILE_ROW_COMMANDS.map((row) => [row.key, shown.includes(row.name)]));
}

describe("fileNameKeys", () => {
  it("reads the file name and its extension, with the dot", () => {
    expect(fileNameKeys("src/auth/tokens.py")).toEqual({
      resourceFilename: "tokens.py",
      resourceExtname: ".py",
    });
  });

  it("gives no extension for a dotfile or a name without one", () => {
    expect(fileNameKeys(".env")).toEqual({ resourceFilename: ".env", resourceExtname: "" });
    expect(fileNameKeys("Makefile")).toEqual({ resourceFilename: "Makefile", resourceExtname: "" });
  });
});

describe("the Files row menu's built-in items", () => {
  const ids = (keys: Record<string, boolean>, product?: ProductMenusConfig) =>
    resolveBuiltInMenu("explorer/context", FILES_MENU_SOURCE, keys, product).map((item) => item.id);

  it("list today's items in today's order, with no separators between them", () => {
    const all = FILE_ROW_COMMANDS.map((row) => row.name);
    const items = resolveBuiltInMenu("explorer/context", FILES_MENU_SOURCE, rowKeys(all));
    expect(items.map((item) => item.id)).toEqual(
      FILE_ROW_COMMANDS.map((row) => fileCommandId(row.name)),
    );
    expect(new Set(items.map((item) => item.groupName))).toEqual(new Set(["a"]));
    expect(items.every((item) => item.builtIn)).toBe(true);
  });

  it("omit the items the surface doesn't offer for this row", () => {
    expect(ids(rowKeys(["copyPath", "reveal"]))).toEqual([
      fileCommandId("copyPath"),
      fileCommandId("reveal"),
    ]);
  });

  it("are hidden by a product's hidden entry for the menu", () => {
    const all = FILE_ROW_COMMANDS.map((row) => row.name);
    const hidden = ids(rowKeys(all), {
      hidden: ["explorer/context:omnigent.files.copyLink"],
    } as ProductMenusConfig);
    expect(hidden).not.toContain(fileCommandId("copyLink"));
    expect(hidden).toContain(fileCommandId("copyPath"));
  });
});
