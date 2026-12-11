// Built-in file commands (menus plan MN9): `omnigent.files.<name>` take `{ path, isDirectory? }`
// from every caller (a Files row's menu, an extension's `executeCommand`). The path is the
// workspace-relative file or folder the gesture named; the content stays with the surface. A
// command runs in the mount it is run in (the active one): the newest surface of that mount that
// shows the path resolves its target, and a hosted action (copy, reveal, the code editors) goes
// to the file action host, which re-checks it against the file's facts. The surface-only ways to
// open a row (in a new tab, as the root) run on the surface that shows it, and refuse elsewhere.
import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";
import { type HostedFileCommandId, requestFileAction } from "@/shell/fileCommands/fileActionStore";
import type { FileCommandId } from "@/shell/fileCommands/model";
import type { FileCommandTarget } from "@/shell/fileCommands/target";
import { activeWorkbenchScope, type WorkbenchScope } from "@/workbench/workbenchScope";
import { MountedSurfaces } from "@/workbench/mountedSurfaces";

export const FILE_COMMAND_PREFIX = "omnigent.files.";

/**
 * The Files row menu's items, in the order the menu lists them: the command's name, the file
 * model's action it carries out (`null` for a surface-only open), and the context key its `when`
 * reads (the surface sets it from the model's availability).
 */
export const FILE_ROW_COMMANDS: readonly FileRowCommand[] = Object.freeze([
  {
    name: "openInNewTab",
    model: "open-in-new-tab",
    hosted: false,
    key: "omnigent.files.canOpenInNewTab",
  },
  { name: "openAsRoot", model: "open-as-root", hosted: false, key: "omnigent.files.canOpenAsRoot" },
  { name: "copyPath", model: "copy-path", hosted: true, key: "omnigent.files.canCopyPath" },
  {
    name: "copyRelativePath",
    model: "copy-relative-path",
    hosted: true,
    key: "omnigent.files.canCopyRelativePath",
  },
  { name: "copyLink", model: "copy-link", hosted: true, key: "omnigent.files.canCopyLink" },
  { name: "share", model: "share", hosted: true, key: "omnigent.files.canShare" },
  { name: "reveal", model: "reveal", hosted: true, key: "omnigent.files.canReveal" },
  {
    name: "openInVSCode",
    model: "open-in-vscode",
    hosted: true,
    key: "omnigent.files.canOpenInVSCode",
  },
  {
    name: "openInCursor",
    model: "open-in-cursor",
    hosted: true,
    key: "omnigent.files.canOpenInCursor",
  },
]);

export interface FileRowCommand {
  /** The command is `omnigent.files.<name>`. */
  readonly name: string;
  /** The file model's action the row carries out, and its title and availability are from. */
  readonly model: FileCommandId;
  /** A hosted action goes to the file action host; the others are the surface's own opens. */
  readonly hosted: boolean;
  /** The context key the menu's `when` reads, set from the model's availability. */
  readonly key: string;
}

/** The surface-only ways to open a row; each returns whether the surface opened it. */
export interface FileSurfaceOpens {
  readonly openInNewTab?: (path: string, directory: boolean) => boolean;
  readonly openAsRoot?: (path: string, directory: boolean) => boolean;
}

/** A surface that shows workspace files, as the commands see it. */
export interface FileSurface {
  /** The target of `path` (workspace-relative) as this surface shows it; `null` outside it. */
  readonly targetOf: (path: string, directory: boolean) => FileCommandTarget | null;
  readonly opens?: FileSurfaceOpens;
}

/** The command that runs `name` on a file. */
export function fileCommandId(name: string): string {
  return `${FILE_COMMAND_PREFIX}${name}`;
}

const MAX_PATH_LENGTH = 4096;

