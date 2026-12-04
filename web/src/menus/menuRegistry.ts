// The menu registry (VS Code's `MenuRegistry` and `IMenuService`, menus plan MN1): every
// extension's commands and menu entries, and each menu's entries resolved for one surface
// under its context keys. The rules: a command's title, icon, toggle and enablement come from
// its owner (the longest loaded extension id it starts with) or the host; one entry per
// command per menu (one whose `when` holds, then the owner's or a built-in's, never merely the
// first registered); caps per menu; a third party's title made to look like a built-in
// item's in the same menu is refused.
import { commandIdProblem } from "@/vscodeExtensions/commands";
import type { WhenClause } from "@/vscodeExtensions/when";
import {
  BUILT_IN_SUBMENU_TITLES,
  type BuiltInSubmenuKind,
  MAX_ENTRIES_PER_MENU,
  MAX_SUBMENU_DEPTH,
  type MenuItemContribution,
  menuDescriptor,
  type HostItemKind,
  type MenuItemTone,
  parseMenuGroup,
  type SubmenuContribution,
} from "./menuItems";
import {
  customizationOfMenu,
  customizedGroup,
  isHiddenByCustomization,
  type MenuCustomization,
  type MenuCustomizations,
  NO_MENU_CUSTOMIZATIONS,
} from "./menuCustomizations";
import { mixesScripts, titleSkeleton } from "./plainText";
import {
  productAllowsContribution,
  productHidesCommand,
  productHidesEntry,
  productLocksMenu,
  productReplacementOf,
} from "./productMenuRules";
import { activeProductMenus, type ProductMenusConfig } from "./productMenus";

/** A command as `contributes.commands` declares it. */
export interface MenuCommandContribution {
  readonly command: string;
  readonly title: string;
  readonly icon: string | undefined;
  /** When set, a button for the command is a toggle, pressed while this holds. */
  readonly toggled: WhenClause | undefined;
  /** VS Code's `category`: the palette shows `Category: Title`. */
  readonly category?: string;
  /** VS Code's `enablement`: the command is disabled everywhere while this doesn't hold. */
  readonly enablement?: WhenClause;
  /** `"omnigent.requiresArgs": true`: it needs a menu's args, so the palette doesn't list it. */
  readonly requiresArgs?: boolean;
  /**
   * `"omnigent.continuesInPalette": true`: its palette row runs with ⌘K still open, so a host
   * page the command opens (such as `workbench.action.selectTheme`'s) shows in its place.
   */
  readonly continuesInPalette?: boolean;
}

/** Host command namespaces: only built-in extensions title them. */
const HOST_COMMAND_PREFIXES = ["omnigent.", "workbench."];

/**
 * Titles of the controls the host draws itself (the views' "Open in" and filter toggle, the title
 * bar's layout toggles and command center, the account's Settings button, the session header's
 * Chat / Terminal modes and workspace rail), refused to a third party's entries in every menu.
 */
const HOST_DRAWN_TITLES: readonly string[] = [
  "Open in",
  "Files to include / exclude",
  "Toggle Primary Side Bar",
  "Toggle Secondary Side Bar",
  "Search or run a command",
  "Settings",
  // The session header's host-drawn view modes and workspace rail (mobile).
  "Chat",
  "Terminal",
  "Files",
  "Agents",
  "Shells",
  "Logs",
];

/** The skeletons of the host-drawn titles. */
const HOST_DRAWN_SKELETONS: readonly string[] = HOST_DRAWN_TITLES.map(titleSkeleton);

function isHostCommand(command: string): boolean {
  return HOST_COMMAND_PREFIXES.some((prefix) => command.startsWith(prefix));
}

/**
 * Whether `extensionId` owns `command`: its id starts with the extension's, and with no longer
 * loaded extension id (`acme.tools` doesn't own `acme.tools.admin.run` while `acme.tools.admin`
 * is loaded), as a setting key belongs to the longest loaded extension id.
 */
export function ownsCommand(
  extensionId: string,
  command: string,
  loaded: Iterable<string> = [],
): boolean {
  const owners = [...loaded];
  return commandIdProblem(extensionId, command, owners) === undefined;
}

