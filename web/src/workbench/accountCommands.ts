// Built-in account commands (menus plan MN11): `omnigent.switchServer` takes `{ url }` and
// `omnigent.addServer` and `omnigent.signOut` take nothing. They run in the active mount, through
// the newest open account menu that offers them: a switch needs its server in that menu's list,
// so a command can't reach a server the menu doesn't show. With no open menu they refuse. Only the
// host runs them: an extension's call (or its menu entry) is refused, since signing out, switching
// or adding a server changes the user's session, and an open menu is no gesture of the user's.
import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";
import { MountedSurfaces } from "@/workbench/mountedSurfaces";
import { activeWorkbenchScope } from "@/workbench/workbenchScope";

/** What the account menu offers now: the servers it lists, and the actions it runs. */
export interface AccountActions {
  /** The server URLs the menu lists for switching (managed and recent ones). */
  readonly servers: readonly string[];
  readonly switchServer: (url: string) => void | Promise<void>;
  readonly addServer?: () => void;
  readonly signOut?: () => void | Promise<void>;
}

export const SWITCH_SERVER_COMMAND = "omnigent.switchServer";
export const ADD_SERVER_COMMAND = "omnigent.addServer";
export const SIGN_OUT_COMMAND = "omnigent.signOut";

const MAX_SERVER_URL = 2048;

const surfaces = new MountedSurfaces<AccountActions>();

/** Offers `current` while the account menu drawn in `mount` is open; returns its removal. */
export function setAccountActions(mount: object, current: () => AccountActions): () => void {
  return surfaces.registerSingle(mount, current);
}

/** The `{ url }` a switch command gets: a non-empty string, or a refusal. */
export function serverUrlArg(args: unknown): string {
  const url =
    typeof args === "object" && args !== null && !Array.isArray(args)
      ? (args as Record<string, unknown>).url
      : undefined;
  if (typeof url !== "string" || url === "" || url.length > MAX_SERVER_URL) {
    throw new TypeError(`${SWITCH_SERVER_COMMAND} needs { url }`);
  }
  return url;
}

/** Switches to `url` from the newest open account menu in `mount` that lists it. */
export async function runSwitchServer(args: unknown, mount: object = activeWorkbenchScope()) {
  const url = serverUrlArg(args);
  const listing = surfaces
    .ofMount(mount)
    .map((current) => current())
    .find((actions) => actions.servers.includes(url));
  if (listing === undefined) {
    throw new Error(`${SWITCH_SERVER_COMMAND}: the server is not listed in an open account menu`);
  }
  await listing.switchServer(url);
}

export async function runAccountAction(
  command: typeof ADD_SERVER_COMMAND | typeof SIGN_OUT_COMMAND,
  mount: object = activeWorkbenchScope(),
): Promise<void> {
  const run = surfaces
    .ofMount(mount)
    .map((current) => {
      const actions = current();
      return command === ADD_SERVER_COMMAND ? actions.addServer : actions.signOut;
    })
    .find((candidate) => candidate !== undefined);
  if (run === undefined) {
    throw new Error(`${command}: no account menu is open here offers it`);
  }
  await run();
}

/** Refuses a run for an extension: the account commands are the host's own. */
function refuseExtensionCaller(command: string, caller: unknown): void {
  if (caller !== undefined) throw new Error(`${command} runs from the host's account menu only`);
}

/** Registers the account commands as built-in commands; returns their removal. */
export function registerAccountCommands(commands: CommandRegistry): Disposable {
  return Disposable.from(
    commands.register(
      BUILT_IN_COMMAND_OWNER,
      SWITCH_SERVER_COMMAND,
      (caller: unknown, args: unknown) => {
        refuseExtensionCaller(SWITCH_SERVER_COMMAND, caller);
        return runSwitchServer(args);
      },
      { builtIn: true, receivesCaller: true },
    ),
    commands.register(
      BUILT_IN_COMMAND_OWNER,
      ADD_SERVER_COMMAND,
      (caller: unknown) => {
        refuseExtensionCaller(ADD_SERVER_COMMAND, caller);
        return runAccountAction(ADD_SERVER_COMMAND);
      },
      { builtIn: true, receivesCaller: true },
    ),
    commands.register(
      BUILT_IN_COMMAND_OWNER,
      SIGN_OUT_COMMAND,
      (caller: unknown) => {
        refuseExtensionCaller(SIGN_OUT_COMMAND, caller);
        return runAccountAction(SIGN_OUT_COMMAND);
      },
      { builtIn: true, receivesCaller: true },
    ),
  );
}
