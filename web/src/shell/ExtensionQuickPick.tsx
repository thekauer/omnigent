// The picker an extension opens with `window.showQuickPick`, drawn by the quick pick dialog with
// the extension's name as its heading. It opens in the mount the call came from, closes on
// Escape, a click outside or a route change (resolving `undefined`), and stays mounted through
// its close so focus returns where it was. Mounted (lazily) only once an extension has asked.

import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { QuickPickDialog, type QuickPickItem } from "@/components/ui/quick-pick";
import { useHasRouting, useLocation } from "@/lib/routing";
import { useWorkbenchScope } from "@/workbench/workbenchScope";
import {
  extensionQuickPicks,
  type QuickPickEntry,
  type QuickPickRequest,
} from "@/vscodeExtensions/quickPick";
import { railViewIcon } from "./railViewIcons";

function rowOf(
  entry: QuickPickEntry,
  index: number,
  request: QuickPickRequest,
): QuickPickItem<QuickPickEntry> {
  const Icon = railViewIcon(entry.icon);
  const icon: ReactNode = Icon ? (
    <Icon aria-hidden className="size-4 text-muted-foreground" />
  ) : undefined;
  return {
    id: String(index),
    label: entry.label,
    description: entry.description,
    detail: entry.detail,
    group: entry.group,
    icon,
    // VS Code's defaults: the description and detail are matched only when the pick asks.
    matchDescription: request.matchOnDescription,
    keywords: request.matchOnDetail && entry.detail ? [entry.detail] : undefined,
    value: entry,
  };
}

export function ExtensionQuickPick() {
  const request = useSyncExternalStore(
    extensionQuickPicks.subscribe,
    extensionQuickPicks.getSnapshot,
    extensionQuickPicks.getSnapshot,
  );
  const scopeId = useWorkbenchScope().id;
  const inRouter = useHasRouting();
  // The last pick this mount drew, kept while it closes so its focus can return.
  const lastShown = useRef<QuickPickRequest | null>(null);
  if (request && request.scopeId === scopeId) lastShown.current = request;
  const drawnId = request && request.scopeId === scopeId ? request.id : undefined;
  useEffect(() => {
    if (drawnId !== undefined) extensionQuickPicks.drawn(drawnId);
  }, [drawnId]);
  // An unmounted picker closes its open pick, so the next call is not refused forever. The
  // close waits a tick: React's development double effect (mount, cleanup, mount) must not
  // close the pick that made this picker mount.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const drew = lastShown.current?.id;
      setTimeout(() => {
        if (!mounted.current && drew !== undefined) extensionQuickPicks.closeScope(scopeId, drew);
      }, 0);
    };
  }, [scopeId]);
  const shown = lastShown.current;
  if (!shown || shown.scopeId !== scopeId) return null;
  const open = request !== null && request.scopeId === scopeId && request.id === shown.id;
  return (
    <>
      {open && inRouter && <CloseOnNavigation />}
      <ExtensionQuickPickDialog key={shown.id} request={shown} open={open} />
    </>
  );
}

function ExtensionQuickPickDialog({ request, open }: { request: QuickPickRequest; open: boolean }) {
  // The query starts empty for each pick (the key above).
  const [query, setQuery] = useState("");
  const title = request.title ?? request.extensionName;
  return (
    <QuickPickDialog<QuickPickEntry>
      open={open}
      onOpenChange={(next) => {
        if (!next) extensionQuickPicks.close(undefined);
      }}
      label={title}
      title={title}
      description="Type to filter, use the arrow keys to choose, and press Enter."
      heading={{ label: request.extensionName }}
      placeholder={request.placeHolder ?? "Select an item…"}
      emptyMessage="No matching items"
      acceptLabel="Select"
      query={query}
      onQueryChange={setQuery}
      sources={[
        {
          id: String(request.id),
          ranking: "client",
          load: async () =>
            (await request.entries).map((entry, index) => rowOf(entry, index, request)),
        },
      ]}
      onAccept={(item) => {
        extensionQuickPicks.close(item.value.value);
      }}
    />
  );
}

/** Closes the open pick when the route changes; a route still catching up is not a change. */
function CloseOnNavigation() {
  const path = useLocation().pathname;
  const opened = useRef<readonly string[]>([path, window.location.pathname]);
  useEffect(() => {
    if (!opened.current.includes(path)) extensionQuickPicks.close(undefined);
  }, [path]);
  return null;
}
