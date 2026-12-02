import { useEffect } from "react";

import { isMacPlatform } from "@/lib/hotkeys";
import { supportsDesktopCommands } from "@/lib/nativeBridge";
import { useNavigate } from "@/lib/routing";
import { matchesShortcut } from "@/lib/shortcuts/registry";
import { builtInRouteIn, runReplacementCommand, SETTINGS_COMMAND } from "@/menus/builtInRows";
import { isActiveWorkbenchScopeForEvent, useWorkbenchScope } from "@/workbench/workbenchScope";

/**
 * True for Cmd+Alt+, on Apple platforms or Ctrl+Alt+, elsewhere. Never in the
 * desktop app, whose Settings menu item owns Cmd/Ctrl+, instead.
 */
export function isSettingsHotkey(
  event: globalThis.KeyboardEvent,
  isMac = isMacPlatform(),
  desktopMenu = supportsDesktopCommands(),
): boolean {
  return matchesShortcut(event, "settings.open", { mac: isMac, desktopMenu });
}

/** Navigate to Settings from anywhere in the app. */
export function useSettingsHotkey(enabled = true, isMac = isMacPlatform()): void {
  const navigate = useNavigate();

  const scope = useWorkbenchScope();
  useEffect(() => {
    if (!enabled) return;
    const handler = (event: globalThis.KeyboardEvent): void => {
      if (!isActiveWorkbenchScopeForEvent(scope, event)) return;
      if (event.repeat || !isSettingsHotkey(event, isMac)) return;
      // The product may hide the built-in command (the key passes on) or replace it.
      const route = builtInRouteIn(SETTINGS_COMMAND, scope);
      if ("passOn" in route) return;
      event.preventDefault();
      event.stopPropagation();
      if (route.command !== SETTINGS_COMMAND) runReplacementCommand(route.command, scope);
      else navigate("/settings");
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [enabled, isMac, navigate, scope]);
}
