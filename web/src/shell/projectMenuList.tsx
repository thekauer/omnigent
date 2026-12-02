// A project row's menu list (menus plan MN5): the `project/context` entries that the row's
// right-click and "..." draw. The built-in items come from the `omnigent.projects` manifest; the
// row draws each one's markup (`renderBuiltIn`), third-party entries through the shared renderer.
import { type ReactNode, useLayoutEffect, useRef } from "react";

import projectsManifest from "@/builtinExtensions/omnigent.projects/package.json";
import {
  BuiltInMenuRows,
  type BuiltInMenuSource,
  resolveBuiltInMenu,
} from "@/menus/builtInMenuList";
import { MenuIds } from "@/menus/menuItems";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";
import { type ProjectActions, setProjectActions } from "@/workbench/projectCommands";
import type { ProductMenusConfig } from "@/menus/productMenus";
import { useWorkbenchScope } from "@/workbench/workbenchScope";

/**
 * The facts a project row's menu reads: `omnigent.project.custom`, true for a first-class project
 * (it has an id), false for a label-only folder.
 */
export interface ProjectMenuFacts {
  readonly custom: boolean;
}

/** The project menu's context keys (`omnigent.project.*`). */
export function projectMenuKeys(
  facts: ProjectMenuFacts,
): Readonly<Record<string, ContextKeyValue>> {
  return { "omnigent.project.custom": facts.custom };
}

const PROJECTS_SOURCE: BuiltInMenuSource = {
  extensionId: "omnigent.projects",
  contributes: projectsManifest.contributes,
};

/** The project menu's entries for one row, resolved: built-in and third-party, in order. */
export function resolveProjectMenu(
  facts: ProjectMenuFacts,
  product?: ProductMenusConfig,
): readonly ResolvedMenuItem[] {
  return resolveBuiltInMenu(
    MenuIds.projectContext,
    PROJECTS_SOURCE,
    projectMenuKeys(facts),
    product,
  );
}

/**
 * A project menu's rows. Third-party entries run with `{ projectId }`; a label-only folder has no
 * id, so they run with no args and the commands that need one refuse.
 */
export function ProjectMenuRows({
  items,
  projectId,
  family,
  renderBuiltIn,
}: {
  items: readonly ResolvedMenuItem[];
  projectId: string | null;
  /** The Radix family the menu is drawn with. */
  family: "dropdown" | "context";
  /** The markup of a built-in item, by its id; the row's own. */
  renderBuiltIn: (item: ResolvedMenuItem) => ReactNode;
}): ReactNode {
  return (
    <BuiltInMenuRows
      menuId={MenuIds.projectContext}
      items={items}
      args={projectId === null ? {} : { projectId }}
      overrides={projectMenuKeys({ custom: projectId !== null })}
      family={family}
      renderBuiltIn={renderBuiltIn}
    />
  );
}

/**
 * Offers `actions` as the project's `omnigent.project.*` commands while the row is mounted. A
 * label-only folder has no id, so it offers none.
 */
export function useProjectCommandActions(projectId: string | null, actions: ProjectActions): void {
  const latest = useRef(actions);
  latest.current = actions;
  const mount = useWorkbenchScope();
  useLayoutEffect(
    () =>
      projectId === null ? undefined : setProjectActions(projectId, mount, () => latest.current),
    [projectId, mount],
  );
}
