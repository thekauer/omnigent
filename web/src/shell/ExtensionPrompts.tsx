// The drawers of `window.showOpenDialog` (a file in a session's workspace) and `window.showInputBox`
// (a line of text). Both open in the mount the call came from, close on Escape, a click outside or
// a route change (resolving `undefined`), and are mounted only once an extension has asked.

import { FileTextIcon, FolderIcon, ArrowUpIcon } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { MatchHighlight } from "@/components/FileMentionMenu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useMentionListings } from "@/hooks/useMentionListings";
import {
  useWorkspaceEnvironment,
  useWorkspaceServeable,
  type WorkspaceFile,
} from "@/hooks/useWorkspaceChangedFiles";
import { parseMentionToken, type MentionState } from "@/lib/composerMentions";
import { useHasRouting, useLocation } from "@/lib/routing";
import { cn } from "@/lib/utils";
import { useWorkbenchScope } from "@/workbench/workbenchScope";
import {
  extensionFileDialogs,
  matchesExtensions,
  type OpenDialogRequest,
} from "@/vscodeExtensions/fileDialog";
import {
  extensionInputBoxes,
  MAX_INPUT_BOX_LENGTH,
  type InputBoxRequest,
} from "@/vscodeExtensions/inputBox";
import type { ExtensionPromptRegistry, PromptRequest } from "@/vscodeExtensions/extensionPrompts";

const NO_SUBAGENTS: never[] = [];

/** The drawer's open prompt of one registry, and whether it is open now. */
function usePromptDrawer<Request extends PromptRequest, Result>(
  registry: ExtensionPromptRegistry<Request, Result>,
) {
  const request = useSyncExternalStore(
    registry.subscribe,
    registry.getSnapshot,
    registry.getSnapshot,
  );
  const scopeId = useWorkbenchScope().id;
  const inRouter = useHasRouting();
  // The last prompt this mount drew, kept while it closes so its focus can return.
  const lastShown = useRef<Request | null>(null);
  if (request && request.scopeId === scopeId) lastShown.current = request;
  const drawnId = request && request.scopeId === scopeId ? request.id : undefined;
  useEffect(() => {
    if (drawnId !== undefined) registry.drawn(drawnId);
  }, [drawnId, registry]);
  // An unmounted drawer closes its open prompt. The close waits a tick, as the quick pick's does.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const drew = lastShown.current?.id;
      setTimeout(() => {
        if (!mounted.current && drew !== undefined) registry.closeScope(scopeId, drew);
      }, 0);
    };
  }, [registry, scopeId]);
  const shown = lastShown.current;
  const open =
    request !== null && request.scopeId === scopeId && shown !== null && request.id === shown.id;
  return { shown: shown && shown.scopeId === scopeId ? shown : null, open, inRouter };
}

/** Closes the open prompt when the route changes; a route still catching up is not a change. */
function CloseOnNavigation({ onClose }: { onClose: () => void }) {
  const path = useLocation().pathname;
  const opened = useRef<readonly string[]>([path, window.location.pathname]);
  useEffect(() => {
    if (!opened.current.includes(path)) onClose();
  }, [path, onClose]);
  return null;
}

/** The absolute path of a workspace-relative one, under the workspace root. */
export function absolutePathIn(root: string, relativePath: string): string {
  // A typed absolute folder lists absolute paths already.
  if (relativePath.startsWith("/")) return relativePath;
  return `${root.replace(/\/+$/, "")}/${relativePath}`;
}

function rowClass(active: boolean) {
  return cn(
    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-ui text-foreground",
    active && "bg-muted dark:bg-muted/50",
  );
}