interface CommandEntry {
  readonly extensionId: string;
  readonly builtIn: boolean;
  readonly command: MenuCommandContribution;
}

interface MenuEntry {
  readonly extensionId: string;
  readonly builtIn: boolean;
  /** A built-in entry the product replaced: it runs the replacement, drawn in its place. */
  readonly replacesBuiltIn?: true;
  /** The built-in command the replacement took the place of (its own target). */
  readonly replacedCommand?: string;
  readonly item: MenuItemContribution;
  /** Registration order, for ties. */
  readonly sequence: number;
}

interface SubmenuEntry {
  readonly extensionId: string;
  readonly builtIn: boolean;
  readonly submenu: SubmenuContribution;
}

/** One extension's part of the registry. */
export interface MenuContributions {
  readonly commands: readonly MenuCommandContribution[];
  readonly menus: Readonly<Record<string, readonly MenuItemContribution[]>>;
  readonly submenus: readonly SubmenuContribution[];
}

/** The surface a menu is resolved for. */
export interface MenuContext {
  /** The context keys, with the surface's own (`view`, `viewContainer`, ...) on top. */
  readonly lookup: (key: string) => unknown;
  /** The extension whose surface this is (a view's): its entries rank as the host's. */
  readonly surfaceOwner?: string;
  /** Also the entries whose `when` doesn't hold now (`active` false), for lists kept current. */
  readonly includeInactive?: boolean;
  /**
   * The product's menus policy of the mount the menu is drawn in; the window's active mount's
   * when unset.
   */
  readonly product?: ProductMenusConfig;
}

/** A command an entry shows, resolved. */
export interface ResolvedMenuCommand {
  readonly command: string;
  readonly title: string;
  readonly icon: string | undefined;
  /** Set for toggles: pressed or not. */
  readonly toggled: boolean | undefined;
  /** False while the command's `enablement` doesn't hold. */
  readonly enabled: boolean;
  readonly category: string | undefined;
}

export interface ResolvedMenuItem {
  /** The command or submenu id (or the built-in item's kind); unique within the menu. */
  readonly id: string;
  /** The command it runs; empty for a submenu or a built-in item. */
  readonly command: string;
  readonly submenu: string | undefined;
  readonly builtInItem: HostItemKind | undefined;
  /** A host-drawn dynamic submenu (`builtInSubmenu`); its id is `builtInSubmenu:<kind>`. */
  readonly builtInSubmenu: BuiltInSubmenuKind | undefined;
  readonly title: string;
  readonly icon: string | undefined;
  /** The entry's tooltip: only its command's owner's (or a built-in's). */
  readonly tooltip: string | undefined;
  readonly toggled: boolean | undefined;
  readonly enabled: boolean;
  readonly category: string | undefined;
  readonly tone: MenuItemTone | undefined;
  /** The entry's `group` as written, and its parts. */
  readonly group: string | undefined;
  readonly groupName: string;
  readonly order: number;
  /** VS Code's `alt`, resolved like the command. */
  readonly alt: ResolvedMenuCommand | undefined;
  /** A submenu's entries, resolved. */
  readonly items: readonly ResolvedMenuItem[] | undefined;
  readonly extensionId: string;
  readonly builtIn: boolean;
  /** A built-in entry the product replaced: drawn in the built-in's place, running the replacement. */
  readonly replacesBuiltIn?: true;
  /** A built-in's, or the surface owner's: the host's groups, before third parties'. */
  readonly privileged: boolean;
  /** The entry's `when`, for callers that list entries with their state. */
  readonly when: WhenClause | undefined;
  /** Whether its `when` holds now (always, unless `includeInactive` was asked for). */
  readonly active: boolean;
}

type Listener = () => void;

/** An entry's id in its menu: its submenu's, its command's or its built-in item's. */
export function keyOfEntry(item: MenuItemContribution): string {
  if (item.submenu !== undefined) return item.submenu;
  if (item.builtInSubmenu !== undefined) return `builtInSubmenu:${item.builtInSubmenu}`;
  return item.command === "" ? `builtInItem:${item.builtInItem ?? ""}` : item.command;
}

