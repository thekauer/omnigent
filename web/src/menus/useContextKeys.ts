// The window's context keys for React: a `when` lookup that re-renders the caller when a key
// changes, with the caller's own keys (a mount's flags) on top.
import { useSyncExternalStore } from "react";
import { currentExtensionHost } from "@/vscodeExtensions/extensionHost";

const NO_VERSION = () => -1;

function subscribe(listener: () => void): () => void {
  const contextKeys = currentExtensionHost()?.contextKeys;
  if (!contextKeys) return () => {};
  const subscription = contextKeys.onDidChange(listener);
  return () => subscription.dispose();
}

function version(): number {
  return currentExtensionHost()?.contextKeys.getVersion() ?? NO_VERSION();
}

/** A lookup of `overrides` over the window's context keys; the caller re-renders as keys change. */
export function useContextKeyLookup(
  overrides: Readonly<Record<string, unknown>>,
): (key: string) => unknown {
  useSyncExternalStore(subscribe, version, NO_VERSION);
  const contextKeys = currentExtensionHost()?.contextKeys;
  return (name: string) =>
    Object.hasOwn(overrides, name) ? overrides[name] : contextKeys?.get(name);
}