/** The file browser: the `@` menu's listing (the workspace sidebar's data) with an extension filter. */
function WorkspaceFileBrowser({ request }: { request: OpenDialogRequest }) {
  const sessionId = request.sessionId;
  const [typed, setTyped] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const serveable = useWorkspaceServeable(sessionId);
  const environment = useWorkspaceEnvironment(sessionId, { enabled: serveable !== false });
  const { dir, filter } = parseMentionToken(typed);
  // The `@` token's text, so the listing browses and filters as the composer's does.
  const mention: MentionState = { query: typed, start: 0, end: typed.length };
  const listing = useMentionListings({
    conversationId: sessionId,
    enabled: serveable !== false,
    mention,
    subagents: NO_SUBAGENTS,
    environmentLoading: environment.isLoading,
    // Before the cap, so a matching file past the first rows is still listed.
    entryFilter: (entry) =>
      entry.type === "directory" || matchesExtensions(entry.name, request.extensions),
  });
  const entries = listing.mentionEntries;
  const index = Math.min(activeIndex, Math.max(entries.length - 1, 0));
  const root = environment.data?.root ?? null;

  const browse = (path: string) => {
    setTyped(`${path}/`);
    setActiveIndex(0);
  };
  const up = () => {
    const slash = dir.lastIndexOf("/");
    setTyped(slash >= 0 ? `${dir.slice(0, slash)}/` : "");
    setActiveIndex(0);
  };
  const choose = (entry: WorkspaceFile) => {
    if (entry.type === "directory") return browse(entry.path);
    if (root) extensionFileDialogs.close(absolutePathIn(root, entry.path));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((index + step + Math.max(entries.length, 1)) % Math.max(entries.length, 1));
    } else if (event.key === "Enter" && entries[index]) {
      event.preventDefault();
      choose(entries[index]);
    }
  };

  let message: string | undefined;
  if (serveable === false || environment.error?.name === "RunnerOfflineError") {
    message =
      "The session's runner is offline, so its files cannot be listed. Bring the runner back, then try again.";
  } else if (environment.error) {
    message = `The session's workspace cannot be read (${environment.error.message}).`;
  } else if (environment.data && !environment.data.available) {
    message = "This session has no workspace to browse.";
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Input
          autoFocus
          aria-label="Path in the workspace"
          placeholder="Type a folder or file name"
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1"
        />
        {dir && (
          <Button type="button" variant="outline" size="sm" onClick={up} aria-label="Up one folder">
            <ArrowUpIcon />
          </Button>
        )}
      </div>
      <div className="truncate px-1 text-sm text-muted-foreground">
        {dir ? `/${dir}` : "Workspace"}
      </div>
      {message ? (
        <p role="status" className="px-1 py-2 text-ui text-muted-foreground">
          {message}
        </p>
      ) : listing.mentionListingPending && entries.length === 0 ? (
        <div
          role="status"
          className="flex items-center gap-2 px-1 py-2 text-ui text-muted-foreground"
        >
          <Spinner /> Loading…
        </div>
      ) : entries.length === 0 ? (
        <p role="status" className="px-1 py-2 text-ui text-muted-foreground">
          {request.extensions
            ? `No folders and no ${request.extensions.map((extension) => `.${extension}`).join(" or ")} files here.`
            : "Nothing here."}
        </p>
      ) : (
        <div role="listbox" aria-label="Files" className="max-h-72 overflow-y-auto">
          {entries.map((entry, rowIndex) => {
            const isDir = entry.type === "directory";
            return (
              <button
                key={`${entry.type}:${entry.path}`}
                type="button"
                role="option"
                aria-selected={rowIndex === index}
                data-active={rowIndex === index ? "true" : undefined}
                onMouseEnter={() => setActiveIndex(rowIndex)}
                onClick={() => choose(entry)}
                title={isDir ? `Open ${entry.name}` : `Choose ${entry.name}`}
                className={rowClass(rowIndex === index)}
              >
                {isDir ? (
                  <FolderIcon className="size-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                ) : (
                  <FileTextIcon className="size-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                )}
                <span className="min-w-0 flex-1 truncate">
                  <MatchHighlight text={entry.name} query={filter} />
                  {isDir ? "/" : ""}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ExtensionFileDialogDrawer({
  request,
  open,
  onClose,
}: {
  request: OpenDialogRequest;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{request.title ?? "Open file"}</DialogTitle>
          <DialogDescription>
            {request.extensionName} · session {request.sessionId}
            {request.extensions
              ? ` · ${request.extensions.map((extension) => `.${extension}`).join(", ")}`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <WorkspaceFileBrowser key={request.id} request={request} />
      </DialogContent>
    </Dialog>
  );
}

/** The file dialog an extension opens with `window.showOpenDialog`. */
export function ExtensionFileDialog() {
  const drawer = usePromptDrawer(extensionFileDialogs);
  const close = () => extensionFileDialogs.close(undefined);
  if (!drawer.shown) return null;
  return (
    <>
      {drawer.open && drawer.inRouter && <CloseOnNavigation onClose={close} />}
      <ExtensionFileDialogDrawer
        key={drawer.shown.id}
        request={drawer.shown}
        open={drawer.open}
        onClose={close}
      />
    </>
  );
}

function ExtensionInputBoxDrawer({
  request,
  open,
  onClose,
}: {
  request: InputBoxRequest;
  open: boolean;
  onClose: () => void;
}) {
  const [text, setText] = useState(request.value);
  const accepted = text.trim();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{request.title ?? request.extensionName}</DialogTitle>
          {request.prompt && <DialogDescription>{request.prompt}</DialogDescription>}
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (accepted) extensionInputBoxes.close(accepted);
          }}
          className="flex flex-col gap-4"
        >
          <Input
            autoFocus
            aria-label={request.prompt ?? request.title ?? request.extensionName}
            placeholder={request.placeHolder}
            maxLength={MAX_INPUT_BOX_LENGTH}
            value={text}
            onFocus={(event) => event.target.select()}
            onChange={(event) => setText(event.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!accepted}>
              OK
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The text box an extension opens with `window.showInputBox`. */
export function ExtensionInputBox() {
  const drawer = usePromptDrawer(extensionInputBoxes);
  const close = () => extensionInputBoxes.close(undefined);
  if (!drawer.shown) return null;
  return (
    <>
      {drawer.open && drawer.inRouter && <CloseOnNavigation onClose={close} />}
      <ExtensionInputBoxDrawer
        key={drawer.shown.id}
        request={drawer.shown}
        open={drawer.open}
        onClose={close}
      />
    </>
  );
}
