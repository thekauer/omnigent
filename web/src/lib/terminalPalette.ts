import type { CSSProperties } from "react";

import { TERMINAL_ANSI_NAMES, UNSET_VALUE } from "@/theme/tokens/registry";
import { TERMINAL_TOKENS } from "@/theme/tokens/terminal";
import { readThemeTokens, TOKEN_MODE_PROBE_ATTRIBUTE, type TokenMode } from "@/theme/tokenValues";

import { deriveCustomTheme, readCustomTheme } from "./customTheme";
import { getStyleRoot, getThemeRoots } from "./host";
import {
  DEFAULT_PALETTE,
  isThemeSelection,
  PALETTE_TOKEN_CSS_NAMES,
  PALETTES,
  type PaletteTokens,
  type ThemeSelection,
} from "./themePalette";

// With `terminal_theme_colors` on, terminal colors come from the active theme, so the xterm
// pane and the chat's terminal-styled shell blocks read as the app's own surface; off, they keep
// the fixed palette below. The terminal theme setting only picks the appearance.

/** The theme colors a terminal surface takes. */
const SURFACE_TOKENS = [
  "background",
  "foreground",
  "muted",
  "mutedForeground",
  "border",
  "selectionBackground",
  "selectionForeground",
] as const satisfies readonly (keyof PaletteTokens)[];

type SurfaceTokens = Pick<PaletteTokens, (typeof SURFACE_TOKENS)[number]>;

/** A terminal token's default in one appearance: the fixed colors, which no theme changes. */
function terminalDefault(id: string, scheme: "light" | "dark"): string {
  const value = TERMINAL_TOKENS.find((token) => token.id === id)?.default?.[scheme];
  if (!value) throw new Error(`${id} has no ${scheme} default`);
  return value;
}

/** Errors keep a fixed red in each appearance, as no palette names one. */
const DESTRUCTIVE = {
  light: terminalDefault("terminal-destructive", "light"),
  dark: terminalDefault("terminal-destructive", "dark"),
};

export interface TerminalSurfaceColors {
  background: string;
  foreground: string;
  muted: string;
  mutedForeground: string;
  border: string;
  destructive: string;
  selection: string;
  /**
   * Selected text, as the app's own selection draws it over `selection`. The fixed palette
   * leaves it unset: xterm keeps each cell's own color, and DOM blocks use `foreground`.
   */
  selectionForeground?: string;
}

/** The fixed terminal colors in one appearance, read from the terminal tokens' defaults. */
function fixedTerminalColorsIn(scheme: "light" | "dark"): TerminalSurfaceColors {
  return {
    background: terminalDefault("terminal-background", scheme),
    foreground: terminalDefault("terminal-foreground", scheme),
    muted: terminalDefault("terminal-muted", scheme),
    mutedForeground: terminalDefault("terminal-muted-foreground", scheme),
    border: terminalDefault("terminal-border", scheme),
    destructive: terminalDefault("terminal-destructive", scheme),
    selection: terminalDefault("terminal-selection", scheme),
  };
}

/** The fixed terminal colors in each appearance; the backgrounds match the default `--card`. */
const FIXED_TERMINAL_COLORS: Record<"light" | "dark", TerminalSurfaceColors> = {
  light: fixedTerminalColorsIn("light"),
  dark: fixedTerminalColorsIn("dark"),
};

/** The fixed terminal colors, whatever theme is on screen, as with `terminal_theme_colors` off. */
export function fixedTerminalSurfaceColors(isDark: boolean): TerminalSurfaceColors {
  return isDark ? FIXED_TERMINAL_COLORS.dark : FIXED_TERMINAL_COLORS.light;
}

/** The palette on screen: the theme root's `data-theme`, which previews set too. */
function activeThemeSelection(): ThemeSelection {
  const selection = getThemeRoots()[0]?.getAttribute("data-theme");
  return isThemeSelection(selection) ? selection : DEFAULT_PALETTE;
}

