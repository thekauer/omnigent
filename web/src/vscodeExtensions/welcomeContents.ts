// `contributes.viewsWelcome` contents, as drawn (menus plan MN12, rule 11): plain text, one line
// per paragraph, with `[text](command:id)` links (a line holding only a link is a button). Images,
// raw HTML and reference definitions are dropped, other link targets keep their text, and every
// text is plain (format characters and bidi controls dropped) and capped.
import { plainRun, plainTitle } from "@/menus/plainText";
import { ProductKeyedEntries } from "@/menus/productKeyedEntries";

/** The host empty states that take `viewsWelcome` contributions (menus plan, "Migration"). */
export const HOST_WELCOME_IDS = Object.freeze([
  "omnigent.chat.empty",
  "omnigent.newSession.landing",
  "omnigent.sideChat.empty",
] as const);

export type HostWelcomeId = (typeof HOST_WELCOME_IDS)[number];

export function isHostWelcomeId(value: unknown): value is HostWelcomeId {
  return typeof value === "string" && (HOST_WELCOME_IDS as readonly string[]).includes(value);
}

/** The most characters of a welcome's contents (the parse cap) and of one of its lines. */
export const WELCOME_MAX_CHARS = 2000;
export const WELCOME_MAX_LINE = 500;
/** The most lines one welcome draws. */
export const WELCOME_MAX_LINES = 20;
/** The most characters of a link's text (as a menu title). */
const WELCOME_MAX_LINK_TEXT = 80;

const COMMAND_ID = /^[A-Za-z0-9._-]+$/;
const IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
const HTML_TAG = /<\/?[A-Za-z][^>]*>|<!--[\s\S]*?-->/g;
const REFERENCE_DEFINITION = /^\s*\[[^\]]+\]:.*$/;
const LINK = /\[([^\]]+)\]\(([^)\s]*)\)/g;

/** A piece of a line: text, or text that runs `command` when it is clicked. `id` keys it. */
export interface WelcomePart {
  readonly id: string;
  readonly text: string;
  readonly command?: string;
}

/**
 * One drawn line: its inline parts in order, or, when the line holds only one command link, a
 * button (`button`). `id` is its place in its welcome (a stable key).
 */
export interface WelcomeLine {
  readonly id: string;
  readonly parts: readonly WelcomePart[];
  readonly button?: { readonly text: string; readonly command: string };
}

/** A line as parsed, before its ids. */
interface ParsedLine {
  readonly parts: Omit<WelcomePart, "id">[];
  readonly button?: { readonly text: string; readonly command: string };
}

/** One line of text with its links; a link to anything but a command keeps its text. */
function parseLine(raw: string): ParsedLine[] {
  const cleaned = raw.replace(IMAGE, "").replace(HTML_TAG, "");
  const alone = /^\s*\[([^\]]+)\]\(command:([A-Za-z0-9._-]+)\)\s*$/.exec(cleaned);
  if (alone) {
    const text = plainTitle(alone[1], WELCOME_MAX_LINK_TEXT);
    return text === undefined || !COMMAND_ID.test(alone[2])
      ? []
      : [{ parts: [], button: { text, command: alone[2] } }];
  }
  const pieces: Omit<WelcomePart, "id">[] = [];
  let last = 0;
  for (const match of cleaned.matchAll(LINK)) {
    const index = match.index ?? 0;
    pieces.push({ text: plainRun(cleaned.slice(last, index), WELCOME_MAX_LINE) });
    last = index + match[0].length;
    const text = plainTitle(match[1], WELCOME_MAX_LINK_TEXT);
    if (text === undefined) continue;
    const target = /^command:(.+)$/.exec(match[2]);
    pieces.push(target && COMMAND_ID.test(target[1]) ? { text, command: target[1] } : { text });
  }
  pieces.push({ text: plainRun(cleaned.slice(last), WELCOME_MAX_LINE) });
  // The line's own ends are trimmed; the spaces between its parts are kept.
  const parts = pieces.filter((piece) => piece.text !== "");
  const first = parts[0];
  const end = parts[parts.length - 1];
  if (first === undefined || end === undefined) return [];
  parts[0] = { ...first, text: first.text.trimStart() };
  parts[parts.length - 1] = { ...end, text: end.text.trimEnd() };
  const kept = parts.filter((piece) => piece.text !== "");
  return kept.length === 0 ? [] : [{ parts: kept }];
}

/**
 * A welcome's contents as the lines drawn, capped: at most {@link WELCOME_MAX_CHARS} characters
 * read, {@link WELCOME_MAX_LINES} lines out, each text at most {@link WELCOME_MAX_LINE} characters.
 */
export function parseWelcomeContents(contents: string, keyPrefix = ""): WelcomeLine[] {
  const lines: ParsedLine[] = [];
  const source = contents.slice(0, WELCOME_MAX_CHARS);
  for (const raw of source.split(/\r?\n/)) {
    if (lines.length >= WELCOME_MAX_LINES) break;
    if (raw.trim() === "" || REFERENCE_DEFINITION.test(raw)) continue;
    lines.push(...parseLine(raw));
  }
  return lines.slice(0, WELCOME_MAX_LINES).map((line, index): WelcomeLine => {
    const id = `${keyPrefix}${index}`;
    return {
      ...line,
      id,
      parts: line.parts.map((part, partIndex) => ({ ...part, id: `${id}.${partIndex}` })),
    };
  });
}

/** A host welcome block under one mount's product policy: its lines and what its links run. */
export interface ContributedWelcomeBlock {
  readonly hostId: string;
  readonly extensionId: string;
  /** A key unique among the blocks of one host. */
  readonly key: string;
  readonly lines: readonly WelcomeLine[];
  /** Runs a link's command for the extension that contributed it (rule 13: the window's). */
  readonly run: (command: string) => void;
}

function blockKey(block: ContributedWelcomeBlock): unknown {
  return [block.hostId, block.extensionId, block.key, block.lines];
}

/**
 * The host welcome blocks the window's extensions contributed, resolved under each mount's
 * product policy (`ProductKeyedEntries`, as the navigation entries are).
 */
export class ContributedHostWelcome extends ProductKeyedEntries<ContributedWelcomeBlock> {
  constructor() {
    super(blockKey);
  }
}

export const contributedHostWelcome = new ContributedHostWelcome();
