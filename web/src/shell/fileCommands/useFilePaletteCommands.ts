// A file's actions in ⌘K, from the same model and host as its menus.

import { useMemo } from "react";
import { applyBuiltInRows, useBuiltInRowPolicy } from "@/menus/builtInRows";
import { type PaletteCommand, usePaletteCommands } from "@/store/paletteCommands";
import { FILE_ROW_COMMANDS, fileCommandId } from "@/workbench/fileCommands";
import { FILE_COMMAND_ICONS } from "./icons";
import type { FileCommandId } from "./model";
import { fileCommandTargetKey, type FileCommandTarget } from "./target";
import type { FileCommandsForPath } from "./useFileCommands";

/** The built-in command a file action stands for (`omnigent.files.*`), if it has one. */
export function builtInOfFileAction(id: FileCommandId): string | undefined {
  const row = FILE_ROW_COMMANDS.find((entry) => entry.model === id);
  return row === undefined ? undefined : fileCommandId(row.name);
}

/** The `{ path, isDirectory }` a file's built-in command gets, as its menu entries do. */
function fileArgsOf(target: FileCommandTarget) {
  return Object.freeze({
    path: target.relativePath ?? target.absolutePath ?? "",
    isDirectory: target.directory,
  });
}

const NO_COMMANDS: PaletteCommand[] = [];

/**
 * Offer `file`'s actions under "File" while `active`. `surface` names the
 * caller, so two surfaces offering files register apart.
 */
export function useFilePaletteCommands(
  surface: string,
  file: FileCommandsForPath,
  active: boolean,
): void {
  const { target, commands, run } = file;
  // The rows stand for their built-in commands, so a product's hides and replacements apply (MN9).
  const policy = useBuiltInRowPolicy();
  const paletteCommands = useMemo<PaletteCommand[]>(() => {
    if (!active || !target) return NO_COMMANDS;
    const rows = commands.map<PaletteCommand>((command) => {
      const builtIn = builtInOfFileAction(command.id);
      return {
        id: `file.${command.id}`,
        label: command.label,
        icon: FILE_COMMAND_ICONS[command.id],
        keywords: ["file", ...command.keywords],
        availability: command.availability,
        run: () => run(command.id),
        ...(builtIn === undefined ? {} : { builtIn, args: [fileArgsOf(target)] }),
      };
    });
    return applyBuiltInRows(rows, policy);
  }, [active, target, commands, run, policy]);
  // The source names the target, so a row built for another file never matches.
  const source = `file:${surface}:${target ? fileCommandTargetKey(target) : "none"}`;
  usePaletteCommands(source, "File", paletteCommands);
}
