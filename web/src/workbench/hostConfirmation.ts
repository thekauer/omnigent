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

/** Installs `open` as the confirmation of `mount` while it is mounted; returns its removal. */
export function setHostConfirmation(mount: object, open: () => HostConfirmationOpener): () => void {
  return hosts.registerSingle(mount, open);
}

/**
 * Asks the user in `mount`'s dialog before a third party's run of a built-in command. A host run
 * (no caller, or a built-in extension's) passes at once. Refuses when the mount has no dialog, the
 * dialog is busy, or the user cancels.
 */
export async function confirmForCaller(
  caller: CommandCaller | undefined,
  command: string,
  confirmation: HostConfirmation,
  mount: object,
): Promise<void> {
  if (caller === undefined || !isThirdPartyCaller(caller)) return;
  const open = hosts.ofMount(mount)[0];
  if (open === undefined) {
    throw new Error(`${command}: no confirmation is available here`);
  }
  const confirmed = await open()({ ...confirmation, extensionId: caller.extensionId });
  if (!confirmed) throw new Error(`${command}: the user cancelled it`);
}
