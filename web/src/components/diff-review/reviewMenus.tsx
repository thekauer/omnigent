// The diff review's file and folder menus as the `scm/*` menus (menus plan MN10). A review's
// actions are the built-in items of `scm/resourceState/context` (a file's header "..." and its
// changed-files row) and `scm/resourceFolder/context` (a folder row); each action is drawn by its
// own markup, in the menu's order, with the third parties' entries after it. The review offers its
// actions to the `omnigent.scm.*` commands while the menu is up, and the menu's `when` keys say
// which actions it lists now.
import { createContext, type ReactNode, useContext, useEffect, useRef } from "react";

import changesManifest from "@/builtinExtensions/omnigent.changes/package.json";
import { SessionActionMenuItem } from "@/components/SessionActionMenuItem";
import { BuiltInMenuRows, resolveBuiltInMenu, useMountProductMenus } from "@/menus/builtInMenuList";
import { ToolbarItems } from "@/menus/ToolbarItems";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import { type ReviewFileMenuRow, setReviewFileMenu } from "@/workbench/reviewFileCommands";
import { useWorkbenchScope } from "@/workbench/workbenchScope";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";

import type { DiffReviewFileAction } from "./diffReviewFileAction";
import type { DiffReviewFile } from "./diffReviewModel";

export const REVIEW_FILE_MENU = "scm/resourceState/context";
export const REVIEW_FOLDER_MENU = "scm/resourceFolder/context";
export const REVIEW_TOOLBAR_MENU = "scm/title";

/** The built-in items the review's menus draw: the `omnigent.changes` manifest's `scm/*` entries. */
export const REVIEW_MENU_SOURCE = {
  extensionId: "omnigent.changes",
  contributes: changesManifest.contributes,
};

/** The token of a review drawn without a provider: all of them share it (none is told apart). */
const DEFAULT_REVIEW_TOKEN: object = Object.freeze({});

/**
 * Which diff source a review shows: the `omnigent.diffSource` key. Only `changes` is drawn today
 * (the Changes review); `pullRequest` is reserved for a pull request review that draws these menus.
 */
export const ReviewDiffSource = createContext<"changes" | "pullRequest" | undefined>(undefined);

/** One review instance's identity, so its offers aren't mixed with another review's (see reviewFileCommands). */
export const ReviewToken = createContext<object>(DEFAULT_REVIEW_TOKEN);

/**
 * The command name each review action runs, by the action's id (`DiffReviewFileAction.id`). */
const COMMAND_NAME_BY_ACTION: Readonly<Record<string, string>> = Object.freeze({
  "markdown-diff-view": "toggleRich",
  "open-in-new-tab": "openInNewTab",
  "view-file": "viewFile",
  "open-on-code-host": "openOnCodeHost",
  "copy-path": "copyPath",
  "copy-relative-path": "copyRelativePath",
  "copy-previous-path": "copyPreviousPath",
  "copy-link": "copyLink",
  reveal: "reveal",
  "open-in-vscode": "openInVSCode",
  "open-in-cursor": "openInCursor",
  // "open" and "open-as-root" are not listed: the review opens files itself, and it lists no roots.
  "collapse-folder": "toggleFolder",
  "expand-folder": "toggleFolder",
});

/** The command an action is, by name (`omnigent.scm.<name>`), or undefined for an unlisted id. */
export function reviewCommandNameOf(action: DiffReviewFileAction): string | undefined {
  return COMMAND_NAME_BY_ACTION[action.id];
}

function commandIdOf(action: DiffReviewFileAction): string | undefined {
  const name = reviewCommandNameOf(action);
  return name === undefined ? undefined : `omnigent.scm.${name}`;
}

/** The menu's `omnigent.scm.can*` keys: each command whose action the menu lists now. */
export function reviewMenuKeys(
  actions: readonly DiffReviewFileAction[],
  diffSource: string | undefined,
): Record<string, ContextKeyValue> {
  const keys: Record<string, ContextKeyValue> = { "omnigent.diffSource": diffSource ?? "" };
  for (const action of actions) {
    const name = reviewCommandNameOf(action);
    if (name !== undefined)
      keys[`omnigent.scm.can${name[0]!.toUpperCase()}${name.slice(1)}`] = true;
  }
  return keys;
}

/** The rows the review offers the commands: each action by its command's name. */
export function reviewMenuRows(actions: readonly DiffReviewFileAction[]): ReviewFileMenuRow[] {
  const rows: ReviewFileMenuRow[] = [];
  for (const action of actions) {
    const name = reviewCommandNameOf(action);
    if (name === undefined) continue;
    rows.push({ name, disabled: action.disabledReason !== undefined, run: action.run });
  }
  return rows;
}

