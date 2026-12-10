// Draws a Markdown view (`window.createMarkdownView`): an optional back link, a title and
// description, a message line, the document, its entries and an input box. Loaded on demand,
// so a build without such a view never fetches it.
import type * as omnigent from "omnigent";
import { ArrowLeftIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { FileMentionMenu } from "@/components/FileMentionMenu";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { ComposerTextTarget } from "@/components/composer/engine/composerInput";
import { useChildSessions } from "@/hooks/useChildSessions";
import { useConversationEntryState } from "@/hooks/useConversationEntryState";
import { useIsMobileViewport } from "@/hooks/useIsMobileViewport";
import { useMentionBrowser } from "@/hooks/useMentionBrowser";
import { useMentionListings } from "@/hooks/useMentionListings";
import { useWorkspaceEnvironment } from "@/hooks/useWorkspaceChangedFiles";
import { useFileMentionHarnesses } from "@/lib/agentLabels";
import {
  detectMentionAt,
  fileMentionToken,
  harnessSupportsFileMentions,
  presentTaggedMentions,
  sessionMentionToken,
  type MentionState,
  type SessionMention,
  type TaggedMentions,
} from "@/lib/composerMentions";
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

/** One `@` tag as the submit command receives it, after the typed text. */
export type MentionTag =
  | { kind: "session"; id: string; title: string; token: string; subagent: boolean }
  | {
      kind: "file";
      path: string;
      isDir: boolean;
      token: string;
      lineRange?: { start: number; end: number };
    };

/** The tags whose token is still in the text (see `MarkdownViewInput.mentions`). */
function tagsForSubmit(tags: TaggedMentions, text: string): MentionTag[] {
  const present = presentTaggedMentions(tags, [text]);
  if (!present) return [];
  return [
    ...present.sessions.map((session): MentionTag => ({
      kind: "session",
      id: session.id,
      title: session.title,
      token: session.token ?? sessionMentionToken(session, []),
      subagent: session.isSubagent,
    })),
    ...present.files.map((file): MentionTag => ({
      kind: "file",
      path: file.path,
      isDir: file.isDir,
      token: fileMentionToken(file),
      ...(file.lineRange ? { lineRange: file.lineRange } : {}),
    })),
  ];
}

/**
 * The comment box with an `@` menu (`MarkdownViewInput.mentions`): the composer's sessions and
 * workspace files, as tokens in the text. Its own component, so the plain box renders as before.
 */
function MentionMarkdownInput({
  view,
  input,
  draftKey,
  conversationId,
}: {
  view: RailView;
  input: omnigent.MarkdownViewInput;
  draftKey: string;
  conversationId: string | undefined;
}) {
  const [text, setText] = useState(() => drafts.get(draftKey) ?? "");
  const [sending, setSending] = useState(false);
  const [typedMention, setTypedMention] = useState<MentionState | null>(null);
  const textareaRef = useRef<ComposerTextTarget | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const sessionsOn = input.mentions?.sessions === true;
  const filesAsked = input.mentions?.files === true;
  const sessionHarness = useConversationEntryState(conversationId ?? null).sessionHarness;
  const fileMentionHarnesses = useFileMentionHarnesses(filesAsked);
  const filesOn = filesAsked && harnessSupportsFileMentions(sessionHarness, fileMentionHarnesses);
  const subagents = useChildSessions(conversationId ?? null).children;
  const environment = useWorkspaceEnvironment(conversationId, { enabled: filesOn });
  const isMobile = useIsMobileViewport();
  // An open "@" closes once its token is edited away.
  const mention =
    typedMention !== null &&
    text.slice(typedMention.start, typedMention.end) === `@${typedMention.query}`
      ? typedMention
      : null;
  const { mentionDir, mentionFilter, mentionEntries, sessionEntries, mentionListingPending } =
    useMentionListings({
      conversationId: conversationId ?? null,
      enabled: filesOn,
      mention,
      subagents,
      environmentLoading: environment.isLoading,
    });
  const update = (value: string) => {
    setText(value);
    drafts.delete(draftKey);
    if (value) drafts.set(draftKey, value);
    for (const oldest of drafts.keys()) {
      if (drafts.size <= MAX_DRAFTS) break;
      drafts.delete(oldest);
    }
  };
  const browser = useMentionBrowser({
    mention,
    setMention: setTypedMention,
    mentionEntries,
    sessionEntries: sessionsOn ? sessionEntries : undefined,
    text,
    setText: update,
    textareaRef,
    isMobile,
  });
  const mentionMenuOpen = browser.mentionOpen || mentionListingPending;
  const busy = sending || input.busy === true;
  const canSend = !busy && !input.disabled && text.trim() !== "";
  const submit = async () => {
    if (!canSend) return;
    const run = view.host?.runCommandForResult;
    if (!run) return;
    setSending(true);
    const submitted = text;
    const tags = tagsForSubmit(
      { files: browser.mentionedItems, sessions: browser.mentionedSessions },
      submitted,
    );
    const result = await run(input.submit.command, [
      ...(input.submit.arguments ?? []),
      submitted,
      tags,
    ]);
    if (!mounted.current) return;
    setSending(false);
    if (result.ok && result.value !== false && drafts.get(draftKey) === submitted) {
      update("");
      browser.resetMentions();
    }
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
      <div className="relative">
        {mentionMenuOpen && (
          <FileMentionMenu
            currentDir={mentionDir}
            query={mention?.query ?? ""}
            fileQuery={mentionFilter}
            activeIndex={browser.mentionIndex}
            entries={mentionEntries}
            loading={mentionListingPending}
            onOpenDir={browser.openMentionDir}
            onAttach={browser.attachMention}
            sessionMenu={sessionsOn ? browser.sessionMenu : undefined}
            onAttachSession={browser.attachSession}
          />
        )}
        <textarea
          ref={textareaRef as React.RefObject<HTMLTextAreaElement>}
          aria-label={label}
          placeholder={input.placeholder}
          value={text}
          maxLength={input.maxLength}
          disabled={input.disabled}
          rows={3}
          onChange={(event) => {
            browser.noteTextChange(event);
            const value = event.currentTarget.value.slice(0, input.maxLength);
            update(value);
            setTypedMention(
              detectMentionAt(
                value,
                event.currentTarget.selectionStart ?? value.length,
                sessionEntries.map((row: SessionMention) => row.title),
              ),
            );
          }}
          onBlur={() => browser.dismiss()}
          onKeyDown={(event) => {
            if (browser.handleKeyDown(event) || browser.handleTokenBackspace(event)) return;
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              void submit();
            }
          }}
          className="min-h-16 w-full resize-y rounded-md border border-input bg-background px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        />
      </div>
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
                    mentionTokens={entry.mentionTokens}
                  />
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
      {content.input &&
        (content.input.mentions ? (
          <MentionMarkdownInput
            key={inputDraftKey(view.id, conversationId, content.input)}
            view={view}
            input={content.input}
            draftKey={inputDraftKey(view.id, conversationId, content.input)}
            conversationId={conversationId}
          />
        ) : (
          <MarkdownInput
            key={inputDraftKey(view.id, conversationId, content.input)}
            view={view}
            input={content.input}
            draftKey={inputDraftKey(view.id, conversationId, content.input)}
          />
        ))}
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
