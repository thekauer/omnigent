// The window's command registry, shared by every extension as in VS Code.
// Commands registered in the page run here; the rest go to the Node entries'
// commands through the dev server (nodeCommands.ts).
import { Disposable } from "./base";
import type { NodeCommandRoute, NodeProgressListener } from "./nodeCommands";

export type CommandHandler = (...args: unknown[]) => unknown;

/** A JSON copy of `value`: arguments and results cross the API as plain data. */
export function toPlainJson(value: unknown, what: string): unknown {
  if (value === undefined) return undefined;
  let json: string | undefined;
  try {
    json = JSON.stringify(value);
  } catch (error) {
    throw new TypeError(
      `${what} must be plain JSON: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  return json === undefined ? undefined : (JSON.parse(json) as unknown);
}

/**
 * A deep-frozen plain-JSON copy of `value`: the arguments a command gets (rule 10), so a handler
 * can't change the caller's values or another handler's.
 */
export function frozenPlainJson(value: unknown, what: string): unknown {
  return deepFreeze(toPlainJson(value, what));
}

function deepFreeze(value: unknown): unknown {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

/** Command namespaces only built-in owners may register: the host's and VS Code's. */
export const RESERVED_COMMAND_PREFIXES: readonly string[] = ["omnigent.", "workbench."];

/**
 * Why `owner`, not built in, may not register `id`, if it may not: an
 * extension's commands start with its own id (`<publisher>.<name>.`), the
 * `omnigent.` and `workbench.` namespaces are the host's, and no loaded
 * extension's namespace is another's. `loaded` is the loaded extensions' ids;
 * the owner of an id is the longest loaded extension id it starts with (as
 * `ownsCommand` and the setting keys decide), so `acme` can't register under a
 * loaded `acme.menus`'s `acme.menus.*`.
 */
export function commandIdProblem(
  owner: string,
  id: string,
  loaded: Iterable<string> = [],
): string | undefined {
  const reserved = RESERVED_COMMAND_PREFIXES.find((prefix) => id.startsWith(prefix));
  if (reserved !== undefined) {
    return `command '${id}': the '${reserved}' namespace is reserved for built-in commands`;
  }
  if (!id.startsWith(`${owner}.`)) {
    return `command '${id}' must start with the extension id ('${owner}.')`;
  }
  // Extension ids compare case-insensitively, as the host loads them.
  const name = id.toLowerCase();
  const ownerLength = owner.length;
  for (const other of loaded) {
    if (other.length > ownerLength && name.startsWith(`${other.toLowerCase()}.`)) {
      return `command '${id}' is in the namespace of the loaded extension '${other}'`;
    }
  }
  return undefined;
}

export interface CommandRegistrationOptions {
  /** A built-in owner: any id, and the shell's bridge may run it. */
  readonly builtIn?: boolean;
  /** The handler gets the {@link CommandCaller} (or undefined) before the arguments. */
  readonly receivesCaller?: boolean;
}

/** The extension a command runs for: its own call, or one of its menu entries, items or links. */
export interface CommandCaller {
  readonly extensionId: string;
}

/**
 * Whether `caller` is a third party: an extension outside the built-in publishers (`omnigent`,
 * `workbench`, which only built-in extensions may use). No caller is the host.
 */
export function isThirdPartyCaller(caller: CommandCaller | undefined): boolean {
  if (caller === undefined) return false;
  const id = String(caller.extensionId).toLowerCase();
  return !RESERVED_COMMAND_PREFIXES.some((prefix) => id.startsWith(prefix));
}

/**
 * What a run waits for before it is routed, by who runs it (`thirdParty`): a promise while the
 * product's policy is pending, or undefined. A rejected promise refuses the run.
 */
export type CommandSettleWait = (thirdParty: boolean) => Promise<void> | undefined;

/** Where a command runs under the product's policy: the command it runs instead, or a refusal. */
export type CommandGate = (
  id: string,
) => { readonly command: string } | { readonly refused: string };

export class CommandRegistry {
  private readonly handlers = new Map<
    string,
    { owner: string; handler: CommandHandler; builtIn: boolean; receivesCaller: boolean }
  >();
  private node: NodeCommandRoute | undefined;
  private gate: CommandGate | undefined;
  private awaitSettled: CommandSettleWait | undefined;
  private loadedOwners: () => Iterable<string> = () => [];

  /**
   * Routes every run through the product's policy. `awaitSettled` gives a promise while the
   * product's policy is pending: a run waits for it, then is routed under the policy it settled
   * to. A third party's run waits for the server's answer and is refused if it doesn't come in
   * time; a host run waits at most the boot probe's wait, then runs under the last-known policy
   * (menus plan, "Settled gate").
   */
  setGate(gate: CommandGate | undefined, awaitSettled?: CommandSettleWait): void {
    this.gate = gate;
    this.awaitSettled = awaitSettled;
  }

  /** The loaded extensions' ids, for the namespace check (see {@link commandIdProblem}). */
  setLoadedExtensions(loaded: () => Iterable<string>): void {
    this.loadedOwners = loaded;
  }

  constructor(node?: NodeCommandRoute) {
    this.node = node;
  }

  /** Routes unknown commands to the Node entries' commands (dev server only). */
  setNodeRoute(node: NodeCommandRoute): void {
    this.node = node;
  }

  /**
   * Registers `id` for `owner`; an id that exists, here or on the Node side,
   * throws, and so does an id outside a non-built-in owner's namespace.
   */
  register(
    owner: string,
    id: string,
    handler: CommandHandler,
    options: CommandRegistrationOptions = {},
  ): Disposable {
    if (typeof id !== "string" || id === "") throw new TypeError("command id must be a string");
    if (typeof handler !== "function") throw new TypeError("command handler must be a function");
    const builtIn = options.builtIn === true;
    const problem = builtIn ? undefined : commandIdProblem(owner, id, this.loadedOwners());
    if (problem !== undefined) throw new Error(problem);
    if (this.handlers.has(id) || this.node?.ownerOf(id) !== undefined) {
      throw new Error(`command '${id}' already exists`);
    }
    const entry = { owner, handler, builtIn, receivesCaller: options.receivesCaller === true };
    this.handlers.set(id, entry);
    return new Disposable(() => {
      if (this.handlers.get(id) === entry) this.handlers.delete(id);
    });
  }

  /** The extension that registered `id`, in the page or on the Node side; undefined if none. */
  ownerOf(id: string): string | undefined {
    return this.handlers.get(id)?.owner ?? this.node?.ownerOf(id);
  }

  /** Whether a built-in owner registered `id` in the page. */
  isBuiltIn(id: string): boolean {
    return this.handlers.get(id)?.builtIn === true;
  }

  /** Runs `id` as {@link execute} does, only when a built-in owns it (the shell's bridge). */
  executeBuiltIn(id: string, args: readonly unknown[]): Promise<unknown> {
    // The shell writes its context keys itself; `setContext` is the extensions' (no caller here).
    if (id === "setContext") {
      return Promise.reject(new Error("setContext is not run through the shell's bridge"));
    }
    if (!this.isBuiltIn(id)) {
      return Promise.reject(new Error(`command '${id}' is not a built-in command`));
    }
    // Gated like an extension's run: the product hides or replaces a built-in here too.
    return this.run(id, args, () => {}, undefined, true);
  }

  has(id: string): boolean {
    return this.handlers.has(id) || this.node?.ownerOf(id) !== undefined;
  }

  /**
   * Runs `id` with JSON copies of `args`; resolves with a JSON copy of its result. `caller` is
   * the extension it runs for, when an extension asked; none means the host.
   */
  async execute(
    id: string,
    args: readonly unknown[],
    onNodeProgress: NodeProgressListener,
    caller?: CommandCaller,
  ): Promise<unknown> {
    return this.run(id, args, onNodeProgress, caller, true);
  }

  /** {@link execute}; `gated` runs it through the product's gate (the extensions' runs). */
  private async run(
    requested: string,
    args: readonly unknown[],
    onNodeProgress: NodeProgressListener,
    caller: CommandCaller | undefined,
    gated: boolean,
  ): Promise<unknown> {
    // The arguments are copied before any wait, so a caller changing them meanwhile changes nothing.
    const plainArgs = frozenPlainJson([...args], "command arguments") as unknown[];
    let id = requested;
    if (gated && this.gate) {
      const settling = this.awaitSettled?.(isThirdPartyCaller(caller));
      if (settling) {
        try {
          await settling;
        } catch (error) {
          const reason = `'${requested}': ${error instanceof Error ? error.message : String(error)}`;
          console.warn(`[omnigent-extensions] ${reason}; not running it`);
          throw new Error(reason, { cause: error });
        }
      }
      const route = this.gate(requested);
      if ("refused" in route) {
        console.warn(`[omnigent-extensions] ${route.refused}; not running it`);
        throw new Error(route.refused);
      }
      id = route.command;
    }
    const entry = this.handlers.get(id);
    if (entry) {
      const result = entry.receivesCaller
        ? entry.handler(
            caller === undefined ? undefined : Object.freeze({ ...caller }),
            ...plainArgs,
          )
        : entry.handler(...plainArgs);
      return toPlainJson(await result, `the result of '${id}'`);
    }
    if (this.node?.ownerOf(id) !== undefined) {
      return this.node.execute(id, plainArgs, onNodeProgress);
    }
    throw new Error(`command '${id}' not found`);
  }
}
