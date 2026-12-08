// A pull request's row in an extension tree view (`TreeItem.pullRequest`), drawn as the
// Pull Requests tab draws a listed pull request: its icon coloured by state, its identity
// (the item's label), its title and state badge. The state is read for the session by the
// row's URL, so a pull request the session does not link draws too. A click shows it in the
// Pull Requests tab.

import { GitPullRequestIcon } from "lucide-react";
import { normalizePullRequestInfo, usePullRequestInfo } from "@/hooks/usePullRequests";
import { cn } from "@/lib/utils";
import { PullRequestStatus } from "../PullRequestPanelDetails";
import { revealPullRequest } from "../revealPullRequest";

export function PullRequestTreeRow({
  sessionId,
  label,
  url,
  depth,
}: {
  sessionId: string;
  label: string;
  url: string;
  depth: number;
}) {
  const info = usePullRequestInfo(sessionId, { poll: "list", prUrl: url });
  const data = info.data ? normalizePullRequestInfo(info.data) : undefined;
  const pr = data?.pr?.url === url ? data.pr : undefined;
  const state = pr?.state?.toUpperCase();
  const isDraft = pr?.is_draft === true;
  const title = pr?.title?.trim() || undefined;
  const unreadable = info.error ? String(info.error) : undefined;
  return (
    <button
      type="button"
      data-slot="pr-row"
      aria-label={[label, title].filter(Boolean).join(", ")}
      title={url}
      onClick={() => revealPullRequest(sessionId, url)}
      className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-md py-1 pr-1 text-left text-ui hover:bg-muted focus-visible:outline-ring"
      style={{ paddingLeft: `${depth * 16 + 8}px` }}
    >
      <GitPullRequestIcon
        aria-hidden
        data-slot="pr-row-icon"
        className={cn(
          "size-4 shrink-0",
          !state || isDraft
            ? "text-muted-foreground"
            : state === "OPEN"
              ? "text-(--ui-success-tone)"
              : state === "MERGED"
                ? "text-(--ui-merged-tone)"
                : "text-(--ui-danger-tone)",
        )}
      />
      <span className="min-w-0 truncate">
        <span data-slot="pr-row-identity" className="text-muted-foreground">
          {label}
        </span>
        {title && (
          <>
            {" "}
            ·{" "}
            <span data-slot="pr-row-title" className="font-medium">
              {title}
            </span>
          </>
        )}
      </span>
      <span className="ml-auto flex max-w-[45%] shrink-0 items-center gap-1 text-xs text-muted-foreground">
        {pr && state ? (
          <PullRequestStatus state={state} isDraft={isDraft} />
        ) : info.isLoading || (!info.error && !data) ? (
          <span role="status">Loading…</span>
        ) : (
          <span role="status" title={unreadable}>
            Status unavailable
          </span>
        )}
      </span>
    </button>
  );
}
