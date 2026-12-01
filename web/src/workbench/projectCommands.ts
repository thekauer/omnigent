// Built-in project commands (menus plan MN5): `omnigent.project.<action>` takes `{ projectId }`
// from every caller (the project row's menu, the palette, an extension's `executeCommand`). A
// mounted project row runs its own action and is authoritative: an action it doesn't offer is
// refused. Without one, the host's project command host (`shell/ProjectCommandHost`) runs the
// action for a cached project. Destructive actions open the host's confirmation, so it holds
// whoever calls.
import { Disposable } from "@/vscodeExtensions/base";
import { BUILT_IN_COMMAND_OWNER } from "@/vscodeExtensions/builtinCommands";
import type { CommandRegistry } from "@/vscodeExtensions/commands";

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

/** The rows offering actions for each project, read at run time; the newest mounted wins. */
const surfaces = new Map<string, (() => ProjectActions)[]>();

/** Offers the actions `current` returns for `projectId` while the row is mounted. */
export function setProjectActions(projectId: string, current: () => ProjectActions): () => void {
  const stack = surfaces.get(projectId) ?? [];
  stack.push(current);
  surfaces.set(projectId, stack);
  return () => {
    const list = surfaces.get(projectId);
    if (!list) return;
    const index = list.indexOf(current);
    if (index >= 0) list.splice(index, 1);
    if (list.length === 0) surfaces.delete(projectId);
  };
}

/** The run for `action` from the newest mounted row that offers it, read now (see sessions). */
export function offeredProjectAction(
  projectId: string,
  action: ProjectActionName,
): (() => void | Promise<void>) | undefined {
  const stack = surfaces.get(projectId);
  for (let index = (stack?.length ?? 0) - 1; index >= 0; index -= 1) {
    const run = stack?.[index]?.()[action];
    if (run) return run;
  }
  return undefined;
}

/** The host's runner for an action no row is mounted for; it refuses what it can't run. */
export type ProjectCommandHost = (projectId: string, action: ProjectActionName) => Promise<void>;

let host: ProjectCommandHost | undefined;

/** Installs the host (the app shell); returns its removal. */
export function setProjectCommandHost(next: ProjectCommandHost): () => void {
  host = next;
  return () => {
    if (host === next) host = undefined;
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
 * Runs `action` for the project in `args`: the newest mounted row that offers it, else the host;
 * with neither, the command refuses.
 */
export async function runProjectAction(
  command: string,
  action: ProjectActionName,
  args: unknown,
): Promise<void> {
  const projectId = projectIdArg(command, args);
  const run = offeredProjectAction(projectId, action);
  if (run) {
    await run();
    return;
  }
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
