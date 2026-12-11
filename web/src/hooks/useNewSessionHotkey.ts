import { useEffect } from "react";

import { useIsEmbedded } from "@/lib/embedded";
import { isMacPlatform } from "@/lib/hotkeys";
import { pickListOwnsKey } from "@/lib/listNavigationKeys";
import { isNativeShell } from "@/lib/nativeBridge";
import { useNavigate } from "@/lib/routing";
import { matchesShortcut } from "@/lib/shortcuts/registry";
import { builtInRouteIn, NEW_SESSION_COMMAND, runReplacementCommand } from "@/menus/builtInRows";
import { isActiveWorkbenchScopeForEvent, useWorkbenchScope } from "@/workbench/workbenchScope";

/** Browser Cmd/Ctrl+Shift+O; native shells Cmd/Ctrl+N. */
export function isNewSessionHotkey(
  e: globalThis.KeyboardEvent,
  isMac = isMacPlatform(),
  native = isNativeShell(),
): boolean {
  return matchesShortcut(e, "session.new", { mac: isMac, native });
}

/** Navigate to the same new-session route used by the command palette. */
export function useNewSessionHotkey(enabled = true, isMac = isMacPlatform()): void {
  const navigate = useNavigate();
  const isEmbedded = useIsEmbedded();

  const scope = useWorkbenchScope();
  useEffect(() => {
    if (!enabled) return;
    const handler = (e: globalThis.KeyboardEvent): void => {
      if (!isActiveWorkbenchScopeForEvent(scope, e)) return;
      // A list that already stepped on Ctrl-N (it listens first) keeps it.
      if (e.repeat || e.defaultPrevented || !isNewSessionHotkey(e, isMac)) return;
      // Ctrl-N steps an open pick list; off macOS it's also this chord.
      if (pickListOwnsKey(e)) return;
      const embedRoot = scope.layout.getRoot();
      if (isEmbedded && (!embedRoot || !e.composedPath().includes(embedRoot))) return;
      // The product may hide the built-in command (the key passes on) or replace it.
      const route = builtInRouteIn(NEW_SESSION_COMMAND, scope);
      if ("passOn" in route) return;
      e.preventDefault();
      e.stopPropagation();
      if (route.command !== NEW_SESSION_COMMAND) runReplacementCommand(route.command, scope);
      else navigate("/");
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [enabled, isMac, isEmbedded, navigate, scope]);
}
