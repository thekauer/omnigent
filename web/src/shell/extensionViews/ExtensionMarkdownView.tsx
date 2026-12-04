// Draws a Markdown view (`window.createMarkdownView`): an optional back link, a title and
// description, a message line, the document, its entries and an input box. Loaded on demand,
// so a build without such a view never fetches it.
import type * as omnigent from "omnigent";
import { ArrowLeftIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import type { RailView } from "../railViews";
import { ExtensionMarkdown } from "./extensionMarkdown";

type Content = Extract<omnigent.MarkdownViewContent, { kind: "markdown" }>;

/** The content to draw for `conversationId`: its own snapshot, else the latest. */
export function markdownContentFor(
  view: Pick<RailView, "markdown" | "markdownBySession">,
  conversationId: string | undefined,
): omnigent.MarkdownViewContent | undefined {
  const published = view.markdown;
  if (!conversationId || published?.kind !== "markdown" || !published.sessionId) return published;
  if (published.sessionId === conversationId) return published;
  return view.markdownBySession?.get(conversationId) ?? { kind: "loading" };
}

const PROSE =
  "prose prose-sm dark:prose-invert max-w-none break-words [&_pre]:overflow-x-auto [&_table]:block [&_table]:overflow-x-auto";

function formatTime(timestamp: string | number | undefined): string | undefined {
  if (timestamp === undefined) return undefined;
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? undefined : date.toLocaleString();
}

/** Drafts kept per view, session and input while the page lives, so a switch keeps what was typed. */
const drafts = new Map<string, string>();
const MAX_DRAFTS = 50;

/** One input's draft: the extension's `draftKey`, else its submit command and arguments. */
export function inputDraftKey(
  viewId: string,
  conversationId: string | undefined,
  input: omnigent.MarkdownViewInput,
): string {
  const own =
    input.draftKey ?? JSON.stringify([input.submit.command, ...(input.submit.arguments ?? [])]);
  return JSON.stringify([viewId, conversationId ?? "", own]);
}

function MarkdownInput({
  view,
  input,
  draftKey,
}: {
  view: RailView;
  input: omnigent.MarkdownViewInput;
  draftKey: string;
}) {
  const [text, setText] = useState(() => drafts.get(draftKey) ?? "");
  const [sending, setSending] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const update = (value: string) => {
    setText(value);
    drafts.delete(draftKey);
    if (value) drafts.set(draftKey, value);
    for (const oldest of drafts.keys()) {
      if (drafts.size <= MAX_DRAFTS) break;
      drafts.delete(oldest);
    }
  };
  const busy = sending || input.busy === true;
  const canSend = !busy && !input.disabled && text.trim() !== "";
  const submit = async () => {
    if (!canSend) return;
    const host = view.host;
    const run = host?.runCommandForResult;
    if (!run) return;
    setSending(true);
    const submitted = text;
    const result = await run(input.submit.command, [...(input.submit.arguments ?? []), submitted]);
    if (!mounted.current) return;
    setSending(false);
    // Kept when the command failed or refused it (resolved false).
    if (result.ok && result.value !== false && drafts.get(draftKey) === submitted) update("");
  };
  const label = input.ariaLabel ?? input.placeholder ?? "Message";
  return (
    <form
      className="flex flex-col gap-2 border-t border-border px-3 py-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <textarea
        aria-label={label}
        placeholder={input.placeholder}
        value={text}
        maxLength={input.maxLength}
        disabled={input.disabled}
        rows={3}
        onChange={(event) => update(event.target.value.slice(0, input.maxLength))}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void submit();
          }
        }}
        className="min-h-16 w-full resize-y rounded-md border border-input bg-background px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      />
      <div className="flex items-center justify-end gap-2">
        {busy && <Spinner className="size-3.5" />}
        <Button type="submit" size="sm" disabled={!canSend}>
          {input.submitTitle ?? "Send"}
        </Button>
      </div>
    </form>
  );
}

function MarkdownBody({
  view,
  content,
  conversationId,
}: {
  view: RailView;
  content: Content;
  conversationId: string | undefined;
}) {
  const run = (command: omnigent.Command) =>
    view.host?.runCommand(command.command, command.arguments ?? []);
  const entries = content.entries ?? [];
  const document = useMemo(
    () => (
      <ExtensionMarkdown
        markdown={content.markdown}
        conversationId={conversationId}
        className={PROSE}
      />
    ),
    [content.markdown, conversationId],
  );
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="flex flex-col gap-1 px-3 pt-2 pb-1">
          {content.back && (
            <Button
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={() => run(content.back!.command)}
            >
              <ArrowLeftIcon className="size-3.5" /> {content.back.title}
            </Button>
          )}
          {content.title && <h2 className="text-sm font-semibold">{content.title}</h2>}
          {content.description && (
            <p className="text-muted-foreground text-xs">{content.description}</p>
          )}
        </div>
        {content.message && (
          <div
            role={content.message.severity === "info" ? "status" : "alert"}
            className={cn(
              "mx-3 my-1 flex items-center gap-2 rounded-md border px-2 py-1 text-xs",
              content.message.severity === "error"
                ? "border-destructive text-destructive"
                : "border-border text-muted-foreground",
            )}
          >
            <span className="flex-1">{content.message.text}</span>
            {content.message.action && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => run(content.message!.action!.command)}
              >
                {content.message.action.title}
              </Button>
            )}
          </div>
        )}
        <article data-slot="extension-markdown-document" className="px-3 py-2">
          {document}
        </article>
        <section
          aria-label={content.entriesTitle ?? "Entries"}
          className="flex flex-col gap-2 border-t border-border px-3 py-2"
        >
          {content.entriesTitle && (
            <h3 className="text-xs font-medium text-muted-foreground">{content.entriesTitle}</h3>
          )}
          {entries.length === 0 && content.entriesEmpty ? (
            <p className="text-muted-foreground text-xs">{content.entriesEmpty}</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {entries.map((entry) => (
                <li key={entry.id} data-slot="extension-markdown-entry" className="text-sm">
                  <div className="flex items-baseline gap-1.5 text-xs">
                    <span className="font-medium">{entry.author}</span>
                    {entry.authorKind && (
                      <span className="text-muted-foreground">{entry.authorKind}</span>
                    )}
                    {formatTime(entry.timestamp) && (
                      <time className="text-muted-foreground">{formatTime(entry.timestamp)}</time>
                    )}
                    {entry.badge && (
                      <span className="rounded bg-accent px-1 text-xs text-accent-foreground">
                        {entry.badge}
                      </span>
                    )}
                  </div>
                  <ExtensionMarkdown
                    markdown={entry.markdown}
                    conversationId={conversationId}
                    className={PROSE}
                  />
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
      {content.input && (
        <MarkdownInput
          key={inputDraftKey(view.id, conversationId, content.input)}
          view={view}
          input={content.input}
          draftKey={inputDraftKey(view.id, conversationId, content.input)}
        />
      )}
    </>
  );
}

export function ExtensionMarkdownView({
  view,
  conversationId,
}: {
  view: RailView;
  conversationId: string | undefined;
}) {
  const content = markdownContentFor(view, conversationId);
  if (!content || content.kind === "loading") {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-muted-foreground text-sm">
        <Spinner />
        {content?.label && <span>{content.label}</span>}
      </div>
    );
  }
  return <MarkdownBody view={view} content={content} conversationId={conversationId} />;
}
