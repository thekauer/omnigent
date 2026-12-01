// Built-in session commands (menus plan MN5): `omnigent.session.<action>` takes `{ sessionId }`
// from every caller (a menu, the palette, an extension's `executeCommand`). A mounted surface of
// the session (its row or header) runs its own action and is authoritative: an action it doesn't
// offer is refused. Without one, the host's session command host (`shell/SessionCommandHost`)
// runs the action for any cached session the user can act on. A destructive action opens the
// host's confirmation, so it holds whoever calls it.
import type { QueryClient } from "@tanstack/react-query";

import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";
import { SESSION_ACTIONS_LOADING, SESSION_ACTIONS_UNAVAILABLE } from "@/lib/sessionCapabilities";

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

/** The surfaces offering actions for each session, read at run time; the newest mounted wins. */
const surfaces = new Map<string, (() => SessionActions)[]>();

/** Offers the actions `current` returns for `sessionId` while the surface is mounted. */
export function setSessionActions(sessionId: string, current: () => SessionActions): () => void {
  const stack = surfaces.get(sessionId) ?? [];
  stack.push(current);
  surfaces.set(sessionId, stack);
  return () => {
    const list = surfaces.get(sessionId);
    if (!list) return;
    const index = list.indexOf(current);
    if (index >= 0) list.splice(index, 1);
    if (list.length === 0) surfaces.delete(sessionId);
  };
}

/**
 * The run for `action` from the newest mounted surface that offers it, read now; a surface that
 * doesn't offer it (a header without "Move up") doesn't hide the row below it.
 */
export function offeredSessionAction(
  sessionId: string,
  action: SessionActionName,
): (() => void | Promise<void>) | undefined {
  const stack = surfaces.get(sessionId);
  for (let index = (stack?.length ?? 0) - 1; index >= 0; index -= 1) {
    const run = stack?.[index]?.()[action];
    if (run) return run;
  }
  return undefined;
}

/** The host's runner for an action no surface is mounted for; it refuses what it can't run. */
export type SessionCommandHost = (sessionId: string, action: SessionActionName) => Promise<void>;

let host: SessionCommandHost | undefined;

/** Installs the host (the app shell); returns its removal. */
export function setSessionCommandHost(next: SessionCommandHost): () => void {
  host = next;
  return () => {
    if (host === next) host = undefined;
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
 * Runs `action` for the session in `args`: the newest mounted surface that offers it, else the
 * host; with neither, the command refuses.
 */
export async function runSessionAction(
  command: string,
  action: SessionActionName,
  args: unknown,
): Promise<void> {
  const sessionId = sessionIdArg(command, args);
  const run = offeredSessionAction(sessionId, action);
  if (run) {
    await run();
    return;
  }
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
