// The built-in palette rows and app shortcuts under the product's `hiddenCommands` and `replace`
// (menus plan, "Product control"). A row or a shortcut stands for a built-in command (its `builtIn`
// id, set where the row is registered). The mount's policy either removes it (`hiddenCommands`: the
// row goes and its key passes on), or replaces it in place (`replace`: the row keeps its place and
// takes the replacement's title and icon, and its key runs the replacement). Stock: no change.
import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { LucideIcon } from "lucide-react";

import { DEFAULT_RAIL_VIEW_ICON, railViewIcon } from "@/shell/railViewIcons";
import { currentExtensionHost, onExtensionHostChange } from "@/vscodeExtensions/extensionHost";
import { toastNotifications } from "@/vscodeExtensions/progress";
import {
  activateWorkbenchScope,
  type WorkbenchScope,
  useWorkbenchScope,
} from "@/workbench/workbenchScope";

import { paletteLabelOf } from "./paletteContributions";
import { routeProductCommand } from "./productMenuRules";
import { type ProductMenusConfig, useProductMenus } from "./productMenus";

/** The built-in commands the app's shortcuts run (`BUILT_IN_COMMAND_SHORTCUTS` maps them back). */
export const NEW_SESSION_COMMAND = "omnigent.newSession";
export const SETTINGS_COMMAND = "omnigent.openSettings";
export const SHOW_COMMANDS_COMMAND = "workbench.action.showCommands";
export const TOGGLE_LEFT_SIDEBAR_COMMAND = "workbench.action.toggleSidebarVisibility";
export const TOGGLE_RIGHT_SIDEBAR_COMMAND = "workbench.action.toggleAuxiliaryBar";

/** What a built-in command runs in a mount: itself or a replacement, or nothing (its key passes on). */
export type BuiltInRoute = { readonly command: string } | { readonly passOn: true };

/** Whether a handler is registered for `command` in the window now. */
function isRegisteredNow(command: string): boolean {
  return currentExtensionHost()?.commands.has(command) ?? false;
}

/**
 * Where `builtIn` runs under `product`: refused by `hiddenCommands` (or a replacement that is
 * hidden, or isn't registered) passes on, the replacement otherwise, itself when none applies.
 */
export function builtInRoute(
  builtIn: string,
  product: ProductMenusConfig | undefined,
  isRegistered: (command: string) => boolean = isRegisteredNow,
): BuiltInRoute {
  const route = routeProductCommand(product, builtIn);
  if ("refused" in route) return { passOn: true };
  if (route.command === builtIn) return { command: builtIn };
  return isRegistered(route.command) ? { command: route.command } : { passOn: true };
}

/** A mount's route for a built-in command its shortcut or row runs. */
export function builtInRouteIn(builtIn: string, scope: WorkbenchScope): BuiltInRoute {
  return builtInRoute(builtIn, scope.productMenus.get());
}

/**
 * Runs a product replacement in `scope`'s mount (the mount activates first, so the window's
 * product policy and its keys are that mount's) with the built-in's `args`, reporting a failure
 * as a toast.
 */
export function runReplacementCommand(
  command: string,
  scope: WorkbenchScope,
  args: readonly unknown[] = [],
): void {
  const runtime = currentExtensionHost();
  if (!runtime) return;
  activateWorkbenchScope(scope);
  runtime.commands
    .execute(command, [...args], () => {})
    .catch((error: unknown) => {
      toastNotifications.error(
        `${command}: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
}

/** A palette row as the built-in rows and the policy read it. */
export interface BuiltInPaletteRow {
  readonly id: string;
  readonly label: string;
  readonly icon: LucideIcon;
  /** Set on a replaced row: runs the replacement (a row without it runs its own command). */
  readonly run?: () => void;
  readonly builtIn?: string;
  /** The built-in's arguments: a replacement of the row runs with them. */
  readonly args?: readonly unknown[];
}

/**
 * Where a shortcut for `builtIn` goes in `policy`'s mount: `local` when the built-in itself runs
 * (the mount's own handler), the replacement with `args` when one replaces it, and null (no
 * handler, so the key passes on) when `hiddenCommands` removes it.
 */
export function builtInShortcut(
  builtIn: string,
  policy: Pick<BuiltInRowPolicy, "scope" | "product">,
  local: () => void,
  args: readonly unknown[] = [],
): (() => void) | null {
  const route = builtInRoute(builtIn, policy.product);
  if ("passOn" in route) return null;
  if (route.command === builtIn) return local;
  const replacement = route.command;
  return () => runReplacementCommand(replacement, policy.scope, args);
}

/** The mount's policy for its palette rows: its product menus, and the replacements it can show. */
export interface BuiltInRowPolicy {
  readonly scope: WorkbenchScope;
  readonly product: ProductMenusConfig;
  /** A replacement's title and icon, as its owner declares them (none when not declared). */
  readonly presentationOf: (command: string) => { label: string; icon: LucideIcon } | undefined;
}

function registryVersion(): number {
  return currentExtensionHost()?.menus.getVersion() ?? 0;
}

/** The registry's changes, followed across the runtime's start and disposal. */
function subscribeRegistry(listener: () => void): () => void {
  let stopRegistry = () => {};
  const follow = () => {
    stopRegistry();
    const runtime = currentExtensionHost();
    stopRegistry = runtime ? runtime.menus.onDidChange(listener) : () => {};
    listener();
  };
  follow();
  const stopHost = onExtensionHostChange(follow);
  return () => {
    stopRegistry();
    stopHost();
  };
}

/** The mount's built-in row policy, kept current with the product and the registry. */
export function useBuiltInRowPolicy(): BuiltInRowPolicy {
  const scope = useWorkbenchScope();
  const product = useProductMenus(scope.productMenus);
  // A replacement's title follows the registry, which loads after the window draws.
  const version = useSyncExternalStore(subscribeRegistry, registryVersion, registryVersion);
  const presentationOf = useCallback(
    (command: string) => {
      const info = currentExtensionHost()
        ?.menus.declaredCommands()
        .find((declared) => declared.command === command);
      if (info === undefined) return undefined;
      return {
        label: paletteLabelOf(info),
        icon: railViewIcon(info.icon) ?? DEFAULT_RAIL_VIEW_ICON,
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the version marks registry changes.
    [version],
  );
  return useMemo(
    () => ({ scope, product: product ?? {}, presentationOf }),
    [scope, product, presentationOf],
  );
}

/**
 * The rows the mount lists under `policy`: a row whose built-in command `hiddenCommands` removes
 * goes; a replaced one keeps its place with the replacement's title and icon and runs the
 * replacement, and goes when the replacement has no declared title (not registered). Rows without
 * a `builtIn` command, and every row under no policy, are unchanged.
 */
export function applyBuiltInRows<Row extends BuiltInPaletteRow>(
  rows: readonly Row[],
  policy: BuiltInRowPolicy,
): Row[] {
  const out: Row[] = [];
  for (const row of rows) {
    if (row.builtIn === undefined) {
      out.push(row);
      continue;
    }
    const route = builtInRoute(
      row.builtIn,
      policy.product,
      (command) => policy.presentationOf(command) !== undefined,
    );
    if ("passOn" in route) continue;
    if (route.command === row.builtIn) {
      out.push(row);
      continue;
    }
    const presentation = policy.presentationOf(route.command);
    if (presentation === undefined) continue;
    const replacement = route.command;
    out.push({
      ...row,
      label: presentation.label,
      icon: presentation.icon,
      run: () => runReplacementCommand(replacement, policy.scope, row.args),
    });
  }
  return out;
}
