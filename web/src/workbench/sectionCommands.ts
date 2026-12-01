// Built-in section commands (menus plan MN5): `omnigent.project.<action>` for the Projects section
// header's menu (sort, expand and collapse all, select sessions) and its New project button. They
// take no project; the mounted header runs them and offers only what its menu offers now, so a
// command refuses while the header isn't mounted or the action isn't offered.
import { useLayoutEffect, useRef } from "react";

import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";

export type ProjectSortOrder = "alphabetical" | "manual";

/** The actions the Projects header offers now, by the plan's names; each is optional. */
export interface SectionActions {
  /** Sets the project order; the Sort submenu's radio. */
  readonly sortBy?: (order: ProjectSortOrder) => void;
  readonly expandAll?: () => void;
  readonly collapseAll?: () => void;
  readonly selectSessions?: () => void;
  /** Opens the New project dialog. */
  readonly newProject?: () => void;
}

export type SectionActionName = keyof SectionActions;

export const SECTION_ACTION_NAMES: readonly SectionActionName[] = Object.freeze([
  "sortBy",
  "expandAll",
  "collapseAll",
  "selectSessions",
  "newProject",
]);

const SORT_ORDERS: ReadonlySet<string> = new Set<ProjectSortOrder>(["alphabetical", "manual"]);

/** The command that runs `action` for the Projects header. */
export function sectionCommandId(action: SectionActionName): string {
  return `omnigent.project.${action}`;
}

/** The headers offering actions, newest last; the newest mounted one runs. */
const surfaces: (() => SectionActions)[] = [];

/** Offers the actions `current` returns while the Projects header is mounted. */
export function setSectionActions(current: () => SectionActions): () => void {
  surfaces.push(current);
  return () => {
    const index = surfaces.indexOf(current);
    if (index >= 0) surfaces.splice(index, 1);
  };
}

/** The `{ order }` a sort command gets: a sort order, or a refusal. */
export function sortOrderArg(command: string, args: unknown): ProjectSortOrder {
  const order =
    typeof args === "object" && args !== null && !Array.isArray(args)
      ? (args as Record<string, unknown>).order
      : undefined;
  if (typeof order !== "string" || !SORT_ORDERS.has(order)) {
    throw new TypeError(`${command} needs { order: "alphabetical" | "manual" }`);
  }
  return order as ProjectSortOrder;
}

/**
 * Runs `action` on the newest mounted header that offers it; refuses when none does (or none is
 * mounted).
 */
export async function runSectionAction(
  command: string,
  action: SectionActionName,
  args: unknown,
): Promise<void> {
  if (surfaces.length === 0) throw new Error(`${command}: the projects section is not shown here`);
  if (action === "sortBy") {
    const order = sortOrderArg(command, args);
    for (let index = surfaces.length - 1; index >= 0; index -= 1) {
      const sortBy = surfaces[index]?.().sortBy;
      if (sortBy) {
        sortBy(order);
        return;
      }
    }
  } else {
    for (let index = surfaces.length - 1; index >= 0; index -= 1) {
      const run = surfaces[index]?.()[action] as (() => void) | undefined;
      if (run) {
        run();
        return;
      }
    }
  }
  throw new Error(`${command}: not offered here`);
}

/** Registers the section commands as built-in commands; returns their removal. */
export function registerSectionCommands(commands: CommandRegistry): Disposable {
  return Disposable.from(
    ...SECTION_ACTION_NAMES.map((action) => {
      const id = sectionCommandId(action);
      return commands.register(
        BUILT_IN_COMMAND_OWNER,
        id,
        (args: unknown) => runSectionAction(id, action, args),
        { builtIn: true },
      );
    }),
  );
}

/** Offers `actions` (the header's latest) while it is mounted. */
export function useSectionCommandActions(actions: SectionActions): void {
  const latest = useRef(actions);
  latest.current = actions;
  useLayoutEffect(() => setSectionActions(() => latest.current), []);
}
