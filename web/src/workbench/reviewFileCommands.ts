// Built-in diff review file commands (menus plan MN10): `omnigent.scm.<name>` take `{ path }` and
// run the action a review's file menu (or its folder row's) offers for that path, in the active
// mount. Surface-only, as the workspace tab commands are: a review registers the actions it offers
// while its menu is drawn, so a command for a path no open review offers is refused.
import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";
import { MountedSurfaces } from "@/workbench/mountedSurfaces";
import { activeWorkbenchScope } from "@/workbench/workbenchScope";

export const REVIEW_COMMAND_PREFIX = "omnigent.scm.";

/** The commands, by name, and the context key the menus' `when` reads (whether the surface lists it). */
export const REVIEW_FILE_COMMANDS: readonly { readonly name: string; readonly key: string }[] =
  Object.freeze(
    [
      "toggleRich",
      "openInNewTab",
      "viewFile",
      "openOnCodeHost",
      "copyPath",
      "copyRelativePath",
      "copyPreviousPath",
      "copyLink",
      "reveal",
      "openInVSCode",
      "openInCursor",
      "toggleFolder",
    ].map((name) => ({ name, key: `omnigent.scm.can${name[0]!.toUpperCase()}${name.slice(1)}` })),
  );

/** A row a review offers for a path: the command's name, whether it can run now, and what it runs. */
export interface ReviewFileMenuRow {
  readonly name: string;
  readonly disabled: boolean;
  readonly run: () => void;
}

const MAX_PATH = 4096;

/** The `{ path }` a review command gets: a non-empty string, or a refusal. */
export function reviewPathArg(command: string, args: unknown): string {
  const record =
    typeof args === "object" && args !== null && !Array.isArray(args)
      ? (args as Record<string, unknown>)
      : {};
  const path = record.path;
  if (typeof path !== "string" || path === "" || path.length > MAX_PATH) {
    throw new TypeError(`${command} needs { path }`);
  }
  return path;
}

const reviewMenus = new MountedSurfaces<readonly ReviewFileMenuRow[]>();

/** Offers `current`'s rows for `path` while the review's menu for it drawn in `mount` is up; returns its removal. */
export function setReviewFileMenu(
  path: string,
  mount: object,
  current: () => readonly ReviewFileMenuRow[],
): () => void {
  return reviewMenus.register(path, mount, current);
}

/** Runs `name` on `path` from the active mount's review offering it; refuses where none does. */
export function runReviewFileCommand(command: string, name: string, args: unknown): void {
  const path = reviewPathArg(command, args);
  if (!REVIEW_FILE_COMMANDS.some((entry) => entry.name === name)) {
    throw new Error(`${command}: no such review command`);
  }
  for (const current of reviewMenus.offering(path, activeWorkbenchScope())) {
    const row = current().find((item) => item.name === name);
    if (!row) continue;
    if (row.disabled) throw new Error(`${command}: the file can't do this now`);
    row.run();
    return;
  }
  throw new Error(`${command}: the file is not open in a review here`);
}

/** Registers every `omnigent.scm.<name>` review command as a built-in command. */
export function registerReviewFileCommands(commands: CommandRegistry): Disposable {
  return Disposable.from(
    ...REVIEW_FILE_COMMANDS.map(({ name }) =>
      commands.register(
        BUILT_IN_COMMAND_OWNER,
        `${REVIEW_COMMAND_PREFIX}${name}`,
        async (args) => runReviewFileCommand(`${REVIEW_COMMAND_PREFIX}${name}`, name, args),
        { builtIn: true },
      ),
    ),
  );
}