/** A custom theme's colors as painted, from the `--custom-*` variables its editor sets. */
function customSurfaceTokens(scheme: "light" | "dark"): SurfaceTokens {
  const style = getStyleRoot()?.style;
  let derived: SurfaceTokens | null = null;
  const painted = (token: keyof SurfaceTokens) =>
    style?.getPropertyValue(`--custom-${scheme}-${PALETTE_TOKEN_CSS_NAMES[token]}`).trim() ||
    (derived ??= deriveCustomTheme(readCustomTheme())[scheme])[token];
  return Object.fromEntries(
    SURFACE_TOKENS.map((token) => [token, painted(token)]),
  ) as SurfaceTokens;
}

function surfaceTokens(scheme: "light" | "dark"): SurfaceTokens {
  const selection = activeThemeSelection();
  if (selection === "custom") return customSurfaceTokens(scheme);
  const palette = PALETTES.find((candidate) => candidate.id === selection) ?? PALETTES[0];
  return palette.tokens[scheme];
}

/** The terminal's colors in the given appearance of the theme on screen. */
export function terminalSurfaceColors(isDark: boolean): TerminalSurfaceColors {
  const scheme = isDark ? "dark" : "light";
  const tokens = surfaceTokens(scheme);
  return {
    background: tokens.background,
    foreground: tokens.foreground,
    muted: tokens.muted,
    mutedForeground: tokens.mutedForeground,
    border: tokens.border,
    destructive: DESTRUCTIVE[scheme],
    selection: tokens.selectionBackground,
    selectionForeground: tokens.selectionForeground,
  };
}

/** The terminal's colors in both appearances of one theme. */
export interface TerminalSurfacePalette {
  light: TerminalSurfaceColors;
  dark: TerminalSurfaceColors;
}

/** The fixed colors in both appearances, as one object that never changes. */
export const FIXED_TERMINAL_SURFACE_PALETTE: TerminalSurfacePalette = FIXED_TERMINAL_COLORS;

let cachedPalette: { key: string; palette: TerminalSurfacePalette } | null = null;
/** Every subscriber, notified by one shared observer of the theme roots. */
const listeners = new Set<() => void>();
let observer: MutationObserver | null = null;
/** Whether the cache may be out of date: after a root changed, and always while unobserved. */
let stale = true;

/**
 * The terminal's colors in both appearances of the theme on screen, as one object that stays
 * the same until the theme changes, so React can read it as an external store. While the roots
 * are observed, a read between their changes reuses it without reading the theme again.
 */
export function readTerminalSurfacePalette(): TerminalSurfacePalette {
  if (cachedPalette && !stale) return cachedPalette.palette;
  const selection = activeThemeSelection();
  const key =
    selection === "custom"
      ? JSON.stringify([customSurfaceTokens("light"), customSurfaceTokens("dark")])
      : selection;
  if (cachedPalette?.key !== key) {
    cachedPalette = {
      key,
      palette: { light: terminalSurfaceColors(false), dark: terminalSurfaceColors(true) },
    };
  }
  // Only a live observer can say nothing changed since.
  stale = observer === null;
  return cachedPalette.palette;
}

function observeThemeRoots(): MutationObserver {
  const rootObserver = new MutationObserver(() => {
    stale = true;
    for (const listener of [...listeners]) listener();
  });
  // Standalone, one element is both the theme root and the style root; observing it twice
  // would replace its first filter, so each element is observed once for all it carries.
  const watched = new Map<HTMLElement, string[]>();
  for (const root of getThemeRoots()) watched.set(root, ["data-theme"]);
  const styleRoot = getStyleRoot();
  if (styleRoot) watched.set(styleRoot, [...(watched.get(styleRoot) ?? []), "style"]);
  for (const [element, attributeFilter] of watched) {
    rootObserver.observe(element, { attributes: true, attributeFilter });
  }
  return rootObserver;
}

/** Calls `listener` when the palette on screen, or a custom theme's colors, may have changed. */
export function subscribeTerminalSurfaceColors(listener: () => void): () => void {
  if (typeof MutationObserver === "undefined") return () => {};
  listeners.add(listener);
  if (!observer) {
    observer = observeThemeRoots();
    stale = true;
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0 || !observer) return;
    observer.disconnect();
    observer = null;
    stale = true;
  };
}

