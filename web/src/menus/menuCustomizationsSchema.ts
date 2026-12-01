// `workbench.menus.customizations` in the settings JSON editor (menus plan MN3): its schema from
// the menus and entries registered now (completion of menu ids and, per menu, its command and
// submenu ids; hovers saying what each is), and its checks (malformed values, unknown menu ids,
// an id or pattern that names nothing in its menu, a malformed `group@order`).
import type { SettingsSchemaNode } from "@/configuration/settingsSchema";
import { matchesIdPattern } from "@/workbench/productLayout";
import { MenuIds, registeredMenus } from "./menuItems";
import { type MenuCustomizationProblem, parseMenuCustomizations } from "./menuCustomizations";
import { keyOfEntry, type MenuRegistry } from "./menuRegistry";

/** The schema keeps at most this many ids per menu, so a crowded menu can't swell it. */
const MAX_SCHEMA_IDS_PER_MENU = 200;

interface MenuIdInfo {
  readonly id: string;
  readonly title: string;
  readonly extensionId: string;
  /** False for the side bar navigation's built-in rows: they keep their place. */
  readonly orderable: boolean;
}

interface MenuInfo {
  readonly id: string;
  readonly description: string;
  /** Every id of its entries now, uncapped (the schema offers the first ones). */
  readonly ids: readonly MenuIdInfo[];
}

type MenuItem = Parameters<typeof keyOfEntry>[0];

const menusByRegistry = new WeakMap<MenuRegistry, { version: number; menus: MenuInfo[] }>();

/** Every menu (registered menus, then submenus) and the ids of its entries now, once each. */
export function customizableMenus(registry: MenuRegistry): MenuInfo[] {
  const cached = menusByRegistry.get(registry);
  if (cached?.version === registry.getVersion()) return cached.menus;
  const titleOf = (id: string, submenu: boolean) =>
    (submenu ? registry.submenu(id)?.label : registry.commandInfo(id)?.title) ?? id;
  const idsOf = (
    menuId: string,
    entries: readonly {
      readonly extensionId: string;
      readonly builtIn?: boolean;
      readonly item: MenuItem;
    }[],
  ): MenuIdInfo[] => {
    const seen = new Map<string, MenuIdInfo>();
    for (const { extensionId, builtIn = false, item } of entries) {
      const id = keyOfEntry(item);
      if (seen.has(id)) continue;
      seen.set(id, {
        id,
        title: titleOf(id, item.submenu !== undefined),
        extensionId,
        orderable: !(builtIn && menuId === MenuIds.sidebarNavigation),
      });
    }
    return [...seen.values()];
  };
  // The palette lists every extension's command, entry or not.
  const paletteCommands = registry
    .declaredCommands()
    .filter((info) => !info.builtIn)
    .map((info) => ({
      extensionId: info.extensionId,
      item: { command: info.command } as MenuItem,
    }));
  const menus: MenuInfo[] = registeredMenus().map((descriptor) => ({
    id: descriptor.id,
    description: descriptor.description ?? `The ${descriptor.id} menu.`,
    ids: idsOf(
      descriptor.id,
      descriptor.id === MenuIds.commandPalette
        ? paletteCommands
        : registry.entriesOf(descriptor.id),
    ),
  }));
  for (const id of registry.submenuIds()) {
    const submenu = registry.submenu(id);
    if (!submenu) continue;
    const owner = registry.submenuOwner(id) ?? "";
    menus.push({
      id,
      description: `The submenu "${escapeMarkdown(submenu.label)}".`,
      ids: idsOf(
        id,
        submenu.items.map((item) => ({ extensionId: owner, item })),
      ),
    });
  }
  menusByRegistry.set(registry, { version: registry.getVersion(), menus });
  return menus;
}

/** An extension's text in a schema description: its markdown is escaped, not drawn. */
const escapeMarkdown = (text: string) => text.replace(/[\\`*_{}[\]()#+\-.!|<>]/g, "\\$&");

function idLabel(info: MenuIdInfo): string {
  return `${escapeMarkdown(info.title)} (${escapeMarkdown(info.extensionId || "host")})`;
}

/**
 * The key's schema node: `base` (the registered setting's, with the product's lock) with a
 * property per menu, its `hidden` items offering its ids and its `order` keys them. The value
 * is checked by {@link menuCustomizationsDiagnostics}, not by the generic checks.
 */
export function menuCustomizationsSchema(
  base: SettingsSchemaNode | undefined,
  registry: MenuRegistry | undefined,
): SettingsSchemaNode {
  const menus = registry ? customizableMenus(registry) : [];
  const properties: Record<string, SettingsSchemaNode> = {};
  for (const menu of menus) {
    const offered = menu.ids.slice(0, MAX_SCHEMA_IDS_PER_MENU);
    const order: Record<string, SettingsSchemaNode> = {};
    for (const info of offered.filter((entry) => entry.orderable)) {
      order[info.id] = {
        type: "string",
        description: `${idLabel(info)}: its place, as \`group@order\`.`,
      };
    }
    properties[menu.id] = {
      type: "object",
      description: menu.description,
      properties: {
        hidden: {
          type: "array",
          description: "Entries not drawn in this menu: command or submenu ids, or `*` patterns.",
          items: {
            type: "string",
            enum: offered.map((info) => info.id),
            enumDescriptions: offered.map(idLabel),
          },
        },
        order: {
          type: "object",
          description:
            'New places for entries: `"<id>": "group@order"` (`navigation` is a toolbar\'s inline group).',
          properties: order,
        },
      },
    };
  }
  return {
    ...base,
    type: "object",
    checkedByService: true,
    properties,
  };
}

/** The problems of the key's value, each at its path under the key. */
export function menuCustomizationsDiagnostics(
  value: unknown,
  registry: MenuRegistry | undefined,
): MenuCustomizationProblem[] {
  const { menus, problems } = parseMenuCustomizations(value);
  if (!registry) return problems;
  const known = new Map(customizableMenus(registry).map((menu) => [menu.id, menu]));
  for (const [menuId, menu] of menus) {
    const info = known.get(menuId);
    if (!info) {
      problems.push({
        path: [menuId],
        message: `Unknown menu ${JSON.stringify(menuId)}.`,
        severity: "warning",
      });
      continue;
    }
    const ids = info.ids.map((entry) => entry.id);
    (menu.hidden ?? []).forEach((pattern, index) => {
      if (!ids.some((id) => matchesIdPattern(id, [pattern]))) {
        problems.push({
          path: [menuId, "hidden", String(menu.hiddenAt?.[index] ?? index)],
          message: `${JSON.stringify(pattern)} matches no entry of ${menuId}.`,
          severity: "warning",
        });
      }
    });
    for (const id of menu.order?.keys() ?? []) {
      const entry = info.ids.find((candidate) => candidate.id === id);
      if (!entry || !entry.orderable) {
        problems.push({
          path: [menuId, "order", id],
          message: entry
            ? `${JSON.stringify(id)} is a built-in row of ${menuId}: it keeps its place.`
            : `${JSON.stringify(id)} is no entry of ${menuId}.`,
          severity: "warning",
        });
      }
    }
  }
  return problems;
}