function groupRank(name: string): number {
  return name === "navigation" ? 0 : name === "" ? 2 : 1;
}

/** VS Code's menu order: the host's groups before third parties', `navigation` first, then by
 * name (unnamed last); in a group by `@order`, then title, then registration. */
export function compareMenuItems(
  left: ResolvedMenuItem & { readonly sequence?: number },
  right: ResolvedMenuItem & { readonly sequence?: number },
): number {
  return (
    Number(!left.privileged) - Number(!right.privileged) ||
    groupRank(left.groupName) - groupRank(right.groupName) ||
    left.groupName.localeCompare(right.groupName) ||
    left.order - right.order ||
    left.title.localeCompare(right.title) ||
    (left.sequence ?? 0) - (right.sequence ?? 0)
  );
}

export class MenuRegistry {
  private readonly commands: CommandEntry[] = [];
  private readonly loaded = new Map<string, number>();
  private readonly entries = new Map<string, MenuEntry[]>();
  private readonly submenus = new Map<string, SubmenuEntry>();
  private readonly listeners = new Set<Listener>();
  private sequence = 0;
  private version = 0;
  /** Look-alike entries already reported, so a refresh doesn't repeat the warning. */
  private readonly reported = new Set<string>();
  /** The settings' hiding and order (`workbench.menus.customizations`). */
  private customizations: MenuCustomizations = NO_MENU_CUSTOMIZATIONS;
  /** The same without the user's value: what a menu the product locks reads. */
  private customizationsWithoutUser: MenuCustomizations = NO_MENU_CUSTOMIZATIONS;
  private readonly customizationListeners = new Set<Listener>();

  /**
   * Applies the settings' hiding and order to every menu; `withoutUser` is the same value without
   * the user's own (what a product lock leaves in force).
   */
  setCustomizations(
    customizations: MenuCustomizations,
    withoutUser: MenuCustomizations = customizations,
  ): void {
    if (customizations === this.customizations && withoutUser === this.customizationsWithoutUser)
      return;
    this.customizations = customizations;
    this.customizationsWithoutUser = withoutUser;
    this.version += 1;
    for (const listener of [...this.customizationListeners]) listener();
  }

  /**
   * The window's product policy changed (the active mount): the menus drawn from it change, so
   * the listeners hear it as a registry change.
   */
  productChanged(): void {
    this.changed();
  }

  /** Called after {@link setCustomizations} changed what menus draw. */
  onDidChangeCustomizations = (listener: Listener): (() => void) => {
    this.customizationListeners.add(listener);
    return () => {
      this.customizationListeners.delete(listener);
    };
  };

  /** The extension that contributed submenu `id`. */
  submenuOwner(id: string): string | undefined {
    return this.submenus.get(id)?.extensionId;
  }

  /** Whether `command`'s `enablement` holds under `lookup` (no `enablement`: always). */
  isEnabled(command: string, lookup: (key: string) => unknown): boolean {
    const enablement = this.commandInfo(command)?.enablement;
    return !enablement || enablement.evaluate(lookup);
  }

  /**
   * The settings' hiding and order of `menuId`, with the all-menus entry's hiding (a product
   * lock that can't be read hides every menu through the `*` entry; see `menuCustomizations.ts`).
   * A menu the `product` locks reads no user value.
   */
  customizationOf(
    menuId: string,
    product: ProductMenusConfig | undefined = activeProductMenus.get(),
  ): MenuCustomization | undefined {
    const source = productLocksMenu(product, menuId)
      ? this.customizationsWithoutUser
      : this.customizations;
    return customizationOfMenu(source, menuId);
  }

  /** The ids of the submenus registered now. */
  submenuIds(): readonly string[] {
    return [...this.submenus.keys()];
  }

  /** Changes with every registration, for snapshot caches. */
  getVersion = (): number => this.version;

  onDidChange = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private changed(): void {
    this.version += 1;
    for (const listener of [...this.listeners]) listener();
  }

