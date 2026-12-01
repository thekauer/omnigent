// ⌘K's Quick Access prefixes, as VS Code's quick access registry: a leading prefix picks what
// the palette lists. Host only: the prefixes and what they list are the host's, so no
// extension can claim a prefix or read what is typed. `>` lists only commands, behind
// `omnigent.quickOpen.commandMode` (off by default, so `>` stays an ordinary character).

import { useEffect, useRef } from "react";

import { useConfigurationValue } from "@/configuration/useConfiguration";

/** The setting that turns on `>` command mode. */
export const COMMAND_MODE_SETTING = "omnigent.quickOpen.commandMode";

/** VS Code's prefix of the command list (`workbench.action.showCommands` opens with it). */
export const COMMANDS_PREFIX = ">";

export type QuickAccessMode = "default" | "commands";

export interface QuickAccessQuery {
  /** What the palette lists: everything, or commands only. */
  readonly mode: QuickAccessMode;
  /** The query the rows are filtered by: the typed text without its prefix. */
  readonly text: string;
}

/** The host's providers by prefix; the default list (`""`) is everything else. */
const PROVIDERS: readonly { readonly prefix: string; readonly mode: QuickAccessMode }[] =
  Object.freeze([{ prefix: COMMANDS_PREFIX, mode: "commands" }]);

/** What `query` asks for; with the prefixes off, always the default list and the query as typed. */
export function parseQuickAccess(query: string, prefixesEnabled: boolean): QuickAccessQuery {
  if (prefixesEnabled) {
    for (const provider of PROVIDERS) {
      if (query.startsWith(provider.prefix)) {
        return { mode: provider.mode, text: query.slice(provider.prefix.length).trimStart() };
      }
    }
  }
  return { mode: "default", text: query };
}

/** Whether `>` command mode is on (the setting, kept current). */
export function useCommandModeEnabled(): boolean {
  return useConfigurationValue<unknown>(COMMAND_MODE_SETTING) === true;
}

/** A query ⌘K opens with (see `CommandPaletteProps.openWith`). */
export interface PaletteOpenQuery {
  readonly query: string;
  readonly id: number;
}

/** Shows `openWith`'s query once per request while the palette is open. */
export function useOpenWithQuery(
  open: boolean,
  sessionsOnly: boolean,
  openWith: PaletteOpenQuery | null | undefined,
  setQuery: (query: string) => void,
): void {
  const applied = useRef<number | null>(null);
  useEffect(() => {
    if (!open || sessionsOnly || !openWith || applied.current === openWith.id) return;
    applied.current = openWith.id;
    setQuery(openWith.query);
  }, [open, sessionsOnly, openWith, setQuery]);
}
