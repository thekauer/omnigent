// Built-in project commands (menus plan MN5): `omnigent.project.<action>` takes `{ projectId }`
// from every caller (the project row's menu, the palette, an extension's `executeCommand`). The run
// happens in the mount the command is run in (the active one): the newest row of the project in
// that mount that offers the action runs it, and a row that doesn't offer it is passed over. With
// none, the mount's project command host (`shell/ProjectCommandHost`, one per mount) runs it for a
// cached project, and no host refuses. Destructive actions open the confirmation of the mount that
// runs them, so it holds whoever calls.
import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";
import { activeWorkbenchScope } from "@/workbench/workbenchScope";
import { MountedSurfaces } from "@/workbench/mountedSurfaces";

/** The actions a project row offers, by the plan's names; each is optional. */
export interface ProjectActions {
  readonly newSession?: () => void | Promise<void>;
  /** Needs a surface: the inline rename dialog's name field. */
  readonly rename?: () => void | Promise<void>;
  /** Opens the host's project settings dialog. */
  readonly openSettings?: () => void | Promise<void>;
  /** Opens the host's confirmation. */
  readonly delete?: () => void | Promise<void>;
}

export type ProjectActionName = keyof ProjectActions;

export const PROJECT_ACTION_NAMES: readonly ProjectActionName[] = Object.freeze([
  "newSession",
  "rename",
  "openSettings",
  "delete",
]);

/** Actions that need a mounted row; the host refuses them (documented, tested). */
export const SURFACE_ONLY_PROJECT_ACTIONS: ReadonlySet<ProjectActionName> = new Set(["rename"]);

export const PROJECT_COMMAND_PREFIX = "omnigent.project.";

/** The command that runs `action` on a project. */
export function projectCommandId(action: ProjectActionName): string {
  return `${PROJECT_COMMAND_PREFIX}${action}`;
}

const MAX_PROJECT_ID = 500;

/** The rows offering actions for each project, per mount, read at run time. */
const surfaces = new MountedSurfaces<ProjectActions>();

/** Offers the actions `current` returns for `projectId` while the row drawn in `mount` is mounted. */
export function setProjectActions(
  projectId: string,
  mount: object,
  current: () => ProjectActions,
): () => void {
  return surfaces.register(projectId, mount, current);
}

/** The run for `action` from the newest row of `mount` that offers it, read now (see sessions). */
export function offeredProjectAction(
  projectId: string,
  action: ProjectActionName,
  mount: object = activeWorkbenchScope(),
): (() => void | Promise<void>) | undefined {
  for (const current of surfaces.offering(projectId, mount)) {
    const run = current()[action];
    if (run) return run;
  }
  return undefined;
}

/** The host's runner for an action no row is mounted for; it refuses what it can't run. */
export type ProjectCommandHost = (projectId: string, action: ProjectActionName) => Promise<void>;

/** Each mount's host (keyed by its scope, as its rows are): a run reaches its own mount's only. */
const hosts = new WeakMap<object, ProjectCommandHost>();

/** Installs `mount`'s host (its app shell); returns its removal. */
export function setProjectCommandHost(mount: object, next: ProjectCommandHost): () => void {
  hosts.set(mount, next);
  return () => {
    if (hosts.get(mount) === next) hosts.delete(mount);
  };
}

/** The `{ projectId }` a project command gets: a frozen copy's id, or a refusal. */
export function projectIdArg(command: string, args: unknown): string {
  const record =
    typeof args === "object" && args !== null && !Array.isArray(args)
      ? (args as Record<string, unknown>)
      : undefined;
  const projectId = record?.projectId;
  if (typeof projectId !== "string" || projectId === "" || projectId.length > MAX_PROJECT_ID) {
    throw new TypeError(`${command} needs { projectId }`);
  }
  return projectId;
}

/**
 * Runs `action` for the project in `args` in `mount`: the newest mounted row of that mount that
 * offers it, else the mount's host; with neither, the command refuses.
 */
export async function runProjectAction(
  command: string,
  action: ProjectActionName,
  args: unknown,
  mount: object = activeWorkbenchScope(),
): Promise<void> {
  const projectId = projectIdArg(command, args);
  const run = offeredProjectAction(projectId, action, mount);
  if (run) {
    await run();
    return;
  }
  const host = hosts.get(mount);
  if (!host) throw new Error(`${command}: the project is not open here`);
  await host(projectId, action);
}

/** Registers `omnigent.project.<action>` as built-in commands; returns their removal. */
export function registerProjectCommands(commands: CommandRegistry): Disposable {
  return Disposable.from(
    ...PROJECT_ACTION_NAMES.map((action) => {
      const id = projectCommandId(action);
      return commands.register(
        BUILT_IN_COMMAND_OWNER,
        id,
        (args: unknown) => runProjectAction(id, action, args),
        { builtIn: true },
      );
    }),
  );
}
