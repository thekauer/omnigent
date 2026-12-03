// The host's confirmation for a built-in command an extension runs (menus plan rule 10): a row
// command that deletes, runs or changes something asks the user in host UI first when a third
// party calls it, so no extension acts on the user's data without a gesture. The host's own runs
// (a row's menu, the palette) never ask, as before. Each mount draws its own dialog.
import { type CommandCaller, isThirdPartyCaller } from "@/vscodeExtensions/commands";
import { MountedSurfaces } from "@/workbench/mountedSurfaces";

/** What the dialog says: plain text, the host's own words around the row's label. */
export interface HostConfirmation {
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly destructive?: boolean;
}

/** A confirmation request: the dialog's text and the extension asking. */
export interface HostConfirmationRequest extends HostConfirmation {
  readonly extensionId: string;
}

/** Opens the dialog; resolves whether the user confirmed. Rejects while another is open. */
export type HostConfirmationOpener = (request: HostConfirmationRequest) => Promise<boolean>;

const hosts = new MountedSurfaces<HostConfirmationOpener>();

/** After the user cancels an extension's request, its next ones are refused for this long. */
export const HOST_CONFIRMATION_COOLDOWN_MS = 5_000;

/** Until when each extension's requests are refused (a request cancelled, by its extension id). */
const cooldowns = new Map<string, number>();

/** Installs `open` as the confirmation of `mount` while it is mounted; returns its removal. */
export function setHostConfirmation(mount: object, open: () => HostConfirmationOpener): () => void {
  return hosts.registerSingle(mount, open);
}

/**
 * Asks the user in `mount`'s dialog before a third party's run of a built-in command. A host run
 * (no caller, or a built-in extension's) passes at once. Refuses when the mount has no dialog, the
 * dialog is busy, or the user cancels; after a cancel the extension's requests are refused for
 * {@link HOST_CONFIRMATION_COOLDOWN_MS}, so it can't reopen the dialog until the user gives in.
 */
export async function confirmForCaller(
  caller: CommandCaller | undefined,
  command: string,
  confirmation: HostConfirmation,
  mount: object,
): Promise<void> {
  if (caller === undefined || !isThirdPartyCaller(caller)) return;
  const extensionId = caller.extensionId.toLowerCase();
  if ((cooldowns.get(extensionId) ?? 0) > Date.now()) {
    throw new Error(`${command}: the user just cancelled this extension's request`);
  }
  const open = hosts.ofMount(mount)[0];
  if (open === undefined) {
    throw new Error(`${command}: no confirmation is available here`);
  }
  const confirmed = await open()({ ...confirmation, extensionId: caller.extensionId });
  if (!confirmed) {
    cooldowns.set(extensionId, Date.now() + HOST_CONFIRMATION_COOLDOWN_MS);
    throw new Error(`${command}: the user cancelled it`);
  }
}

/** For tests: forgets the cooldowns. */
export function resetHostConfirmationsForTests(): void {
  cooldowns.clear();
}
