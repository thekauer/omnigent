// The host's own toast buttons as built-in commands (menus plan MN12, decision 16): a button of a
// host toast runs `omnigent.toast.<action>`, and the command registry lists each id. Only the host
// runs them: an extension's call is refused, since a toast's action answers what the user chose on
// that toast, and no extension can choose it for them. The toasts register their handlers where
// they are defined; the registry gets one dispatcher per id.
import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";

export const UNDO_ARCHIVE_COMMAND = "omnigent.toast.undoArchive";
export const VIEW_ARCHIVED_COMMAND = "omnigent.toast.viewArchived";
export const UNDO_UNPIN_COMMAND = "omnigent.toast.undoUnpin";
export const OPEN_CLONE_COMMAND = "omnigent.toast.openClone";
export const RETRY_RESUME_COMMAND = "omnigent.toast.retryResume";

/** Every host toast command, in the order the registry lists them. */
export const HOST_TOAST_COMMANDS: readonly string[] = Object.freeze([
  UNDO_ARCHIVE_COMMAND,
  VIEW_ARCHIVED_COMMAND,
  UNDO_UNPIN_COMMAND,
  OPEN_CLONE_COMMAND,
  RETRY_RESUME_COMMAND,
]);

/** A handler gets the arguments the button (or the command's caller) passed. */
export type HostToastHandler = (...args: unknown[]) => void;

const handlers = new Map<string, HostToastHandler>();

/** Registers the handler of host toast command `command`; returns its removal. */
export function registerHostToastCommand(command: string, handler: HostToastHandler): () => void {
  if (!HOST_TOAST_COMMANDS.includes(command)) {
    throw new Error(`${command} is not a host toast command`);
  }
  handlers.set(command, handler);
  return () => {
    if (handlers.get(command) === handler) handlers.delete(command);
  };
}

/** Runs host toast command `command` with `args`; a command with no handler (its toast is gone) does nothing. */
export function runHostToastCommand(command: string, ...args: unknown[]): void {
  handlers.get(command)?.(...args);
}

/** A toast button that runs a host toast command (`label` as the button's text, as before). */
export function hostToastAction(
  label: string,
  command: string,
  ...args: unknown[]
): { label: string; onClick: () => void } {
  return { label, onClick: () => runHostToastCommand(command, ...args) };
}

/** Adds the host toast commands to the registry: built-in, host-run only (an extension's call is refused). */
export function registerHostToastCommands(commands: CommandRegistry): Disposable {
  return Disposable.from(
    ...HOST_TOAST_COMMANDS.map((command) =>
      commands.register(
        BUILT_IN_COMMAND_OWNER,
        command,
        (caller: unknown, ...args: unknown[]) => {
          if (caller !== undefined) {
            throw new Error(`${command} runs for the host's own toasts only`);
          }
          runHostToastCommand(command, ...args);
        },
        { builtIn: true, receivesCaller: true },
      ),
    ),
  );
}
