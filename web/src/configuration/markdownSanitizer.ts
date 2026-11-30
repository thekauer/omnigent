// A third party's markdown for the settings editor's hovers and suggestions, checked with the
// parser Monaco renders it with (its bundled marked), so the check sees what draws.

import { Marked } from "monaco-editor/esm/vs/base/common/marked/marked.js";
import { escapeMarkdown } from "./markdownText";

/** Monaco's renderer: a plain `Marked` with its defaults (GFM on). */
const renderer = new Marked();

/** The link schemes a third party's markdown may hold. */
const SAFE_LINK = /^(?:https?:|mailto:)/i;

/** Token types that load a URL or draw raw HTML. */
const UNSAFE_TOKENS = new Set(["image", "html"]);

/**
 * Whether `markdown` draws safely in Monaco: no image, no raw HTML, no link reference
 * definition, and links only to https, http or mailto.
 */
export function isSafeMarkdown(markdown: string): boolean {
  const tokens = renderer.lexer(markdown);
  if (Object.keys(tokens.links).length > 0) return false;
  let safe = true;
  renderer.walkTokens(tokens, (token) => {
    if (!safe) return;
    if (UNSAFE_TOKENS.has(token.type)) safe = false;
    else if (token.type === "link" && !SAFE_LINK.test(token.href ?? "")) safe = false;
  });
  return safe;
}

/** The source ranges of the code spans and blocks marked reads in `markdown`, in order. */
function codeRanges(markdown: string): [number, number][] {
  const ranges: [number, number][] = [];
  let cursor = 0;
  renderer.walkTokens(renderer.lexer(markdown), (token) => {
    if (token.type !== "codespan" && token.type !== "code") return;
    // A nested block's raw text loses its container's prefixes; it is then escaped as text.
    const start = markdown.indexOf(token.raw, cursor);
    if (start < 0 || token.raw === "") return;
    ranges.push([start, start + token.raw.length]);
    cursor = start + token.raw.length;
  });
  return ranges;
}

const ASCII_PUNCTUATION = /[!-/:-@[-`{-~]/;

/** Every ASCII punctuation character escaped (`<` as an entity): the last resort. */
function escapeAllPunctuation(text: string): string {
  return text.replace(/[!-/:-@[-`{-~]/g, (char) => (char === "<" ? "&lt;" : `\\${char}`));
}

/**
 * Markdown with no images (which would load remote URLs), no raw HTML, no reference definitions
 * and only https, http and mailto links. Outside code, every `!`, entity `&` and `]:` is backslash-escaped
 * and `<` is `&lt;` (they draw as themselves, but no image, tag, entity or definition can start)
 * and existing escapes are kept as pairs. Code spans and blocks are kept as written. The result
 * is checked with the renderer's parser; anything it still reads as unsafe is escaped whole.
 */
export function sanitizeMarkdown(markdown: string): string {
  // Parsing is superlinear on some inputs, and deep nesting overflows the parser's stack.
  if (markdown.length > MAX_SANITIZED_LENGTH) return escapeMarkdown(markdown);
  try {
    return sanitizeParsed(markdown);
  } catch {
    return escapeMarkdown(markdown);
  }
}

/** The longest text parsed as markdown; a longer one is escaped as plain text. */
export const MAX_SANITIZED_LENGTH = 4000;

function sanitizeParsed(markdown: string): string {
  const kept = codeRanges(markdown);
  let out = "";
  let index = 0;
  let next = 0;
  while (index < markdown.length) {
    const code = kept[next];
    if (code && index >= code[0]) {
      if (index < code[1]) out += markdown.slice(index, code[1]);
      index = Math.max(index, code[1]);
      next += 1;
      continue;
    }
    const end = code ? code[0] : markdown.length;
    while (index < end) {
      const char = markdown[index]!;
      const following = markdown[index + 1];
      if (char === "\\" && following !== undefined && ASCII_PUNCTUATION.test(following)) {
        out += char + following;
        index += 2;
        continue;
      }
      // `<` as an entity: a bare URL's autolink would take a backslash before it.
      if (char === "<") out += "&lt;";
      else if (char === "!") out += "\\!";
      else if (char === "]" && following === ":") out += "\\]";
      else if (char === "&" && /^&(?:#|[A-Za-z0-9]+;)/.test(markdown.slice(index, index + 34))) {
        out += "\\&";
      } else out += char;
      index += 1;
    }
  }
  if (isSafeMarkdown(out)) return out;
  const escaped = escapeMarkdown(markdown);
  if (isSafeMarkdown(escaped)) return escaped;
  const plain = escapeAllPunctuation(markdown);
  return isSafeMarkdown(plain) ? plain : "";
}

/** How many characters of one extension's markdown are parsed; the rest is escaped as text. */
export const MARKDOWN_BUDGET_CHARS = 50_000;
/** How long one extension's markdown may take to sanitize; the rest is escaped as text. */
export const MARKDOWN_BUDGET_MS = 200;

/**
 * Sanitizes one extension's markdown within a character and a time budget: one text parses in
 * well under a second, but a manifest holds thousands of texts. Past either budget, texts are
 * escaped as plain text (safe and linear).
 */
export class MarkdownBudget {
  private chars: number;
  private milliseconds: number;
  private readonly now: () => number;

  constructor(
    chars: number = MARKDOWN_BUDGET_CHARS,
    milliseconds: number = MARKDOWN_BUDGET_MS,
    now: () => number = () => performance.now(),
  ) {
    this.chars = chars;
    this.milliseconds = milliseconds;
    this.now = now;
  }

  sanitize(markdown: string): string {
    if (markdown.length > this.chars || this.milliseconds <= 0) {
      this.chars = 0;
      return escapeMarkdown(markdown);
    }
    this.chars -= markdown.length;
    const start = this.now();
    const out = sanitizeMarkdown(markdown);
    this.milliseconds -= this.now() - start;
    return out;
  }
}
