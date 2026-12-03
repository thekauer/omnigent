// The built-in extensions, bundled with the app and activated at startup in every
// build. Each lives in its own folder with a package.json manifest, shaped like a
// dev extension's, and an entry module that only uses the extension API.
import type { ExtensionDescription, ExtensionFile } from "@/vscodeExtensions/host";
import { validateManifest } from "@/vscodeExtensions/manifest";
import * as agents from "./omnigent.agents/extension";
import agentsManifest from "./omnigent.agents/package.json";
import * as chat from "./omnigent.chat/extension";
import chatManifest from "./omnigent.chat/package.json";
import * as changes from "./omnigent.changes/extension";
import changesManifest from "./omnigent.changes/package.json";
import * as contentSearch from "./omnigent.content-search/extension";
import * as conversations from "./omnigent.conversations/extension";
import conversationsManifest from "./omnigent.conversations/package.json";
import contentSearchManifest from "./omnigent.content-search/package.json";
import * as files from "./omnigent.files/extension";
import filesManifest from "./omnigent.files/package.json";
import * as pullRequests from "./omnigent.pull-requests/extension";
import pullRequestsManifest from "./omnigent.pull-requests/package.json";
import * as automations from "./omnigent.automations/extension";
import automationsManifest from "./omnigent.automations/package.json";
import * as canvas from "./omnigent.canvas/extension";
import canvasManifest from "./omnigent.canvas/package.json";
import * as inbox from "./omnigent.inbox/extension";
import inboxManifest from "./omnigent.inbox/package.json";
import * as accounts from "./omnigent.accounts/extension";
import accountsManifest from "./omnigent.accounts/package.json";
import * as grid from "./omnigent.grid/extension";
import gridManifest from "./omnigent.grid/package.json";
import * as workflows from "./omnigent.workflows/extension";
import workflowsManifest from "./omnigent.workflows/package.json";
import * as workspace from "./omnigent.workspace/extension";
import workspaceManifest from "./omnigent.workspace/package.json";
import * as workbench from "./omnigent.workbench/extension";
import workbenchManifest from "./omnigent.workbench/package.json";
import * as projects from "./omnigent.projects/extension";
import projectsManifest from "./omnigent.projects/package.json";
import * as sessions from "./omnigent.sessions/extension";
import sessionsManifest from "./omnigent.sessions/package.json";
import * as tasks from "./omnigent.tasks/extension";
import tasksManifest from "./omnigent.tasks/package.json";
import * as themes from "./omnigent.themes/extension";
import themesManifest from "./omnigent.themes/package.json";
import {
  builtInThemeConfiguration,
  builtInThemeContributions,
  builtInThemeFiles,
} from "./builtInThemes";

export interface BuiltInExtension {
  readonly manifest: unknown;
  readonly module: { activate: (context: never) => unknown; deactivate?: () => unknown };
  /** The files its contributions name (theme files), imported with the bundle. */
  readonly files?: Readonly<Record<string, ExtensionFile>>;
}

export const BUILT_IN_EXTENSIONS: readonly BuiltInExtension[] = Object.freeze([
  // The primary side bar's containers, in the activity bar's default order.
  { manifest: conversationsManifest, module: conversations },
  { manifest: inboxManifest, module: inbox },
  { manifest: automationsManifest, module: automations },
  { manifest: canvasManifest, module: canvas },
  { manifest: agentsManifest, module: agents },
  { manifest: changesManifest, module: changes },
  { manifest: contentSearchManifest, module: contentSearch },
  { manifest: filesManifest, module: files },
  { manifest: pullRequestsManifest, module: pullRequests },
  { manifest: tasksManifest, module: tasks },
  { manifest: workbenchManifest, module: workbench },
  // The session menus' built-in items (session/context) and their commands.
  { manifest: sessionsManifest, module: sessions },
  // The message toolbars' built-in items (chat/message/title) and their commands.
  { manifest: chatManifest, module: chat },
  // The project row's built-in items (project/context) and their commands.
  { manifest: projectsManifest, module: projects },
  // The workspace tab menus' built-in items (editor/title/context) and their commands.
  { manifest: workspaceManifest, module: workspace },
  // The account menu's built-in items (accounts/context) and their commands.
  { manifest: accountsManifest, module: accounts },
  // The saved workflow and grid row menus (workflow/context, grid/context).
  { manifest: workflowsManifest, module: workflows },
  { manifest: gridManifest, module: grid },
  // The built-in colour themes: generated from the palettes (lib/themePalette.ts).
  {
    manifest: {
      ...themesManifest,
      contributes: {
        themes: builtInThemeContributions(),
        configuration: builtInThemeConfiguration(),
      },
    },
    module: themes,
    files: builtInThemeFiles(),
  },
]);

/** The built-ins as the host loads them; a manifest that fails its checks is logged and left out. */
export function builtInExtensions(
  extensions: readonly BuiltInExtension[] = BUILT_IN_EXTENSIONS,
): ExtensionDescription[] {
  const descriptions: ExtensionDescription[] = [];
  for (const { manifest: raw, module, files: contributedFiles } of extensions) {
    const { manifest, problems, warnings } = validateManifest(raw, "built-in extension");
    for (const warning of warnings) console.warn(`[omnigent-extensions] ${warning}`);
    if (!manifest) {
      console.error(`[omnigent-extensions] invalid built-in extension: ${problems.join("; ")}`);
      continue;
    }
    descriptions.push({
      id: manifest.id,
      version: manifest.version,
      ...(manifest.displayName === undefined ? {} : { displayName: manifest.displayName }),
      activationEvents: manifest.activationEvents,
      entryUrl: `builtin:${manifest.id}`,
      load: () => Promise.resolve(module),
      builtIn: true,
      ...(manifest.contributes === undefined ? {} : { contributes: manifest.contributes }),
      ...(contributedFiles === undefined ? {} : { files: contributedFiles }),
    });
  }
  return descriptions;
}
