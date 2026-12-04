// The Command Palette's rows of extensions' commands (menus plan MN4) for either palette, kept
// current with the registry, the settings' hiding and the context keys while the palette is open.
import { useMemo, useRef, useSyncExternalStore } from "react";
import { DEFAULT_RAIL_VIEW_ICON, railViewIcon } from "@/shell/railViewIcons";
import {
  activateWorkbenchScope,
  activeWorkbenchScope,
  useWorkbenchScope,
  type WorkbenchScope,
} from "@/workbench/workbenchScope";
import {
  AVAILABLE,
  type PaletteCommand,
  unavailableBecause,
  usePaletteCommandsStore,
} from "@/store/paletteCommands";
import { currentExtensionHost, type ExtensionRuntime } from "@/vscodeExtensions/extensionHost";
import { toastNotifications } from "@/vscodeExtensions/progress";
import { titleSkeleton } from "./plainText";
import {
  builtInPaletteLabels,
  type ContributedPaletteOptions,
  contributedPaletteCommands,
  runnablePaletteCommand,
} from "./paletteContributions";
import { type ProductMenusConfig, useProductMenus } from "./productMenus";

/** The palette group's heading and its rows' id prefix. */
export const EXTENSION_COMMANDS_HEADING = "Extensions";
export const EXTENSION_COMMANDS_SOURCE = "omnigent.extensionCommands";

const NOT_ENABLED = unavailableBecause("Not available now");
const NO_COMMANDS: PaletteCommand[] = [];
const noSubscription = () => () => {};

function subscribeTo(runtime: ExtensionRuntime | undefined) {
  if (!runtime) return noSubscription;
  return (listener: () => void) => {
    const menus = runtime.menus.onDidChange(listener);
    const customizations = runtime.menus.onDidChangeCustomizations(listener);
    const keys = runtime.contextKeys.onDidChange(listener);
    return () => {
      menus();
      customizations();
      keys.dispose();
    };
  };
}

/**
 * The skeletons of the labels of the palette's built-in rows: the host's commands and the rows
 * the features offer now. A third party's label reading like one of them is refused.
 */
function paletteOptionsOf(runtime: ExtensionRuntime): ContributedPaletteOptions {
  const builtInLabels = builtInPaletteLabels(
    runtime.menus,
    runtime.contextKeys.lookup(),
    (command) => runtime.commands.has(command),
  );
  for (const group of Object.values(usePaletteCommandsStore.getState().groups)) {
    for (const command of group.commands) builtInLabels.add(titleSkeleton(command.label));
  }
  builtInLabels.delete("");
  return { displayName: (extensionId) => runtime.displayNameOf(extensionId), builtInLabels };
}

/**
 * Runs a row's command if the palette still lists it and it is enabled, for its owner, in the mount
 * that drew the row (`scope`, which activates first): its product policy decides the row. Settles
 * once it ran; a failure shows as a toast.
 */
export function runContributedPaletteCommand(
  command: string,
  scope: WorkbenchScope = activeWorkbenchScope(),
): Promise<void> {
  const runtime = currentExtensionHost();
  if (!runtime) return Promise.resolve();
  activateWorkbenchScope(scope);
  const row = runnablePaletteCommand(
    runtime.menus,
    runtime.contextKeys.lookup(),
    command,
    (id) => runtime.commands.has(id),
    { ...paletteOptionsOf(runtime), product: scope.productMenus.get() },
  );
  if (!row) return Promise.resolve();
  return runtime.commands
    .execute(command, [], () => {}, { extensionId: row.extensionId })
    .then(
      () => {},
      (error: unknown) => {
        toastNotifications.error(
          `${row.label}: ${error instanceof Error ? error.message : String(error)}`,
        );
      },
    );
}

/** The palette rows of the window's extensions' commands now (also after the palette closed). */
export function currentContributedPaletteCommands(
  scope: WorkbenchScope = activeWorkbenchScope(),
): PaletteCommand[] {
  const runtime = currentExtensionHost();
  return runtime ? paletteCommandsOf(runtime, scope.productMenus.get(), scope) : NO_COMMANDS;
}

function paletteCommandsOf(
  runtime: ExtensionRuntime,
  product: ProductMenusConfig,
  scope: WorkbenchScope,
): PaletteCommand[] {
  const rows = contributedPaletteCommands(
    runtime.menus,
    runtime.contextKeys.lookup(),
    runtime.keybindings,
    (command) => runtime.commands.has(command),
    { ...paletteOptionsOf(runtime), product },
  );
  if (rows.length === 0) return NO_COMMANDS;
  return rows.map((row): PaletteCommand => ({
    id: `${EXTENSION_COMMANDS_SOURCE}:${row.command}`,
    label: row.label,
    icon: railViewIcon(row.icon) ?? DEFAULT_RAIL_VIEW_ICON,
    keywords: [row.command, row.extensionId],
    ...(row.description === undefined ? {} : { description: row.description }),
    ...(row.keys.length > 0 ? { shortcutKeys: row.keys } : {}),
    availability: row.enabled ? AVAILABLE : NOT_ENABLED,
    // Run once the palette closed and gave focus back, so the command may move it; one that
    // continues in the palette runs with it open, so a page it opens shows in its place.
    movesFocus: true,
    run: () => void runContributedPaletteCommand(row.command, scope),
    ...(row.continuesInPalette === true
      ? { continuesInPalette: () => runContributedPaletteCommand(row.command, scope) }
      : {}),
  }));
}

/** The rows of the extensions' commands while `open`; none while closed. */
export function useContributedPaletteCommands(open: boolean): PaletteCommand[] {
  // The rows of the mount that draws the palette, under its own product policy.
  const scope = useWorkbenchScope();
  const product = useProductMenus(scope.productMenus);
  const runtime = open ? currentExtensionHost() : undefined;
  const lastRows = useRef<{ digest: string; commands: PaletteCommand[] }>({
    digest: "",
    commands: NO_COMMANDS,
  });
  const subscribe = useMemo(() => subscribeTo(runtime), [runtime]);
  const version = useSyncExternalStore(subscribe, () =>
    runtime ? `${runtime.menus.getVersion()}:${runtime.contextKeys.getVersion()}` : "",
  );
  return useMemo(() => {
    if (!runtime || version === "") return NO_COMMANDS;
    const commands = paletteCommandsOf(runtime, product, scope);
    // The same array while the rows read the same: a context key write elsewhere re-renders nothing.
    const digest = JSON.stringify(commands.map(({ run: _run, icon: _icon, ...row }) => row));
    if (digest === lastRows.current.digest) return lastRows.current.commands;
    lastRows.current = { digest, commands };
    return commands;
  }, [runtime, version, product, scope]);
}
