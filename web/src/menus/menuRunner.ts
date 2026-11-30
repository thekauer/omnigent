// Runs one menu entry (menus plan, "Args and context"): the entry is resolved again at the
// click under the surface's context keys, so an entry whose `when` stopped holding, whose
// command's `enablement` doesn't hold, or whose `alt` is gone runs nothing; the menu's args
// go as the command's first argument, a frozen JSON copy, and the surface's keys are
// overrides of that evaluation only, never written to the window's store.
import { toPlainJson } from "@/vscodeExtensions/commands";
import type { MenuContext, MenuRegistry, ResolvedMenuItem } from "./menuRegistry";

/** A frozen JSON copy of `value`: what a command gets from a menu. */
export function frozenArgs(value: unknown): unknown {
  return deepFreeze(toPlainJson(value, "menu arguments"));
}

function deepFreeze(value: unknown): unknown {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

/** Which entry to run: its path of ids (a submenu's id, then the entry's), and the `alt`. */
export interface MenuEntryTarget {
  readonly menuId: string;
  readonly path: readonly string[];
  /** The entry's `alt` instead of its command (Alt held). */
  readonly alt?: boolean;
}

/** The entry at `path` among `items`, if it is still drawn. */
export function findMenuEntry(
  items: readonly ResolvedMenuItem[],
  path: readonly string[],
): ResolvedMenuItem | undefined {
  let level: readonly ResolvedMenuItem[] | undefined = items;
  let found: ResolvedMenuItem | undefined;
  for (const id of path) {
    found = level?.find((item) => item.id === id && item.active);
    if (!found) return undefined;
    level = found.items;
  }
  return found;
}

/**
 * The command a click on `target` runs now, with its extension, or why it runs nothing: the
 * entry isn't drawn any more, it has no such `alt`, or its command isn't enabled.
 */
export function menuEntryCommand(
  registry: MenuRegistry,
  target: MenuEntryTarget,
  context: MenuContext,
): { command: string; extensionId: string } | { refused: string } {
  const entry = findMenuEntry(
    registry.resolve(target.menuId, { ...context, includeInactive: false }),
    target.path,
  );
  if (!entry || entry.command === "") return { refused: "the entry is no longer in the menu" };
  const command = target.alt ? entry.alt : entry;
  if (!command) return { refused: "the entry has no alternative command" };
  if (!command.enabled) return { refused: `'${command.command}' is not enabled` };
  return { command: command.command, extensionId: entry.extensionId };
}

/** Runs a menu entry's command with the menu's args; resolves `false` when it ran nothing. */
export async function runMenuEntry(
  registry: MenuRegistry,
  target: MenuEntryTarget,
  context: MenuContext,
  args: unknown,
  execute: (
    command: string,
    args: readonly unknown[],
    caller: { extensionId: string },
  ) => Promise<unknown>,
): Promise<boolean> {
  const resolved = menuEntryCommand(registry, target, context);
  if ("refused" in resolved) return false;
  await execute(resolved.command, args === undefined ? [] : [frozenArgs(args)], {
    extensionId: resolved.extensionId,
  });
  return true;
}