/**
 * Props that repaint a DOM block in the terminal's scheme (the xterm's frame, the
 * chat's terminal-styled shell blocks), by pointing the surface tokens its utilities
 * read at the `terminal-*` tokens. In a mode the app isn't in, the block reads those
 * as a mode probe (`data-token-mode`), as the xterm's own theme does. With `colors` (the
 * `terminal_theme_colors` setting on), the block takes those colors instead, as the xterm does.
 */
export function terminalSurfaceProps(
  isDark: boolean,
  appIsDark: boolean,
  colors?: TerminalSurfaceColors,
): { style: CSSProperties; [TOKEN_MODE_PROBE_ATTRIBUTE]?: TokenMode } {
  if (colors) {
    return {
      style: {
        colorScheme: isDark ? "dark" : "light",
        "--background": colors.background,
        "--foreground": colors.foreground,
        "--muted": colors.muted,
        "--muted-foreground": colors.mutedForeground,
        "--border": colors.border,
        "--destructive": colors.destructive,
        "--selection-background": colors.selection,
        "--selection-foreground": colors.selectionForeground ?? colors.foreground,
      } as CSSProperties,
    };
  }
  const style = {
    colorScheme: isDark ? "dark" : "light",
    "--background": "var(--terminal-background)",
    "--foreground": "var(--terminal-foreground)",
    "--muted": "var(--terminal-muted)",
    "--muted-foreground": "var(--terminal-muted-foreground)",
    "--border": "var(--terminal-border)",
    "--destructive": "var(--terminal-destructive)",
    // The app theme's selection colors are tuned for the app's scheme and can
    // vanish against the other one.
    "--selection-background": "var(--terminal-selection)",
    "--selection-foreground": "var(--terminal-foreground)",
  } as CSSProperties;
  if (isDark === appIsDark) return { style };
  return { style, [TOKEN_MODE_PROBE_ATTRIBUTE]: isDark ? "dark" : "light" };
}

/** The terminal's colours in one mode, as the theme tokens give them; unset slots are absent. */
export interface TerminalTokenColors {
  background: string;
  foreground: string;
  cursor: string;
  cursorAccent: string;
  selection: string;
  /** ANSI 0 to 15; `undefined` where xterm's default applies. */
  ansi: readonly (string | undefined)[];
  /** The background tones Codex's input box is repainted with. */
  tones: { subtle: string; input: string; emphasis: string };
}

const TERMINAL_TOKEN_IDS = TERMINAL_TOKENS.map((token) => token.id);

/** A token's registry default in `mode`, with `var()` of another terminal token resolved. */
function registryDefault(id: string, mode: TokenMode): string {
  const token = TERMINAL_TOKENS.find((candidate) => candidate.id === id);
  const value =
    mode === "dark" ? (token?.default?.dark ?? token?.default?.light) : token?.default?.light;
  if (value === undefined || value === UNSET_VALUE) return "";
  const alias = /^var\(--([\w-]+)\)$/.exec(value);
  return alias ? registryDefault(alias[1], mode) : value;
}

/**
 * The terminal's colours in the given scheme, read from the `terminal-*` tokens (the
 * theme's, or the registry defaults). Where the token stylesheet isn't loaded (unit
 * tests), the registry defaults themselves.
 */
export function terminalTokenColors(isDark: boolean): TerminalTokenColors {
  const mode: TokenMode = isDark ? "dark" : "light";
  let values: Record<string, string> = readThemeTokens(TERMINAL_TOKEN_IDS, mode);
  if (!values["terminal-background"]) {
    values = Object.fromEntries(TERMINAL_TOKEN_IDS.map((id) => [id, registryDefault(id, mode)]));
  }
  const read = (id: string) => values[id] || "";
  return {
    background: read("terminal-background"),
    foreground: read("terminal-foreground"),
    cursor: read("terminal-cursor"),
    cursorAccent: read("terminal-cursor-accent"),
    selection: read("terminal-selection"),
    ansi: TERMINAL_ANSI_NAMES.map((name) => read(`terminal-ansi-${name}`) || undefined),
    tones: {
      subtle: read("terminal-tone-subtle"),
      input: read("terminal-tone-input"),
      emphasis: read("terminal-tone-emphasis"),
    },
  };
}
