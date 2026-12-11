// The commands mounted features offer ⌘K (see `featurePaletteRows`), for either palette:
// their rows, and running the one accepted. They load only where the sidebar shows as tabs.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { applyBuiltInRows, useBuiltInRowPolicy } from "@/menus/builtInRows";
import {
  EXTENSION_COMMANDS_HEADING,
  EXTENSION_COMMANDS_SOURCE,
  runContributedPaletteCommand,
  useContributedPaletteCommands,
} from "@/menus/useContributedPaletteCommands";
import type { PaletteCommand } from "@/store/paletteCommands";
import { useWorkbenchScope } from "@/workbench/workbenchScope";

import type { FeaturePaletteRow, FeaturePaletteSource } from "./featurePaletteRows";
import { continueInPalette } from "./palettePages";
import { useTabsSidebar } from "./useTabsSidebar";

export type { FeaturePaletteRow };

let loading: Promise<FeaturePaletteSource> | null = null;
let loaded: FeaturePaletteSource | null = null;

/** The rows' source; a failed load is forgotten, so the next mount tries again. */
function loadSource(): Promise<FeaturePaletteSource> {
  loading ??= import("./featurePaletteRows").then(
    (module) => {
      loaded = module.featurePaletteSource;
      return loaded;
    },
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

const NO_ROWS: readonly FeaturePaletteRow[] = [];

/** An extension command's row id: no feature row's (`<source>\u0000<id>`) starts so. */
const EXTENSION_ROW_PREFIX = "\u0001extension\u0001";

function extensionRow(command: PaletteCommand): FeaturePaletteRow {
  const id = command.id.slice(`${EXTENSION_COMMANDS_SOURCE}:`.length);
  return {
    id: `${EXTENSION_ROW_PREFIX}${id}`,
    heading: EXTENSION_COMMANDS_HEADING,
    label: command.label,
    // The extension's name, so the row says whose command it is (menus plan MN4).
    ...(command.description === undefined ? {} : { description: command.description }),
    icon: command.icon,
    keywords: command.keywords,
    ...(command.shortcutKeys ? { shortcut: command.shortcutKeys } : {}),
    ...(command.availability?.available === false
      ? { disabledReason: command.availability.reason }
      : {}),
    ...(command.continuesInPalette ? { continuesInPalette: true } : {}),
  };
}
const noSubscription = () => () => {};

export interface FeaturePaletteCommands {
  /** The rows to list while the palette is open. */
  rows: readonly FeaturePaletteRow[];
  /**
   * Run the row's command as it's offered now; one withdrawn or unavailable since does
   * nothing. `close` closes the palette unless the command keeps it open.
   */
  accept: (row: FeaturePaletteRow, close: () => void) => void;
  /** The palette dialog's `onCloseAutoFocus`: a command that moves focus runs once it's back. */
  onCloseAutoFocus: () => void;
}

export function useFeaturePaletteCommands(open: boolean): FeaturePaletteCommands {
  // The rows of the app this palette is open in.
  const mount = useWorkbenchScope().id;
  // Where the sidebar shows as tabs, as the app shell decides; elsewhere nothing loads.
  const enabled = useTabsSidebar();
  const [source, setSource] = useState(loaded);
  useEffect(() => {
    if (!enabled || source !== null) return;
    // Without its rows the palette still lists everything else.
    loadSource().then(
      (value) => setSource(value),
      (error: unknown) => console.warn("[palette] workspace commands failed to load:", error),
    );
  }, [enabled, source]);
  const listed = enabled && open ? source : null;
  const featureRows = useSyncExternalStore(
    listed?.subscribe ?? noSubscription,
    () => listed?.rows(mount) ?? NO_ROWS,
  );
  // Extensions' commands (menus plan MN4), wherever the sidebar shows.
  const extensionCommands = useContributedPaletteCommands(open);
  // The product's hiding and replacement of the built-in commands these rows stand for.
  const policy = useBuiltInRowPolicy();
  const rows = useMemo(
    () =>
      applyBuiltInRows(
        extensionCommands.length === 0
          ? featureRows
          : [...featureRows, ...extensionCommands.map(extensionRow)],
        policy,
      ),
    [featureRows, extensionCommands, policy],
  );

  const runAfterClose = useRef<(() => void) | null>(null);
  // Reopened before the last close handed focus back, the user moved on: that close's command
  // never runs, rather than on some later, unrelated close.
  useEffect(() => {
    if (open) runAfterClose.current = null;
  }, [open]);
  const accept = useCallback(
    (row: FeaturePaletteRow, close: () => void) => {
      // A built-in row the product replaces runs its replacement in this mount.
      if (row.run !== undefined) {
        close();
        row.run();
        return;
      }
      if (row.id.startsWith(EXTENSION_ROW_PREFIX)) {
        // Run once the palette closed and gave focus back, so the command may move it.
        const command = row.id.slice(EXTENSION_ROW_PREFIX.length);
        // Unless it continues in the palette: it runs with the palette open, which closes once it
        // ran unless the command showed a page in its place.
        if (row.continuesInPalette) {
          void continueInPalette(mount, () => runContributedPaletteCommand(command)).then(
            (result) => {
              if (result !== "keepOpen") close();
            },
          );
          return;
        }
        runAfterClose.current = () => void runContributedPaletteCommand(command);
        close();
        return;
      }
      const command = source?.command(row.id, mount) ?? null;
      if (command === null) {
        close();
        return;
      }
      if (command.keepsPaletteOpen) {
        command.run();
        return;
      }
      if (command.movesFocus) runAfterClose.current = command.run;
      close();
      if (!command.movesFocus) command.run();
    },
    [source, mount],
  );
  const onCloseAutoFocus = useCallback(() => {
    const run = runAfterClose.current;
    runAfterClose.current = null;
    // The dialog returns focus right after this handler, so the command runs after that.
    if (run) queueMicrotask(run);
  }, []);
  return useMemo(() => ({ rows, accept, onCloseAutoFocus }), [rows, accept, onCloseAutoFocus]);
}
