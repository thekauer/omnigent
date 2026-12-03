// Built-in row menu commands (menus plan MN11): `omnigent.<kind>.<action>` take `{ <kind>Id }`
// (`automationId`, `workflowId`, `gridId`, `itemId`) from every caller: a row's menu, the palette,
// an extension's `executeCommand`. A command runs the action the row drawn for that id in the
// active mount offers now, newest row first, and refuses where no row offers it: a row's menu
// lists its commands only while the row is on screen, so a command for a row that isn't open here
// has nothing to run (as the tab commands do, surface-only).
import { useLayoutEffect, useRef } from "react";

import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";
import { MountedSurfaces } from "@/workbench/mountedSurfaces";
import { activeWorkbenchScope, useWorkbenchScope } from "@/workbench/workbenchScope";

/** One action a row offers: it may be async (a confirmation, a request). */
export type RowActionRun = () => void | Promise<void>;

/** The actions a row offers now, by the family's action names; a missing one is not offered. */
export type RowActions<Name extends string> = Partial<Record<Name, RowActionRun>>;

/** A row kind's commands: their prefix, the id argument they take, and their action names. */
export interface RowCommandFamily<Name extends string> {
  readonly prefix: string;
  readonly argName: string;
  readonly names: readonly Name[];
  readonly surfaces: MountedSurfaces<RowActions<Name>>;
}

const MAX_ROW_ID = 500;

export function rowCommandFamily<Name extends string>(
  prefix: string,
  argName: string,
  names: readonly Name[],
): RowCommandFamily<Name> {
  return Object.freeze({
    prefix,
    argName,
    names,
    surfaces: new MountedSurfaces<RowActions<Name>>(),
  });
}

/** The command that runs `name` on a row of `family`. */
export function rowCommandId<Name extends string>(
  family: RowCommandFamily<Name>,
  name: Name,
): string {
  return `${family.prefix}${name}`;
}

/** The row id a command gets from its arguments: a non-empty string, or a refusal. */
export function rowIdArg(command: string, argName: string, args: unknown): string {
  const record =
    typeof args === "object" && args !== null && !Array.isArray(args)
      ? (args as Record<string, unknown>)
      : undefined;
  const id = record?.[argName];
  if (typeof id !== "string" || id === "" || id.length > MAX_ROW_ID) {
    throw new TypeError(`${command} needs { ${argName} }`);
  }
  return id;
}

/** Offers `current` for row `id` while the row drawn in `mount` is mounted; returns its removal. */
export function setRowActions<Name extends string>(
  family: RowCommandFamily<Name>,
  id: string,
  mount: object,
  current: () => RowActions<Name>,
): () => void {
  return family.surfaces.register(id, mount, current);
}

/** Runs `name` for the row in `args` from the newest open row of `mount` that offers it. */
export async function runRowCommand<Name extends string>(
  family: RowCommandFamily<Name>,
  name: Name,
  args: unknown,
  mount: object = activeWorkbenchScope(),
): Promise<void> {
  const command = rowCommandId(family, name);
  const id = rowIdArg(command, family.argName, args);
  const run = family.surfaces
    .offering(id, mount)
    .map((current) => current()[name])
    .find((candidate) => candidate !== undefined);
  if (run === undefined) {
    throw new Error(`${command}: the row is not open here, or doesn't offer it now`);
  }
  await run();
}

/** Registers every `family` command as a built-in command; returns their removal. */
export function registerRowCommands<Name extends string>(
  commands: CommandRegistry,
  family: RowCommandFamily<Name>,
): Disposable {
  return Disposable.from(
    ...family.names.map((name) =>
      commands.register(
        BUILT_IN_COMMAND_OWNER,
        rowCommandId(family, name),
        (args: unknown) => runRowCommand(family, name, args),
        { builtIn: true },
      ),
    ),
  );
}

/**
 * Offers a row's actions while it is mounted, for `id` (none when the row has no id). The row
 * passes its current actions; the latest render's closures run.
 */
export function useRowActions<Name extends string>(
  family: RowCommandFamily<Name>,
  id: string | null,
  actions: RowActions<Name>,
): void {
  const latest = useRef(actions);
  latest.current = actions;
  const mount = useWorkbenchScope();
  useLayoutEffect(
    () => (id === null ? undefined : setRowActions(family, id, mount, () => latest.current)),
    [family, id, mount],
  );
}