  /** The loaded extensions' ids. */
  loadedExtensions(): ReadonlySet<string> {
    return new Set(this.loaded.keys());
  }

  /**
   * Adds an extension's commands, menu entries and submenus; returns their removal. A
   * non-built-in extension titles only its own commands, so an entry can't pass for another's.
   */
  addExtension(
    extensionId: string,
    contributions: MenuContributions,
    { builtIn = false }: { builtIn?: boolean } = {},
  ): () => void {
    this.loaded.set(extensionId, (this.loaded.get(extensionId) ?? 0) + 1);
    const commands: CommandEntry[] = [];
    for (const command of contributions.commands) {
      if (!builtIn && commandIdProblem(extensionId, command.command) !== undefined) {
        console.warn(
          `[omnigent-extensions] ${extensionId}: contributes.commands ${command.command} is not one of its commands; ignoring it`,
        );
        continue;
      }
      commands.push({ extensionId, builtIn, command });
    }
    this.commands.push(...commands);
    const added: { menuId: string; entry: MenuEntry }[] = [];
    for (const [menuId, items] of Object.entries(contributions.menus)) {
      const list = this.entries.get(menuId) ?? [];
      for (const item of items) {
        const entry: MenuEntry = { extensionId, builtIn, item, sequence: this.sequence++ };
        list.push(entry);
        added.push({ menuId, entry });
      }
      this.entries.set(menuId, list);
    }
    const submenus: SubmenuEntry[] = [];
    for (const submenu of contributions.submenus) {
      if (this.submenus.has(submenu.id)) {
        console.warn(
          `[omnigent-extensions] ${extensionId}: submenu ${submenu.id} already exists; ignoring it`,
        );
        continue;
      }
      const entry = { extensionId, builtIn, submenu };
      this.submenus.set(submenu.id, entry);
      submenus.push(entry);
    }
    this.changed();
    let removed = false;
    return () => {
      if (removed) return;
      removed = true;
      for (const entry of commands) {
        const index = this.commands.indexOf(entry);
        if (index >= 0) this.commands.splice(index, 1);
      }
      for (const { menuId, entry } of added) {
        const list = this.entries.get(menuId);
        const index = list?.indexOf(entry) ?? -1;
        if (list && index >= 0) list.splice(index, 1);
        if (list?.length === 0) this.entries.delete(menuId);
      }
      for (const entry of submenus) {
        if (this.submenus.get(entry.submenu.id) === entry) this.submenus.delete(entry.submenu.id);
      }
      const loads = (this.loaded.get(extensionId) ?? 1) - 1;
      if (loads > 0) this.loaded.set(extensionId, loads);
      else this.loaded.delete(extensionId);
      this.changed();
    };
  }

  /** A command's declaration: a built-in's, or its owner's (see {@link ownsCommand}). */
  /** The extension that owns `command` (a built-in's or a loaded extension's), if any. */
  private commandOwner(command: string): string | undefined {
    const owners = [...this.loaded.keys()];
    return this.commands.find(
      (entry) =>
        entry.command.command === command &&
        (entry.builtIn || ownsCommand(entry.extensionId, command, owners)),
    )?.extensionId;
  }

  /** The extension that contributes `command` when it isn't a built-in's (else undefined). */
  thirdPartyOwnerOf(command: string): string | undefined {
    const owners = [...this.loaded.keys()];
    const entry = this.commands.find(
      (candidate) =>
        candidate.command.command === command &&
        (candidate.builtIn || ownsCommand(candidate.extensionId, command, owners)),
    );
    return entry && !entry.builtIn ? entry.extensionId : undefined;
  }

  commandInfo(command: string): MenuCommandContribution | undefined {
    const loaded = this.loaded.keys();
    const owners = [...loaded];
    return this.commands.find(
      (entry) =>
        entry.command.command === command &&
        (entry.builtIn || ownsCommand(entry.extensionId, command, owners)),
    )?.command;
  }

