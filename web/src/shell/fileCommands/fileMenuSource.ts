// The Files menus' built-in items: the `omnigent.files` manifest's `explorer/context` and
// `editor/title` entries, read as the registry reads a built-in extension's contributions.
import filesManifest from "@/builtinExtensions/omnigent.files/package.json";

/** The built-in extension whose Files menu items the Files rows and the file viewer draw. */
export const FILES_MENU_SOURCE = {
  extensionId: "omnigent.files",
  contributes: filesManifest.contributes,
};

/** The `when` context keys a file's menus read from its path (VS Code's `resourceFilename`, `resourceExtname`). */
export function fileNameKeys(path: string): { resourceFilename: string; resourceExtname: string } {
  const name = path.split("/").at(-1) ?? "";
  const dot = name.lastIndexOf(".");
  return { resourceFilename: name, resourceExtname: dot > 0 ? name.slice(dot) : "" };
}
