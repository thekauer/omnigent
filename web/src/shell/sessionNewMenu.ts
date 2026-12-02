// The Sessions "+" menu hook (menus plan MN5): `session/new` entries for the place, with the args
// a command gets (`{ projectId }` when a project is in scope). The "+" stays a plain button while
// no entries exist; drawing contributed entries as a split button is held back for the user.
import sessionsManifest from "@/builtinExtensions/omnigent.sessions/package.json";
import { type BuiltInMenuSource, resolveBuiltInMenu } from "@/menus/builtInMenuList";
import { MenuIds } from "@/menus/menuItems";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import type { ProductMenusConfig } from "@/menus/productMenus";

const SESSIONS_SOURCE: BuiltInMenuSource = {
  extensionId: "omnigent.sessions",
  contributes: sessionsManifest.contributes,
};

/** The `session/new` entries for the place, and the args their commands get. */
export function resolveSessionNewMenu(
  facts: { projectId?: string } = {},
  product?: ProductMenusConfig,
): {
  readonly items: readonly ResolvedMenuItem[];
  readonly args: { readonly projectId?: string };
} {
  const items = resolveBuiltInMenu(MenuIds.sessionNew, SESSIONS_SOURCE, {}, product);
  const args = facts.projectId === undefined ? {} : { projectId: facts.projectId };
  return { items, args };
}
