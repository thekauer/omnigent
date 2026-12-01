// One resolver for the key a menu row, a tooltip or the palette shows beside a command (menus
// plan, "Keybinding labels"): the app's shortcut for a built-in command, else the first
// contributed keybinding of the command whose `when` holds. Titles never carry key text.
import { isMacPlatform } from "@/lib/hotkeys";
import { modifierGlyphs } from "@/lib/shortcuts/chord";
import { type ShortcutId, shortcutKeys } from "@/lib/shortcuts/registry";

/** Built-in commands the app's own shortcuts run. */
export const BUILT_IN_COMMAND_SHORTCUTS: Readonly<Record<string, ShortcutId>> = Object.freeze({
  "omnigent.newSession": "session.new",
  "omnigent.openSettings": "settings.open",
  "workbench.action.showCommands": "palette.commands",
  "workbench.action.toggleSidebarVisibility": "sidebar.left",
  "workbench.action.toggleAuxiliaryBar": "sidebar.right",
});

/** The contributed keybindings, as the keybinding service keeps them. */
export interface KeybindingSource {
  /** The first binding of `command` whose `when` holds: its chord (`ctrl+alt+y`), for this OS. */
  readonly primaryChord: (
    command: string,
    lookup: (key: string) => unknown,
    mac: boolean,
  ) => string | undefined;
}

/**
 * Key caps for a contributed chord (`ctrl+alt+y`): the app's modifier glyphs, then the key.
 * `cmd` is Cmd on macOS and the Meta (Windows) key elsewhere, as the key events dispatch it.
 */
export function chordLabelKeys(chord: string, mac: boolean = isMacPlatform()): string[] {
  const glyphs = modifierGlyphs(mac);
  const parts = chord.split("+");
  const key = parts.at(-1) ?? "";
  const modifiers = new Set(parts.slice(0, -1));
  const keys: string[] = [];
  if (modifiers.has("cmd")) keys.push(mac ? glyphs.mod : "Meta");
  if (modifiers.has("ctrl")) keys.push(glyphs.ctrl);
  if (modifiers.has("alt")) keys.push(glyphs.alt);
  if (modifiers.has("shift")) keys.push(glyphs.shift);
  keys.push(key.toUpperCase());
  return keys;
}

/**
 * The key caps to show beside `command`, or none. The app's shortcut only stands for a command
 * `isBuiltIn` says the host owns (an extension's command never takes one).
 */
export function lookupPrimaryKeybinding(
  command: string,
  lookup: (key: string) => unknown,
  keybindings: KeybindingSource | undefined,
  mac: boolean = isMacPlatform(),
  isBuiltIn: (command: string) => boolean = () => false,
): string[] {
  const shortcut =
    Object.hasOwn(BUILT_IN_COMMAND_SHORTCUTS, command) && isBuiltIn(command)
      ? BUILT_IN_COMMAND_SHORTCUTS[command]
      : undefined;
  if (shortcut !== undefined) {
    const keys = shortcutKeys(shortcut, { mac });
    if (keys.length > 0) return keys;
  }
  const chord = keybindings?.primaryChord(command, lookup, mac);
  return chord === undefined ? [] : chordLabelKeys(chord, mac);
}

const ARIA_MODIFIERS: Readonly<Record<string, string>> = Object.freeze({
  "⌘": "Meta",
  "⌃": "Control",
  Ctrl: "Control",
  "⌥": "Alt",
  Alt: "Alt",
  "⇧": "Shift",
  Shift: "Shift",
});

/** Key caps as WAI-ARIA's `aria-keyshortcuts` names them (`Control+Alt+Y`, `Meta+Shift+K`). */
export function ariaKeyShortcuts(keys: readonly string[]): string {
  return keys
    .map((key) => (Object.hasOwn(ARIA_MODIFIERS, key) ? ARIA_MODIFIERS[key] : key))
    .join("+");
}
