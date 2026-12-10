// Markdown from an extension (`window.createMarkdownView`), rendered in a strict mode: the
// shared preview pipeline's GFM, without raw HTML, images, math, mermaid or heading anchors,
// and sanitized with a schema that keeps only what Markdown itself produces.
import type { Element, ElementContent, Root } from "hast";
import ReactMarkdown, { type Components, type Options } from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { findMentionTokens } from "@/lib/composerMentions";
import { openExternalLink } from "@/vscodeExtensions/envApi";

/** The tags Markdown (with GFM) produces, and nothing else. */
const TAGS = [
  "a",
  "blockquote",
  "br",
  "code",
  "del",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "input",
  "li",
  "ol",
  "p",
  "pre",
  "section",
  "span",
  "strong",
  "sup",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "ul",
];

/** Links keep these schemes; anything else loses its `href`. */
export const EXTENSION_MARKDOWN_PROTOCOLS = ["http", "https", "mailto"];

/**
 * No `id`, `name` or `class` an extension could aim at host ids or styles; no `src`; only
 * `href` on links, the task list's checkbox and GFM's table alignment and list classes.
 */
export const EXTENSION_MARKDOWN_SCHEMA: NonNullable<Parameters<typeof rehypeSanitize>[0]> = {
  tagNames: TAGS,
  attributes: {
    a: ["href"],
    code: [["className", /^language-[A-Za-z0-9_+-]{1,40}$/]],
    input: [["disabled", true], ["type", "checkbox"], "checked"],
    li: [["className", "task-list-item"]],
    ol: [["className", "contains-task-list"], "start"],
    ul: [["className", "contains-task-list"]],
    td: ["align"],
    th: ["align"],
  },
  required: { input: { disabled: true, type: "checkbox" } },
  protocols: { href: EXTENSION_MARKDOWN_PROTOCOLS },
  clobber: [],
  strip: ["script", "style"],
  ancestors: {
    li: ["ol", "ul"],
    tbody: ["table"],
    td: ["table"],
    th: ["table"],
    thead: ["table"],
    tr: ["table"],
  },
};

/** Images as their alt text: an extension's Markdown loads nothing from anywhere. */
export function rehypeImagesAsAltText() {
  return (tree: Root) => {
    const visit = (node: Root | Element) => {
      node.children = node.children.map((child): ElementContent => {
        if (child.type !== "element") return child as ElementContent;
        if (child.tagName === "img") {
          const alt = typeof child.properties?.alt === "string" ? child.properties.alt : "";
          return { type: "text", value: alt ? `[${alt}]` : "[image]" };
        }
        visit(child);
        return child;
      }) as Root["children"] & Element["children"];
    };
    visit(tree);
  };
}

/**
 * Draws each `tokens` occurrence in text as a mention (the composer's token style), after
 * sanitizing. Only text nodes are split, so the Markdown and its links stay as they are.
 */
export function rehypeMentionTokens(tokens: readonly string[]) {
  const wanted = [...new Set(tokens)].filter((token) => token.length > 0);
  return (tree: Root) => {
    if (wanted.length === 0) return;
    const visit = (node: Root | Element) => {
      if (node.type === "element" && (node.tagName === "code" || node.tagName === "pre")) return;
      const children: ElementContent[] = [];
      for (const child of node.children) {
        if (child.type === "element") {
          visit(child);
          children.push(child);
          continue;
        }
        if (child.type !== "text") {
          children.push(child as ElementContent);
          continue;
        }
        let at = 0;
        for (const range of findMentionTokens(child.value, wanted)) {
          if (range.start > at)
            children.push({ type: "text", value: child.value.slice(at, range.start) });
          children.push({
            type: "element",
            tagName: "span",
            properties: { className: ["text-brand-accent", "font-medium"] },
            children: [{ type: "text", value: range.token }],
          });
          at = range.end;
        }
        if (at < child.value.length) children.push({ type: "text", value: child.value.slice(at) });
      }
      node.children = children as Element["children"] & Root["children"];
    };
    visit(tree);
  };
}

export const EXTENSION_MARKDOWN_REMARK_PLUGINS: Options["remarkPlugins"] = [remarkGfm];
export const EXTENSION_MARKDOWN_REHYPE_PLUGINS: Options["rehypePlugins"] = [
  rehypeImagesAsAltText,
  [rehypeSanitize, EXTENSION_MARKDOWN_SCHEMA],
];

/** `href` as a link the view may follow, or undefined (drawn as plain text then). */
export function extensionLinkKind(href: unknown): "web" | "mail" | undefined {
  if (typeof href !== "string") return undefined;
  if (/^https?:\/\//i.test(href)) return "web";
  if (/^mailto:/i.test(href)) return "mail";
  return undefined;
}

function components(conversationId: string | undefined): Components {
  return {
    a: ({ href, children }) => {
      const kind = extensionLinkKind(href);
      if (!kind || !href) return <span>{children}</span>;
      if (kind === "mail") {
        return (
          <a href={href} rel="noopener noreferrer">
            {children}
          </a>
        );
      }
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => {
            // A plain click opens as `env.openExternal` does; a refused popup never navigates the
            // app itself. Modified clicks keep the browser's own behavior.
            if (
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            ) {
              return;
            }
            event.preventDefault();
            openExternalLink(href, conversationId);
          }}
        >
          {children}
        </a>
      );
    },
  };
}

/** One piece of an extension's Markdown, rendered strictly. */
export function ExtensionMarkdown({
  markdown,
  conversationId,
  className,
  mentionTokens,
}: {
  markdown: string;
  conversationId: string | undefined;
  className?: string;
  /** Tokens to draw as mentions (see `MarkdownViewEntry.mentionTokens`). */
  mentionTokens?: readonly string[];
}) {
  return (
    <div className={className}>
      <ReactMarkdown
        skipHtml
        remarkPlugins={EXTENSION_MARKDOWN_REMARK_PLUGINS}
        rehypePlugins={
          mentionTokens && mentionTokens.length > 0
            ? [...EXTENSION_MARKDOWN_REHYPE_PLUGINS!, [rehypeMentionTokens, mentionTokens]]
            : EXTENSION_MARKDOWN_REHYPE_PLUGINS
        }
        components={components(conversationId)}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
