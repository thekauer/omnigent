// One renderer for menu entries (menus plan MN2): the same rows in a dropdown or a context
// menu (the primitives' bundle, as the side bar's session menu shares one body), grouped with
// separators, toggles as checkboxes, disabled while `enablement` doesn't hold, the keybinding
// as the row's shortcut, a third party's extension name as secondary text, VS Code's `alt`
// while Alt is held; and a toolbar's "..." menu for the entries past its inline groups.
// Hooks: `data-menu` on a menu, `data-menu-item` (the command or submenu id) on each entry.
import { EllipsisIcon } from "lucide-react";
import {
  Fragment,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useSyncExternalStore,
} from "react";
import { Button } from "@/components/ui/button";
import {
  ContextMenuCheckboxItem,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { isMacPlatform } from "@/lib/hotkeys";
import { railViewIcon } from "@/shell/railViewIcons";

/** One entry as the renderer draws it. */
export interface MenuViewEntry {
  /** The command or submenu id. */
  readonly id: string;
  readonly title: string;
  readonly icon?: string | undefined;
  /** Set for toggles: drawn as a checkbox row. */
  readonly toggled?: boolean | undefined;
  /** False: drawn disabled. */
  readonly enabled?: boolean;
  /** The entry's group: separators fall between groups. */
  readonly group: string;
  /** The key caps of the command's keybinding. */
  readonly keybinding?: readonly string[];
  /** A third party's entry: its extension's name. */
  readonly provenance?: string;
  readonly alt?: Omit<MenuViewEntry, "group" | "alt" | "items" | "provenance">;
  readonly run: () => void | Promise<void>;
  /** A submenu's entries. */
  readonly items?: readonly MenuViewEntry[];
}

/** The menu primitives a body is drawn with: the dropdown's or the context menu's. */
interface MenuBundle {
  readonly Item: typeof DropdownMenuItem | typeof ContextMenuItem;
  readonly CheckboxItem: typeof DropdownMenuCheckboxItem | typeof ContextMenuCheckboxItem;
  readonly Separator: typeof DropdownMenuSeparator | typeof ContextMenuSeparator;
  readonly Shortcut: typeof DropdownMenuShortcut | typeof ContextMenuShortcut;
  readonly Sub: typeof DropdownMenuSub | typeof ContextMenuSub;
  readonly SubTrigger: typeof DropdownMenuSubTrigger | typeof ContextMenuSubTrigger;
  readonly SubContent: typeof DropdownMenuSubContent | typeof ContextMenuSubContent;
}

export const MENU_BUNDLES: Readonly<Record<"dropdown" | "context", MenuBundle>> = Object.freeze({
  dropdown: {
    Item: DropdownMenuItem,
    CheckboxItem: DropdownMenuCheckboxItem,
    Separator: DropdownMenuSeparator,
    Shortcut: DropdownMenuShortcut,
    Sub: DropdownMenuSub,
    SubTrigger: DropdownMenuSubTrigger,
    SubContent: DropdownMenuSubContent,
  },
  context: {
    Item: ContextMenuItem,
    CheckboxItem: ContextMenuCheckboxItem,
    Separator: ContextMenuSeparator,
    Shortcut: ContextMenuShortcut,
    Sub: ContextMenuSub,
    SubTrigger: ContextMenuSubTrigger,
    SubContent: ContextMenuSubContent,
  },
});

// Whether Alt is held: one set of window listeners however many entries read it.
let altHeldNow = false;
const altListeners = new Set<() => void>();

function setAltHeld(held: boolean): void {
  if (held === altHeldNow) return;
  altHeldNow = held;
  for (const listener of [...altListeners]) listener();
}

const onAltKey = (event: KeyboardEvent) => setAltHeld(event.altKey);
const onAltBlur = () => setAltHeld(false);

function subscribeAlt(listener: () => void): () => void {
  if (altListeners.size === 0) {
    window.addEventListener("keydown", onAltKey, true);
    window.addEventListener("keyup", onAltKey, true);
    window.addEventListener("blur", onAltBlur);
  }
  altListeners.add(listener);
  return () => {
    altListeners.delete(listener);
    if (altListeners.size > 0) return;
    window.removeEventListener("keydown", onAltKey, true);
    window.removeEventListener("keyup", onAltKey, true);
    window.removeEventListener("blur", onAltBlur);
    altHeldNow = false;
  };
}

/** Whether Alt is held now (VS Code's alternative commands), kept current. */
export function useAltKey(): boolean {
  return useSyncExternalStore(
    subscribeAlt,
    () => altHeldNow,
    () => false,
  );
}

/** The fields an `alt` replaces: everything it shows and runs, never the primary's. */
interface AltFields {
  readonly id: string;
  readonly title: string;
  readonly icon?: string | undefined;
  readonly toggled?: boolean | undefined;
  readonly enabled?: boolean | undefined;
  readonly keybinding?: readonly string[] | undefined;
  readonly run: () => void | Promise<void>;
}

/** What an entry shows and runs now: its `alt` while Alt is held. */
export function shownEntry<Entry extends AltFields & { readonly alt?: AltFields | undefined }>(
  entry: Entry,
  altHeld: boolean,
): Entry {
  const alt = entry.alt;
  if (!altHeld || !alt) return entry;
  return {
    ...entry,
    id: alt.id,
    title: alt.title,
    icon: alt.icon,
    toggled: alt.toggled,
    enabled: alt.enabled,
    keybinding: alt.keybinding,
    run: alt.run,
  };
}

/** A tooltip's text: the title, and a third party's name (the keys draw as key caps). */
export function entryTooltip(title: string, provenance: string | undefined): string {
  return provenance ? `${title} (${provenance})` : title;
}

/** A keybinding as one row label: `⌘⇧Y` on macOS, `Ctrl+Shift+Y` elsewhere. */
export function keybindingText(keys: readonly string[], mac: boolean = isMacPlatform()): string {
  return keys.join(mac ? "" : "+");
}

function EntryRow({
  entry,
  bundle,
  altHeld,
}: {
  entry: MenuViewEntry;
  bundle: MenuBundle;
  altHeld: boolean;
}) {
  const shown = shownEntry(entry, altHeld);
  const Icon = railViewIcon(shown.icon);
  const extras = (
    <>
      {entry.provenance && (
        <span
          data-slot="menu-item-provenance"
          className="ml-auto pl-3 text-muted-foreground text-xs"
        >
          {entry.provenance}
        </span>
      )}
      {shown.keybinding && shown.keybinding.length > 0 && (
        <bundle.Shortcut className={entry.provenance ? "ml-2" : undefined}>
          {keybindingText(shown.keybinding)}
        </bundle.Shortcut>
      )}
    </>
  );
  if (entry.items) {
    return (
      <bundle.Sub>
        <bundle.SubTrigger data-menu-item={entry.id}>
          {Icon && <Icon className="size-4" />}
          {entry.title}
          {entry.provenance && (
            <span
              data-slot="menu-item-provenance"
              className="ml-auto pl-3 text-muted-foreground text-xs"
            >
              {entry.provenance}
            </span>
          )}
        </bundle.SubTrigger>
        <bundle.SubContent>
          <MenuEntries entries={entry.items} bundle={bundle} altHeld={altHeld} />
        </bundle.SubContent>
      </bundle.Sub>
    );
  }
  const disabled = shown.enabled === false;
  if (shown.toggled !== undefined) {
    return (
      <bundle.CheckboxItem
        data-menu-item={shown.id}
        checked={shown.toggled}
        disabled={disabled}
        onSelect={() => void shown.run()}
      >
        {shown.title}
        {extras}
      </bundle.CheckboxItem>
    );
  }
  return (
    <bundle.Item data-menu-item={shown.id} disabled={disabled} onSelect={() => void shown.run()}>
      {Icon && <Icon className="size-4" />}
      {shown.title}
      {extras}
    </bundle.Item>
  );
}

/** A menu's rows: groups in order, a separator between each two. */
export function MenuEntries({
  entries,
  bundle,
  altHeld,
}: {
  entries: readonly MenuViewEntry[];
  bundle: MenuBundle;
  altHeld: boolean;
}): ReactNode {
  return entries.map((entry, index) => (
    <Fragment key={entry.id}>
      {index > 0 && entries[index - 1]!.group !== entry.group && <bundle.Separator />}
      <EntryRow entry={entry} bundle={bundle} altHeld={altHeld} />
    </Fragment>
  ));
}

/** A toolbar's "..." menu of the entries past its inline groups; nothing when there are none. */
export function OverflowMenu(props: OverflowMenuProps) {
  // A menu with no entries draws nothing and subscribes to nothing (a message has many).
  if (props.entries.length === 0) return null;
  return <OverflowMenuWithEntries {...props} />;
}

interface OverflowMenuProps {
  menuId: string;
  entries: readonly MenuViewEntry[];
  label?: string;
  /** Lets a surface keep its text selection when the trigger is pressed. */
  onTriggerMouseDown?: (event: ReactMouseEvent) => void;
}

function OverflowMenuWithEntries({
  menuId,
  entries,
  label = "More actions",
  onTriggerMouseDown,
}: OverflowMenuProps) {
  const altHeld = useAltKey();
  return (
    <TooltipProvider>
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={label}
                data-menu-overflow={menuId}
                onMouseDown={onTriggerMouseDown}
                className="shrink-0 text-muted-foreground hover:text-foreground"
              >
                <EllipsisIcon />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">{label}</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end" data-menu={menuId} className="min-w-44">
          <MenuEntries entries={entries} bundle={MENU_BUNDLES.dropdown} altHeld={altHeld} />
        </DropdownMenuContent>
      </DropdownMenu>
    </TooltipProvider>
  );
}