  /** Every command declared by its owner or a built-in, once each, in registration order. */
  declaredCommands(): readonly (MenuCommandContribution & {
    readonly extensionId: string;
    readonly builtIn: boolean;
  })[] {
    const seen = new Set<string>();
    const owners = [...this.loaded.keys()];
    const declared: (MenuCommandContribution & { extensionId: string; builtIn: boolean })[] = [];
    for (const entry of this.commands) {
      const id = entry.command.command;
      if (seen.has(id)) continue;
      if (!entry.builtIn && !ownsCommand(entry.extensionId, id, owners)) continue;
      seen.add(id);
      declared.push({ ...entry.command, extensionId: entry.extensionId, builtIn: entry.builtIn });
    }
    return declared;
  }

  /** Whether `extensionId` owns `command` among the loaded extensions. */
  owns(extensionId: string, command: string): boolean {
    return ownsCommand(extensionId, command, this.loaded.keys());
  }

  /** The raw entries of `menuId`, in registration order. */
  entriesOf(menuId: string): readonly {
    readonly extensionId: string;
    readonly builtIn: boolean;
    readonly item: MenuItemContribution;
  }[] {
    return this.entries.get(menuId) ?? [];
  }

  submenu(id: string): SubmenuContribution | undefined {
    return this.submenus.get(id)?.submenu;
  }

  private resolveCommand(command: string, lookup: (key: string) => unknown): ResolvedMenuCommand {
    const info = this.commandInfo(command);
    return {
      command,
      title: info?.title ?? command,
      icon: info?.icon,
      toggled: info?.toggled ? info.toggled.evaluate(lookup) : undefined,
      enabled: !info?.enablement || info.enablement.evaluate(lookup),
      category: info?.category,
    };
  }

  /**
   * The entries of `menuId` drawn on one surface: those whose `when` holds, one per command
   * (or submenu), capped, titled by their commands' owners, sorted VS Code's way.
   */
  resolve(menuId: string, context: MenuContext): readonly ResolvedMenuItem[] {
    const entries = this.entries.get(menuId) ?? [];
    const hostLabels = (menuDescriptor(menuId)?.hostLabels ?? []).map(titleSkeleton);
    const refused = new Set([
      ...this.builtInTitles(entries),
      ...HOST_DRAWN_SKELETONS,
      ...hostLabels,
    ]);
    const resolved = this.resolveEntries(menuId, entries, context, 1, refused);
    return this.refuseHostIcons(menuId, resolved);
  }

  /**
   * A third party's entry drawn with an icon the host draws on this toolbar's own controls
   * (`hostIcons`) is refused, as a look-alike title is. A built-in entry, and a product's
   * replacement (the product's choice), keep theirs.
   */
  private refuseHostIcons(menuId: string, items: readonly ResolvedMenuItem[]): ResolvedMenuItem[] {
    const hostIcons = menuDescriptor(menuId)?.hostIcons ?? [];
    if (hostIcons.length === 0) return [...items];
    return items.filter((item) => {
      if (item.builtIn || item.replacesBuiltIn === true || !hostIcons.includes(item.icon ?? ""))
        return true;
      this.refuse(item.extensionId, item.id, `uses the icon "${item.icon}" the host draws here`);
      return false;
    });
  }

  /** Reports a third party's entry refused once (a refresh doesn't repeat the warning). */
  private refuse(extensionId: string, id: string, reason: string): void {
    const report = `${extensionId}\n${id}\n${reason}`;
    if (this.reported.has(report)) return;
    this.reported.add(report);
    console.warn(`[omnigent-extensions] ${extensionId}: menu entry "${id}" ${reason}; ignoring it`);
  }

  /** Whether a third party's title reads like a host title here, or mixes scripts (rule 5). */
  private looksLikeHost(title: string, builtInTitles: ReadonlySet<string>): boolean {
    return builtInTitles.has(titleSkeleton(title)) || mixesScripts(title);
  }

