// Built-in session commands (menus plan MN5): `omnigent.session.<action>` takes `{ sessionId }`
// from every caller (a menu, the palette, an extension's `executeCommand`). The run happens in the
// mount the command is run in (the active one): the newest surface of the session in that mount
// that offers the action runs it, and a surface that doesn't offer it is passed over (the row
// below, or the host). With none, the mount's session command host (`shell/SessionCommandHost`,
// one per mount) runs it for a cached session that mount can act on, and no host refuses. A
// destructive action opens the confirmation of the mount that runs it, so it holds whoever calls.
import type { QueryClient } from "@tanstack/react-query";

import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";
import { SESSION_ACTIONS_LOADING, SESSION_ACTIONS_UNAVAILABLE } from "@/lib/sessionCapabilities";
import { activeWorkbenchScope } from "@/workbench/workbenchScope";
import { MountedSurfaces } from "@/workbench/mountedSurfaces";

/** The actions a session's surface offers, by the plan's names; each is optional. */
export interface SessionActions {
  readonly pin?: () => void | Promise<void>;
  readonly mute?: () => void | Promise<void>;
  readonly markUnread?: () => void | Promise<void>;
  readonly markRead?: () => void | Promise<void>;
  /** Needs a surface: the inline rename. */
  readonly rename?: () => void | Promise<void>;
  readonly share?: () => void | Promise<void>;
  /** Refuses (throws) while the session's details can't tell whether a fork is possible. */
  readonly fork?: () => void | Promise<void>;
  readonly createAutomation?: () => void | Promise<void>;
  readonly archive?: () => void | Promise<void>;
  /** Opens the host's confirmation. */
  readonly stop?: () => void | Promise<void>;
  /** Opens the host's confirmation. */
  readonly delete?: () => void | Promise<void>;
  /** Opens the host's confirmation. */
  readonly leave?: () => void | Promise<void>;
  /** Needs a surface's list: "Add nested agent" (the row, the header). */
  readonly addNestedAgent?: () => void | Promise<void>;
  /** Downloads the transcript; the host can run it for any cached session. */
  readonly export?: () => void | Promise<void>;
  /** Needs a surface: the header's agent info panel. */
  readonly showAgentInfo?: () => void | Promise<void>;
  /** Needs a surface: swaps with the row above in the custom order. */
  readonly moveUp?: () => void | Promise<void>;
  /** Needs a surface: swaps with the row below in the custom order. */
  readonly moveDown?: () => void | Promise<void>;
}

export type SessionActionName = keyof SessionActions;

export const SESSION_ACTION_NAMES: readonly SessionActionName[] = Object.freeze([
  "pin",
  "mute",
  "markUnread",
  "markRead",
  "rename",
  "share",
  "fork",
  "createAutomation",
  "archive",
  "stop",
  "delete",
  "leave",
  "addNestedAgent",
  "export",
  "showAgentInfo",
  "moveUp",
  "moveDown",
]);

/** Actions that need a mounted surface; the host refuses them (documented, tested). */
export const SURFACE_ONLY_SESSION_ACTIONS: ReadonlySet<SessionActionName> = new Set([
  "rename",
  "showAgentInfo",
  "moveUp",
  "moveDown",
]);

export const SESSION_COMMAND_PREFIX = "omnigent.session.";

/** The command that runs `action` on a session. */
export function sessionCommandId(action: SessionActionName): string {
  return `${SESSION_COMMAND_PREFIX}${action}`;
}

const MAX_SESSION_ID = 500;

/** The surfaces offering actions for each session, per mount, read at run time. */
const surfaces = new MountedSurfaces<SessionActions>();

/**
 * Offers the actions `current` returns for `sessionId` while the surface drawn in `mount` is
 * mounted; a run from another mount never reaches it.
 */
export function setSessionActions(
  sessionId: string,
  mount: object,
  current: () => SessionActions,
): () => void {
  return surfaces.register(sessionId, mount, current);
}

/**
 * The run for `action` from the newest surface of `mount` that offers it, read now; a surface
 * that doesn't offer it (a header without "Move up") doesn't hide the row below it.
 */
export function offeredSessionAction(
  sessionId: string,
  action: SessionActionName,
  mount: object = activeWorkbenchScope(),
): (() => void | Promise<void>) | undefined {
  for (const current of surfaces.offering(sessionId, mount)) {
    const run = current()[action];
    if (run) return run;
  }
  return undefined;
}

/** The host's runner for an action no surface is mounted for; it refuses what it can't run. */
export type SessionCommandHost = (sessionId: string, action: SessionActionName) => Promise<void>;

/** Each mount's host (keyed by its scope, as its surfaces are): a run reaches its own mount's only. */
const hosts = new WeakMap<object, SessionCommandHost>();

/** Installs `mount`'s host (its app shell); returns its removal. */
export function setSessionCommandHost(mount: object, next: SessionCommandHost): () => void {
  hosts.set(mount, next);
  return () => {
    if (hosts.get(mount) === next) hosts.delete(mount);
  };
}

/** The `{ sessionId }` a session command gets: a frozen copy's id, or a refusal. */
export function sessionIdArg(command: string, args: unknown): string {
  const record =
    typeof args === "object" && args !== null && !Array.isArray(args)
      ? (args as Record<string, unknown>)
      : undefined;
  const sessionId = record?.sessionId;
  if (typeof sessionId !== "string" || sessionId === "" || sessionId.length > MAX_SESSION_ID) {
    throw new TypeError(`${command} needs { sessionId }`);
  }
  return sessionId;
}

/**
 * Runs `action` for the session in `args` in `mount`: the newest mounted surface of that mount that
 * offers it, else the mount's host; with neither, the command refuses.
 */
export async function runSessionAction(
  command: string,
  action: SessionActionName,
  args: unknown,
  mount: object = activeWorkbenchScope(),
): Promise<void> {
  const sessionId = sessionIdArg(command, args);
  const run = offeredSessionAction(sessionId, action, mount);
  if (run) {
    await run();
    return;
  }
  const host = hosts.get(mount);
  if (!host) throw new Error(`${command}: the session is not open here`);
  await host(sessionId, action);
}

/**
 * The reason a fork can't start yet, from the session's cached details (the menu's own gate
 * reads the same query); undefined when it can. Read at run time, so no per-row fetch.
 */
export function sessionForkRefusal(
  queryClient: QueryClient,
  sessionId: string,
): string | undefined {
  const state = queryClient.getQueryState(["session", sessionId]);
  if (queryClient.getQueryData(["session", sessionId]) !== undefined) return undefined;
  return state?.status === "error" ? SESSION_ACTIONS_UNAVAILABLE : SESSION_ACTIONS_LOADING;
}

/** Registers `omnigent.session.<action>` as built-in commands; returns their removal. */
export function registerSessionCommands(commands: CommandRegistry): Disposable {
  return Disposable.from(
    ...SESSION_ACTION_NAMES.map((action) => {
      const id = sessionCommandId(action);
      return commands.register(
        BUILT_IN_COMMAND_OWNER,
        id,
        (args: unknown) => runSessionAction(id, action, args),
        { builtIn: true },
      );
    }),
  );
}
