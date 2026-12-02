// The Projects section header's menu (menus plan MN5): the `conversations/section/title` entries of
// `omnigent.projects`. The header draws each built-in item's markup (`renderBuiltIn`); its New
// project entry is the header's inline button, and the rest sit in the "..." menu.
import type { ReactNode } from "react";

import projectsManifest from "@/builtinExtensions/omnigent.projects/package.json";
import {
  BuiltInMenuRows,
  type BuiltInMenuSource,
  resolveBuiltInMenu,
} from "@/menus/builtInMenuList";
import { MenuIds } from "@/menus/menuItems";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import type { ProductMenusConfig } from "@/menus/productMenus";
import type { ContextKeyValue } from "@/vscodeExtensions/contextKeys";
import { sectionCommandId } from "@/workbench/sectionCommands";

/** The facts the Projects header's menu reads, as its context keys. */
export interface ProjectSectionFacts {
  /** The "..." is shown at all (the header has something to organize). */
  readonly menu: boolean;
  readonly canSort: boolean;
  readonly canExpandAll: boolean;
  readonly canCollapseAll: boolean;
  readonly canSelect: boolean;
}

/** The section menu's context keys (`omnigent.conversationSection`, `omnigent.projects.*`). */
export function projectSectionKeys(
  facts: ProjectSectionFacts,
): Readonly<Record<string, ContextKeyValue>> {
  return {
    "omnigent.conversationSection": "projects",
    "omnigent.projects.menu": facts.menu,
    "omnigent.projects.canSort": facts.canSort,
    "omnigent.projects.canExpandAll": facts.canExpandAll,
    "omnigent.projects.canCollapseAll": facts.canCollapseAll,
    "omnigent.projects.canSelect": facts.canSelect,
  };
}

const PROJECTS_SOURCE: BuiltInMenuSource = {
  extensionId: "omnigent.projects",
  contributes: projectsManifest.contributes,
};

/** The header's entries, resolved: its inline navigation items and the "..." items, in order. */
export function resolveProjectSectionMenu(
  facts: ProjectSectionFacts,
  product?: ProductMenusConfig,
): {
  readonly inline: readonly ResolvedMenuItem[];
  readonly overflow: readonly ResolvedMenuItem[];
} {
  const items = resolveBuiltInMenu(
    MenuIds.conversationSectionTitle,
    PROJECTS_SOURCE,
    projectSectionKeys(facts),
    product,
  );
  // The navigation group is the header's own inline buttons; third-party entries stay in "...".
  const isInline = (item: ResolvedMenuItem) => item.builtIn && item.groupName === "navigation";
  return {
    inline: items.filter(isInline),
    overflow: items.filter((item) => !isInline(item)),
  };
}

/** The "..." menu's rows: the built-in items through `renderBuiltIn`, third-party entries after. */
export function ProjectSectionMenuRows({
  items,
  facts,
  renderBuiltIn,
}: {
  items: readonly ResolvedMenuItem[];
  facts: ProjectSectionFacts;
  renderBuiltIn: (item: ResolvedMenuItem) => ReactNode;
}): ReactNode {
  return (
    <BuiltInMenuRows
      menuId={MenuIds.conversationSectionTitle}
      items={items}
      args={{}}
      overrides={projectSectionKeys(facts)}
      family="dropdown"
      renderBuiltIn={renderBuiltIn}
    />
  );
}

/** The built-in items' ids, for the header's markup. */
export const SECTION_ITEM_IDS = Object.freeze({
  sortBy: sectionCommandId("sortBy"),
  expandAll: sectionCommandId("expandAll"),
  collapseAll: sectionCommandId("collapseAll"),
  selectSessions: sectionCommandId("selectSessions"),
  newProject: sectionCommandId("newProject"),
});