  /**
   * An entry's `alt` as the menu draws it: a third party's must name a command it owns, and its
   * title must pass the same refusal as an entry's; otherwise there is no alternative command.
   */
  private resolveAlt(
    entry: MenuEntry,
    lookup: (key: string) => unknown,
    builtInTitles: ReadonlySet<string>,
    owners: readonly string[],
  ): ResolvedMenuCommand | undefined {
    const alt = entry.item.alt;
    if (alt === undefined) return undefined;
    if (entry.builtIn) return this.resolveCommand(alt, lookup);
    if (!ownsCommand(entry.extensionId, alt, owners)) {
      this.refuse(entry.extensionId, entry.item.command, `has an alt "${alt}" it doesn't own`);
      return undefined;
    }
    const resolved = this.resolveCommand(alt, lookup);
    if (this.looksLikeHost(resolved.title, builtInTitles)) {
      this.refuse(
        entry.extensionId,
        entry.item.command,
        `has an alt titled "${resolved.title}" that looks like a built-in entry`,
      );
      return undefined;
    }
    return resolved;
  }

  /**
   * The skeletons of every built-in entry's title in a menu (and its submenus), shown or not:
   * a third party's entry reading like one of them is refused (security rule 5).
   */
  private builtInTitles(entries: readonly MenuEntry[], seen = new Set<string>()): Set<string> {
    const titles = new Set<string>();
    for (const { builtIn, item } of entries) {
      if (!builtIn) continue;
      if (item.submenu !== undefined) {
        const submenu = this.submenus.get(item.submenu)?.submenu;
        if (!submenu || seen.has(submenu.id)) continue;
        seen.add(submenu.id);
        titles.add(titleSkeleton(submenu.label));
        const children = submenu.items.map((child, index) => ({
          extensionId: "",
          builtIn: true,
          item: child,
          sequence: index,
        }));
        for (const title of this.builtInTitles(children, seen)) titles.add(title);
      } else if (item.builtInSubmenu !== undefined) {
        titles.add(titleSkeleton(BUILT_IN_SUBMENU_TITLES[item.builtInSubmenu]));
      } else if (item.command !== "") {
        titles.add(titleSkeleton(this.commandInfo(item.command)?.title ?? item.command));
      }
    }
    titles.delete("");
    return titles;
  }

  /**
   * The entries of `menuId` the product's policy keeps (`productMenuRules.ts`): `hiddenCommands`
   * anywhere, the menu's `hidden` rules and a closed menu (the recovery items stay), the
   * `contributions` filter for third parties, and `replace`. A built-in command's entry takes its
   * replacement's place, with the replacement's owner's `when`; the replacement's own entries
   * here give way to it. A replacement that isn't registered hides the entry (closed).
   */
  private applyProduct(
    menuId: string,
    all: readonly MenuEntry[],
    product: ProductMenusConfig | undefined,
  ): MenuEntry[] {
    if (!product) return [...all];
    const owners = [...this.loaded.keys()];
    const ownEntryOf = (command: string) =>
      all.find(
        (entry) =>
          entry.item.command === command &&
          (entry.builtIn || ownsCommand(entry.extensionId, command, owners)),
      );
    const kept: MenuEntry[] = [];
    const replaced = new Set<MenuEntry>();
    const replacements = new Set<string>();
    for (const entry of all) {
      const { item, extensionId, builtIn } = entry;
      if (!builtIn && !productAllowsContribution(product, menuId, extensionId)) continue;
      if (productHidesEntry(product, menuId, keyOfEntry(item))) continue;
      if (productHidesCommand(product, item.command)) continue;
      const target = item.command === "" ? undefined : productReplacementOf(product, item.command);
      if (target === undefined) {
        kept.push(entry);
        continue;
      }
      // A chain (the target is replaced or hidden) and a third-party target the menu doesn't take
      // hide the item; the replacement's own tone, tooltip and when come from its registration.
      const targetOwner = this.thirdPartyOwnerOf(target);
      if (
        productHidesCommand(product, target) ||
        productHidesEntry(product, menuId, target) ||
        productReplacementOf(product, target) !== undefined ||
        this.commandInfo(target) === undefined ||
        (targetOwner !== undefined && !productAllowsContribution(product, menuId, targetOwner))
      ) {
        continue;
      }
      const owner = ownEntryOf(target);
      const { alt: _alt, tooltip: _tooltip, tone: _tone, ...base } = item;
      const next: MenuEntry = {
        ...entry,
        extensionId: this.commandOwner(target) ?? extensionId,
        builtIn: false,
        ...(builtIn ? { replacesBuiltIn: true as const, replacedCommand: item.command } : {}),
        item: {
          ...base,
          command: target,
          when: owner?.item.when,
          ...(owner?.item.tooltip === undefined ? {} : { tooltip: owner.item.tooltip }),
          ...(owner?.item.tone === undefined ? {} : { tone: owner.item.tone }),
        },
      };
      replaced.add(next);
      replacements.add(target);
      kept.push(next);
    }
    return kept.filter((entry) => replaced.has(entry) || !replacements.has(entry.item.command));
  }