/** The `{ path, isDirectory? }` a file command gets: a frozen copy, or a refusal. */
export function fileArgs(
  command: string,
  args: unknown,
): { readonly path: string; readonly directory: boolean } {
  const record =
    typeof args === "object" && args !== null && !Array.isArray(args)
      ? (args as Record<string, unknown>)
      : {};
  const { path, isDirectory } = record;
  if (typeof path !== "string" || path === "" || path.length > MAX_PATH_LENGTH) {
    throw new TypeError(`${command} needs { path }`);
  }
  if (isDirectory !== undefined && typeof isDirectory !== "boolean") {
    throw new TypeError(`${command}: isDirectory must be a boolean`);
  }
  if (!isPlainPath(path)) throw new TypeError(`${command}: the path is not a plain workspace path`);
  return Object.freeze({ path, directory: isDirectory === true });
}

/**
 * A path with no control characters and no `..` segment (either separator). A segment is read as
 * Windows reads it, with trailing dots and spaces trimmed, so `.. ` and `...` count as `..`.
 */
export function isPlainPath(path: string): boolean {
  // eslint-disable-next-line no-control-regex -- control characters are what this refuses
  if (/[\u0000-\u001f\u007f]/.test(path)) return false;
  return !path.split(/[\\/]/).some((segment) => /^\.\.[. ]*$/.test(segment));
}

/**
 * A target a command may act on: a plain path inside the workspace (a surface resolves it
 * against the workspace root; one outside the root has no relative path).
 */
export function insideWorkspace(target: FileCommandTarget): boolean {
  return target.relativePath !== null && isPlainPath(target.relativePath);
}

/** The file surfaces drawn per mount (rule 13). */
const surfaces = new MountedSurfaces<FileSurface>();

/** Offers `current` for the files `mount` shows; returns its removal. */
export function setFileSurface(mount: WorkbenchScope, current: () => FileSurface): () => void {
  return surfaces.registerSingle(mount, current);
}

/** Runs the file command `name` on `args.path` in the active mount; refuses where it isn't shown. */
export function runFileCommand(name: string, args: unknown): void {
  const command = fileCommandId(name);
  const row = FILE_ROW_COMMANDS.find((entry) => entry.name === name);
  if (!row) throw new Error(`${command}: no such file command`);
  const { path, directory } = fileArgs(command, args);
  const mount = activeWorkbenchScope();
  if (!row.hosted) {
    const opens = row.name === "openInNewTab" ? "openInNewTab" : "openAsRoot";
    for (const current of surfaces.ofMount(mount)) {
      if (current().opens?.[opens]?.(path, directory)) return;
    }
    throw new Error(`${command}: the file is not open here`);
  }
  const targets = surfaces
    .ofMount(mount)
    .map((current) => current().targetOf(path, directory))
    .filter((target) => target !== null);
  const [target] = targets;
  if (target === undefined) throw new Error(`${command}: the file is not open here`);
  // Two sessions' surfaces showing the same path: which file is meant is unclear, so none runs.
  // A fact a surface doesn't know yet (null) is no conflict.
  const differ = (a: string | null, b: string | null) => a !== null && b !== null && a !== b;
  if (
    targets.some(
      (other) =>
        differ(other.conversationId, target.conversationId) ||
        differ(other.hostId, target.hostId) ||
        differ(other.absolutePath, target.absolutePath),
    )
  ) {
    throw new Error(`${command}: more than one session here shows the path`);
  }
  if (!insideWorkspace(target)) throw new Error(`${command}: the file is outside the workspace`);
  requestFileAction(target, row.model as HostedFileCommandId);
}

/** Registers every file command as a built-in command. */
export function registerFileCommands(commands: CommandRegistry): Disposable {
  return Disposable.from(
    ...FILE_ROW_COMMANDS.map(({ name }) =>
      commands.register(
        BUILT_IN_COMMAND_OWNER,
        fileCommandId(name),
        async (args) => runFileCommand(name, args),
        { builtIn: true },
      ),
    ),
  );
}
