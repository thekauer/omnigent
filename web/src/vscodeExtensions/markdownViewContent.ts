// Checks a Markdown view's content (`window.createMarkdownView`) into the plain, capped,
// frozen data the host draws. Anything malformed is dropped, never thrown; content that can't
// be read shows as loading. The Markdown itself is rendered by `ExtensionMarkdownView`.
import type * as omnigent from "omnigent";
import { plainText, plainTitle } from "@/menus/plainText";
import { planCommandOf, truncateMarkdown } from "./planContent";

/** The document's Markdown. */
export const MAX_MARKDOWN = 256 * 1024;
/** One entry's Markdown. */
export const MAX_ENTRY_MARKDOWN = 16 * 1024;
/** All entries' Markdown together; later entries are cut to what is left. */
export const MAX_ENTRIES_MARKDOWN = 2 * 1024 * 1024;
export const MAX_ENTRIES = 500;
/** An entry's mention tokens: how many, and how long each is. */
export const MAX_MENTION_TOKENS = 50;
export const MAX_MENTION_TOKEN = 300;
export const MAX_INPUT_LENGTH = 8000;
/** Markdown views one extension may create. */
export const MAX_MARKDOWN_VIEWS_PER_EXTENSION = 4;

type Record_ = Record<string, unknown>;
type Content = Extract<omnigent.MarkdownViewContent, { kind: "markdown" }>;

const isRecord = (value: unknown): value is Record_ => typeof value === "object" && value !== null;

export const MARKDOWN_VIEW_LOADING: omnigent.MarkdownViewContent = Object.freeze({
  kind: "loading",
});

/** Markdown as given, minus NUL characters, capped at a block boundary. */
function markdownOf(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  // Cut first, so the work stays bounded by the cap, not by what the extension sent.
  return truncateMarkdown(value.slice(0, max + 1).replaceAll("\u0000", ""), max);
}

/** Whether `extensionId` owns `command`; by default its id starts with the extension id. */
export type OwnsCommand = (command: string) => boolean;

function ownCommandOf(value: unknown, owns: OwnsCommand): omnigent.Command | undefined {
  const command = planCommandOf(value);
  return command && owns(command.command) ? command : undefined;
}

/** `plainTitle` on a bounded prefix: a title never needs more than a few times its cap. */
const boundedTitle = (value: unknown, max: number) =>
  plainTitle(typeof value === "string" ? value.slice(0, max * 8) : value, max);

function linkOf(
  value: unknown,
): { readonly title: string; readonly command: omnigent.Command } | undefined {
  if (!isRecord(value)) return undefined;
  const title = boundedTitle(value.title, 100);
  const command = planCommandOf(value.command);
  return title && command ? Object.freeze({ title, command }) : undefined;
}

function messageOf(value: unknown): omnigent.MarkdownViewMessage | undefined {
  if (!isRecord(value)) return undefined;
  const text = boundedTitle(value.text, 500);
  if (!text) return undefined;
  const severity =
    value.severity === "warning" || value.severity === "error" ? value.severity : "info";
  const action = linkOf(value.action);
  return Object.freeze(action ? { text, severity, action } : { text, severity });
}

function timestampOf(value: unknown): string | number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.length <= 64 && !Number.isNaN(Date.parse(value))) {
    return value;
  }
  return undefined;
}

/** Mention tokens to draw in an entry: at most 50 non-empty strings of at most 300 characters. */
function mentionTokensOf(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  const tokens: string[] = [];
  for (const raw of value.slice(0, MAX_MENTION_TOKENS)) {
    if (typeof raw !== "string") continue;
    const token = raw.slice(0, MAX_MENTION_TOKEN).replaceAll("\u0000", "");
    if (token.length > 0) tokens.push(token);
  }
  return Object.freeze(tokens);
}

function entriesOf(value: unknown): omnigent.MarkdownViewEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: omnigent.MarkdownViewEntry[] = [];
  const seen = new Set<string>();
  let budget = MAX_ENTRIES_MARKDOWN;
  for (const raw of value.slice(0, MAX_ENTRIES)) {
    if (!isRecord(raw) || budget <= 0) continue;
    const id = typeof raw.id === "string" ? raw.id.slice(0, 200) : undefined;
    const author = boundedTitle(raw.author, 100);
    const markdown = markdownOf(raw.markdown, Math.min(MAX_ENTRY_MARKDOWN, budget));
    if (!id || seen.has(id) || !author || markdown === undefined) continue;
    seen.add(id);
    budget -= markdown.length;
    const entry: Record_ = { id, author, markdown };
    const authorKind = boundedTitle(raw.authorKind, 24);
    if (authorKind) entry.authorKind = authorKind;
    const timestamp = timestampOf(raw.timestamp);
    if (timestamp !== undefined) entry.timestamp = timestamp;
    const badge = boundedTitle(raw.badge, 24);
    if (badge) entry.badge = badge;
    const mentionTokens = mentionTokensOf(raw.mentionTokens);
    if (mentionTokens.length > 0) entry.mentionTokens = mentionTokens;
    entries.push(Object.freeze(entry) as unknown as omnigent.MarkdownViewEntry);
  }
  return entries;
}