  private resolveEntries(
    menuId: string,
    all: readonly MenuEntry[],
    context: MenuContext,
    depth: number,
    builtInTitles: ReadonlySet<string>,
  ): ResolvedMenuItem[] {
    const { lookup, surfaceOwner, includeInactive = false } = context;
    const product = context.product ?? activeProductMenus.get();
    // The settings' hiding (`workbench.menus.customizations`) before anything else.
    const customization = this.customizationOf(menuId, product);
    const customized = customization
      ? all.filter(
          (entry) =>
            !isHiddenByCustomization(customization, keyOfEntry(entry.item), entry.extensionId),
        )
      : all;
    const entries = this.applyProduct(menuId, customized, product);
    const holds = (entry: MenuEntry) => !entry.item.when || entry.item.when.evaluate(lookup);
    const owners = [...this.loaded.keys()];
    const keyOf = keyOfEntry;
    // One entry per command: one whose `when` holds, then the command's owner's, a built-in's,
    // then by extension id, so registering first never wins the slot. A third party's entry
    // for a host command never stands in for a built-in's own entry.
    const classOf = (entry: MenuEntry) => {
      const command = entry.item.command;
      if (command !== "" && !entry.builtIn && ownsCommand(entry.extensionId, command, owners))
        return 0;
      return entry.builtIn ? 1 : 2;
    };
    const builtInKeys = new Set(
      entries.filter((entry) => entry.builtIn).map((entry) => keyOf(entry.item)),
    );
    const allowed = (entry: MenuEntry) =>
      entry.builtIn || !builtInKeys.has(keyOf(entry.item)) || !isHostCommand(keyOf(entry.item));
    const better = (left: MenuEntry, right: MenuEntry) =>
      Number(!holds(left)) - Number(!holds(right)) ||
      classOf(left) - classOf(right) ||
      left.extensionId.toLowerCase().localeCompare(right.extensionId.toLowerCase()) ||
      left.sequence - right.sequence;
    const chosen = new Map<string, MenuEntry>();
    for (const entry of entries) {
      if (!allowed(entry)) continue;
      const key = keyOf(entry.item);
      const current = chosen.get(key);
      if (!current || better(entry, current) < 0) chosen.set(key, entry);
    }
    const kept = entries.filter(
      (entry) => chosen.get(keyOf(entry.item)) === entry && (includeInactive || holds(entry)),
    );
    // Past the menu's cap, the host's entries stay; the rest in registration order.
    const privilegedOf = (entry: MenuEntry) =>
      entry.builtIn ||
      entry.replacesBuiltIn === true ||
      (surfaceOwner !== undefined && entry.extensionId === surfaceOwner);
    let others = 0;
    const capped = kept.filter((entry) => {
      if (privilegedOf(entry)) return true;
      others += 1;
      return others <= MAX_ENTRIES_PER_MENU;
    });
    // Replacements whose title is their own target's label (see `keepsOwnLabel`).
    const exemptSequences = new Set<number>();
    const resolved = capped.flatMap((entry): (ResolvedMenuItem & { sequence: number })[] => {
      const { item, extensionId, builtIn } = entry;
      const group = customizedGroup(customization, keyOf(item), extensionId) ?? item.group;
      const { name, order } = parseMenuGroup(group);
      // Another extension's entry for a command doesn't color it either.
      const ownEntry =
        builtIn || item.command === "" || ownsCommand(extensionId, item.command, owners);
      const base = {
        builtInItem: item.builtInItem,
        builtInSubmenu: item.builtInSubmenu,
        tone: ownEntry ? item.tone : undefined,
        group,
        groupName: name,
        order,
        extensionId,
        builtIn,
        replacesBuiltIn: entry.replacesBuiltIn,
        privileged: privilegedOf(entry),
        when: item.when,
        active: holds(entry),
        sequence: entry.sequence,
      };
      if (item.builtInSubmenu !== undefined) {
        return [
          {
            ...base,
            id: `builtInSubmenu:${item.builtInSubmenu}`,
            command: "",
            submenu: undefined,
            title: BUILT_IN_SUBMENU_TITLES[item.builtInSubmenu],
            icon: undefined,
            tooltip: undefined,
            toggled: undefined,
            enabled: true,
            category: undefined,
            alt: undefined,
            items: undefined,
          },
        ];
      }
      if (item.submenu !== undefined) {
        const submenu = this.submenus.get(item.submenu)?.submenu;
        if (!submenu && !builtIn) return [];
        // Past the depth a submenu isn't drawn at all (the parse already leaves none there).
        if (submenu && depth >= MAX_SUBMENU_DEPTH) return [];
        const items = submenu
          ? this.resolveEntries(
              submenu.id,
              submenu.items.map((child, index) => ({
                extensionId,
                builtIn,
                item: child,
                sequence: index,
              })),
              context,
              depth + 1,
              builtInTitles,
            )
          : [];
        return [
          {
            ...base,
            id: item.submenu,
            command: "",
            submenu: item.submenu,
            title: submenu?.label ?? item.submenu,
            icon: submenu?.icon,
            tooltip: item.tooltip ?? submenu?.tooltip,
            toggled: undefined,
            enabled: true,
            category: undefined,
            alt: undefined,
            items,
          },
        ];
      }
      if (item.command === "") {
        return [
          {
            ...base,
            id: `builtInItem:${item.builtInItem ?? ""}`,
            command: "",
            submenu: undefined,
            title: item.builtInItem ?? "",
            icon: undefined,
            tooltip: item.tooltip,
            toggled: undefined,
            enabled: true,
            category: undefined,
            alt: undefined,
            items: undefined,
          },
        ];
      }
      const command = this.resolveCommand(item.command, lookup);
      const ownTooltip = builtIn || ownsCommand(extensionId, item.command, owners);
      // A replacement keeps the replaced built-in's label: its own title is no look-alike of it.
      const keepsOwnLabel =
        entry.replacedCommand !== undefined &&
        titleSkeleton(command.title) ===
          titleSkeleton(this.commandInfo(entry.replacedCommand)?.title ?? entry.replacedCommand) &&
        !mixesScripts(command.title);
      if (keepsOwnLabel) exemptSequences.add(entry.sequence);
      return [
        {
          ...base,
          id: item.command,
          command: item.command,
          submenu: undefined,
          title: command.title,
          icon: command.icon,
          // Another extension's command keeps its owner's words: no tooltip of the entry's.
          tooltip: ownTooltip ? item.tooltip : undefined,
          toggled: command.toggled,
          enabled: command.enabled,
          category: command.category,
          alt: this.resolveAlt(entry, lookup, builtInTitles, owners),
          items: undefined,
        },
      ];
    });
    // A third party's title reading like a built-in entry's in this menu is refused (rule 5).
    const honest = resolved.filter((item) => {
      if (item.builtIn || exemptSequences.has(item.sequence)) return true;
      if (!this.looksLikeHost(item.title, builtInTitles)) return true;
      this.refuse(item.extensionId, item.id, `titled "${item.title}" looks like a built-in entry`);
      return false;
    });
    return honest.sort(compareMenuItems).map(({ sequence: _sequence, ...item }) => item);
  }
}
