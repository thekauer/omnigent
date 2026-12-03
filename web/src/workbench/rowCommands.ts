// Built-in row menu commands (menus plan MN11): `omnigent.<kind>.<action>` take `{ <kind>Id }`
// (`automationId`, `workflowId`, `gridId`, `itemId`) from every caller: a row's menu, the palette,
// an extension's `executeCommand`. A command runs the action the row drawn for that id in the
// active mount offers now, newest row first, and refuses where no row offers it: a row's menu
// lists its commands only while the row is on screen, so a command for a row that isn't open here
// has nothing to run (as the tab commands do, surface-only). An action that deletes, runs or
// changes something asks the user in host UI first when a third party runs it (rule 10); the
// host's own runs (the row's menu, the palette) don't, as before.
import { useLayoutEffect, useRef } from "react";

import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandCaller, CommandRegistry } from "@/vscodeExtensions/commands";
import { confirmForCaller, type HostConfirmation } from "@/workbench/hostConfirmation";
import { MountedSurfaces } from "@/workbench/mountedSurfaces";
import { activeWorkbenchScope, useWorkbenchScope } from "@/workbench/workbenchScope";

/** One action a row offers: it may be async (a confirmation, a request). */
export type RowActionRun = () => void | Promise<void>;

/** The actions a row offers now, by the family's action names; a missing one is not offered. */
export type RowActions<Name extends string> = Partial<Record<Name, RowActionRun>>;

/** What a row tells the confirmation: its label, and per action a detail (such as its state). */
export interface RowDescription<Name extends string> {
  readonly label: string;
  readonly details?: Partial<Record<Name, string>>;
}

/** The confirmation a third party's run of an action opens, from the row's label and detail. */
export type RowConfirmation = (label: string, detail: string | undefined) => HostConfirmation;

/** A row's registration: its current actions and description. */
interface RowSurface<Name extends string> {
  readonly actions: RowActions<Name>;
  readonly description?: RowDescription<Name>;
}

/** A row kind's commands: their prefix, the id argument they take, and their action names. */
export interface RowCommandFamily<Name extends string> {
  readonly prefix: string;
  readonly argName: string;
  readonly names: readonly Name[];
  /** The actions a third party's run confirms first. */
  readonly confirmations: Readonly<Partial<Record<Name, RowConfirmation>>>;
  readonly surfaces: MountedSurfaces<RowSurface<Name>>;
}

const MAX_ROW_ID = 500;

export function rowCommandFamily<Name extends string>(
  prefix: string,
  argName: string,
  names: readonly Name[],
  confirmations: Partial<Record<Name, RowConfirmation>> = {},
): RowCommandFamily<Name> {
  return Object.freeze({
    prefix,
    argName,
    names,
    confirmations: Object.freeze({ ...confirmations }),
    surfaces: new MountedSurfaces<RowSurface<Name>>(),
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
  description?: () => RowDescription<Name>,
): () => void {
  return family.surfaces.register(id, mount, () => ({
    actions: current(),
    ...(description ? { description: description() } : {}),
  }));
}

/**
 * Runs `name` for the row in `args` from the newest open row of `mount` that offers it. A third
 * party's `caller` confirms the family's confirmed actions in `mount`'s dialog first, and the
 * action the row offers once confirmed runs.
 */
export async function runRowCommand<Name extends string>(
  family: RowCommandFamily<Name>,
  name: Name,
  args: unknown,
  mount: object = activeWorkbenchScope(),
  caller?: CommandCaller,
): Promise<void> {
  const command = rowCommandId(family, name);
  const id = rowIdArg(command, family.argName, args);
  const offered = () =>
    family.surfaces
      .offering(id, mount)
      .map((current) => current())
      .find((surface) => surface.actions[name] !== undefined);
  const before = offered();
  if (before === undefined) {
    throw new Error(`${command}: the row is not open here, or doesn't offer it now`);
  }
  const confirmation = family.confirmations[name];
  if (confirmation !== undefined) {
    const label = before.description?.label ?? id;
    await confirmForCaller(
      caller,
      command,
      confirmation(label, before.description?.details?.[name]),
      mount,
    );
  }
  // The row as it is now: it may have changed, or gone, while the dialog was open.
  const after = confirmation === undefined ? before : offered();
  const run = after?.actions[name];
  if (run === undefined) {
    throw new Error(`${command}: the row is not open here, or doesn't offer it now`);
  }
  // What the user confirmed must still be what runs (a paused row resumed meanwhile, renamed).
  if (
    confirmation !== undefined &&
    (after?.description?.label !== before.description?.label ||
      after?.description?.details?.[name] !== before.description?.details?.[name])
  ) {
    throw new Error(`${command}: the row changed while it was being confirmed`);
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
        (caller: unknown, args: unknown) =>
          runRowCommand(
            family,
            name,
            args,
            activeWorkbenchScope(),
            caller as CommandCaller | undefined,
          ),
        { builtIn: true, receivesCaller: true },
      ),
    ),
  );
}

/**
 * Offers a row's actions while it is mounted, for `id` (none when the row has no id). The row
 * passes its current actions and its description (for a confirmation); the latest render's run.
 */
export function useRowActions<Name extends string>(
  family: RowCommandFamily<Name>,
  id: string | null,
  actions: RowActions<Name>,
  description?: RowDescription<Name>,
): void {
  const latest = useRef({ actions, description });
  latest.current = { actions, description };
  const mount = useWorkbenchScope();
  useLayoutEffect(
    () =>
      id === null
        ? undefined
        : setRowActions(
            family,
            id,
            mount,
            () => latest.current.actions,
            () => latest.current.description ?? { label: id },
          ),
    [family, id, mount],
  );
}