/**
 * Offers `actions` to the review commands for `path` while the surface drawing them is mounted
 * (the same mount), with the latest actions.
 */
export function useReviewFileOffers(path: string, actions: readonly DiffReviewFileAction[]): void {
  const mount = useWorkbenchScope();
  const review = useContext(ReviewToken);
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(
    () => setReviewFileMenu(path, review, mount, () => reviewMenuRows(latest.current)),
    [path, review, mount],
  );
}

/** The `{ path, previousPath, change }` args of a changed file's menu (its `scm/resourceState/context`). */
export function reviewFileArgs(path: string, file: DiffReviewFile | undefined): object {
  return Object.freeze({
    path,
    ...(file?.previousPath ? { previousPath: file.previousPath } : {}),
    change: file?.change ?? "modified",
  });
}

/**
 * The entries of a review menu as the surface lists them now: the built-in items the menu's
 * `when` keys leave (`listed` are the actions it lists), and the third parties' entries.
 */
export function useReviewMenu(
  menuId: string,
  listed: readonly DiffReviewFileAction[],
  diffSource: string | undefined,
): { items: readonly ResolvedMenuItem[]; keys: Readonly<Record<string, ContextKeyValue>> } {
  const keys = reviewMenuKeys(listed, diffSource);
  const product = useMountProductMenus();
  const items = resolveBuiltInMenu(menuId, REVIEW_MENU_SOURCE, keys, product);
  return { items, keys };
}

/**
 * A review menu's rows: the actions in the menu's order (each drawn with its own markup, through
 * `renderAction`), then the third parties' entries after a separator.
 */
export function ReviewActionRows({
  menuId,
  items,
  keys,
  listed,
  args,
  renderAction,
}: {
  menuId: string;
  items: readonly ResolvedMenuItem[];
  keys: Readonly<Record<string, ContextKeyValue>>;
  listed: readonly DiffReviewFileAction[];
  args: object;
  renderAction?: (action: DiffReviewFileAction) => ReactNode;
}): ReactNode {
  const byCommand = new Map<string, DiffReviewFileAction>();
  for (const action of listed) {
    const id = commandIdOf(action);
    if (id !== undefined) byCommand.set(id, action);
  }
  return (
    <BuiltInMenuRows
      menuId={menuId}
      items={items}
      args={args}
      overrides={keys}
      family="dropdown"
      renderBuiltIn={(item: ResolvedMenuItem) => {
        const action = byCommand.get(item.id);
        return action ? (renderAction ?? reviewActionItem)(action) : null;
      }}
    />
  );
}

/**
 * A review menu's entries, resolved where the menu is drawn: a surface mounts this only while its
 * menu is open, so a closed header or row resolves nothing.
 */
export function ReviewMenuContent({
  menuId,
  listed,
  args,
}: {
  menuId: string;
  listed: readonly DiffReviewFileAction[];
  args: object;
}): ReactNode {
  const diffSource = useContext(ReviewDiffSource);
  const { items, keys } = useReviewMenu(menuId, listed, diffSource);
  if (items.length === 0) return null;
  return <ReviewActionRows menuId={menuId} items={items} keys={keys} listed={listed} args={args} />;
}

/** A review action's menu row: its icon, label, why it can't run, and where it goes. */
export function reviewActionItem(action: DiffReviewFileAction): ReactNode {
  const { id, label, icon: Icon, disabledReason, link, run } = action;
  return (
    <SessionActionMenuItem key={id} disabledReason={disabledReason} link={link} onSelect={run}>
      <Icon />
      {label}
    </SessionActionMenuItem>
  );
}

const NO_TOOLBAR_ARGS: object = Object.freeze({});

/**
 * The diff review toolbar's third-party controls (`scm/title`): none in stock, so nothing draws
 * until a third party contributes. The built-in toolbar stays in its markup (held back).
 */
export function ReviewToolbarContributions(): ReactNode {
  const diffSource = useContext(ReviewDiffSource);
  const keys: Record<string, ContextKeyValue> = { "omnigent.diffSource": diffSource ?? "" };
  const product = useMountProductMenus();
  const items = resolveBuiltInMenu(REVIEW_TOOLBAR_MENU, REVIEW_MENU_SOURCE, keys, product);
  if (items.length === 0) return null;
  return (
    <ToolbarItems
      menuId={REVIEW_TOOLBAR_MENU}
      items={items}
      args={NO_TOOLBAR_ARGS}
      overrides={keys}
      renderBuiltIn={() => null}
      overflowLabel="More review actions"
    />
  );
}