function inputOf(value: unknown, owns: OwnsCommand): omnigent.MarkdownViewInput | undefined {
  if (!isRecord(value)) return undefined;
  const submit = ownCommandOf(value.submit, owns);
  if (!submit) return undefined;
  // Opt-in: only the two flags, and only `true` values count.
  const mentions: { sessions?: true; files?: true } = {};
  if (isRecord(value.mentions)) {
    if (value.mentions.sessions === true) mentions.sessions = true;
    if (value.mentions.files === true) mentions.files = true;
  }
  const maxLength =
    typeof value.maxLength === "number" && Number.isInteger(value.maxLength) && value.maxLength > 0
      ? Math.min(value.maxLength, MAX_INPUT_LENGTH)
      : MAX_INPUT_LENGTH;
  const input: Record_ = {
    submit,
    maxLength,
    disabled: value.disabled === true,
    busy: value.busy === true,
  };
  const placeholder = boundedTitle(value.placeholder, 200);
  if (placeholder) input.placeholder = placeholder;
  const ariaLabel = boundedTitle(value.ariaLabel, 200);
  if (ariaLabel) input.ariaLabel = ariaLabel;
  const submitTitle = boundedTitle(value.submitTitle, 40);
  if (submitTitle) input.submitTitle = submitTitle;
  const draftKey = boundedTitle(value.draftKey, 200);
  if (draftKey) input.draftKey = draftKey;
  if (mentions.sessions || mentions.files) input.mentions = Object.freeze(mentions);
  return Object.freeze(input) as unknown as omnigent.MarkdownViewInput;
}

/**
 * `value` as content the host can draw: plain one-line texts, Markdown capped, commands with
 * JSON arguments, and an input whose submit is one of `extensionId`'s own commands.
 */
export function markdownViewContentOf(
  value: unknown,
  extensionId: string,
  logError?: (message: string, error?: unknown) => void,
  owns: OwnsCommand = (command) => command.startsWith(`${extensionId}.`),
): omnigent.MarkdownViewContent {
  try {
    return checkedContent(value, owns, logError);
  } catch (error) {
    logError?.("markdown view content could not be read", error);
    return MARKDOWN_VIEW_LOADING;
  }
}

function checkedContent(
  value: unknown,
  owns: OwnsCommand,
  logError?: (message: string) => void,
): omnigent.MarkdownViewContent {
  if (!isRecord(value)) {
    if (value !== undefined) logError?.("MarkdownView.content must be an object");
    return MARKDOWN_VIEW_LOADING;
  }
  if (value.kind === "loading") {
    const label = boundedTitle(value.label, 200);
    return label ? Object.freeze({ kind: "loading", label }) : MARKDOWN_VIEW_LOADING;
  }
  const markdown = value.kind === "markdown" ? markdownOf(value.markdown, MAX_MARKDOWN) : undefined;
  if (markdown === undefined) {
    logError?.("MarkdownView.content needs kind 'loading', or 'markdown' with a markdown string");
    return MARKDOWN_VIEW_LOADING;
  }
  const content: Record_ = { kind: "markdown", markdown };
  if (typeof value.sessionId === "string" && value.sessionId !== "") {
    content.sessionId = value.sessionId.slice(0, 200);
  }
  const title = boundedTitle(value.title, 200);
  if (title) content.title = title;
  const description = boundedTitle(value.description, 500);
  if (description) content.description = description;
  const back = linkOf(value.back);
  if (back) content.back = back;
  const message = messageOf(value.message);
  if (message) content.message = message;
  const entriesTitle = boundedTitle(value.entriesTitle, 100);
  if (entriesTitle) content.entriesTitle = entriesTitle;
  const entriesEmpty = plainText(value.entriesEmpty, 200);
  if (entriesEmpty) content.entriesEmpty = entriesEmpty;
  content.entries = Object.freeze(entriesOf(value.entries));
  if (value.input !== undefined) {
    const input = inputOf(value.input, owns);
    if (input) content.input = input;
    else logError?.("MarkdownView.content.input needs a submit command of the extension's own");
  }
  return Object.freeze(content) as unknown as Content;
}
