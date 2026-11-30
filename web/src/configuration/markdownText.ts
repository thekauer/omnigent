// Plain text as markdown, for hovers and descriptions that must draw exactly what they hold.

/**
 * `text` as markdown that draws exactly that text: no image, link, tag, entity or block starts.
 * Only ASCII punctuation is escaped, so every backslash added is consumed by the renderer. `<` is
 * the entity `&lt;`: a bare URL's autolink takes a backslash before it into the URL.
 */
export function escapeMarkdown(text: string): string {
  return (
    text
      .replace(/[\\`*_[\]|~&]/g, (char) => `\\${char}`)
      .replace(/</g, "&lt;")
      // Headings, quotes, bullets, thematic breaks and setext underlines.
      .replace(/^([ \t]*)([#>+=-])/gm, "$1\\$2")
      // Ordered list markers (`1.` and `1)`), not numbers such as `1.5`.
      .replace(/^([ \t]*\d{1,9})([.)])(?=[ \t]|$)/gm, "$1\\$2")
      // Leading spaces and tabs as entities: indented, a line would draw as a code block.
      .replace(/^[ \t]+/gm, (indent) => indent.replace(/ /g, "&#32;").replace(/\t/g, "&#9;"))
  );
}

/** Markdown's backslash escapes removed: for places that draw text, not markdown. */
export function markdownToPlainText(markdown: string): string {
  return markdown.replace(/\\([!-/:-@[-`{-~])/g, "$1");
}
