// Menu titles and tooltips as plain text (menus plan, security rule 5): one line, no format
// characters, bidi controls or blank fillers, no `$(icon)` syntax, no markdown; and the
// skeleton that refuses a third party's title made to look like a built-in item's.

/** Format characters (`\p{Cf}`, the bidi controls among them), other bidi marks, and fillers. */
const INVISIBLE =
  /[\p{Cf}\u061C\u115F\u1160\u200E\u200F\u202A-\u202E\u2066-\u2069\u2800\u3164\uFFA0]/gu;
/** VS Code's `$(icon)` label syntax: not drawn as an icon here, so not kept as text either. */
const ICON_SYNTAX = /\$\([A-Za-z0-9~-]+\)/g;
const LINE_BREAKS_AND_SPACE = /\s+/g;

/** `value` as a one-line plain title of at most `max` characters, or undefined when empty. */
export function plainTitle(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value
    .replace(INVISIBLE, "")
    .replace(ICON_SYNTAX, "")
    .replace(LINE_BREAKS_AND_SPACE, " ")
    .trim();
  return text === "" ? undefined : Array.from(text).slice(0, max).join("").trimEnd();
}

/** `value` as plain text (line breaks kept, format characters and bidi controls dropped). */
export function plainText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.replace(INVISIBLE, "").replace(ICON_SYNTAX, "").trim();
  return text === "" ? undefined : Array.from(text).slice(0, max).join("").trimEnd();
}

/**
 * A run of inline text (a piece of a line that continues around a link): format characters, bidi
 * controls and `$(icon)` syntax dropped, runs of spaces and tabs made one space, its spaces at the
 * ends kept, at most `max` characters.
 */
export function plainRun(value: string, max: number): string {
  const text = value
    .replace(INVISIBLE, "")
    .replace(ICON_SYNTAX, "")
    .replace(/[ \t]{2,}/g, " ");
  return Array.from(text).slice(0, max).join("");
}

/**
 * Letters other scripts draw like Latin ones: a hand-kept subset of Unicode's confusables
 * (Cyrillic, Greek, Armenian, Lisu, Devanagari, IPA, small capitals, Cherokee), plus digits and
 * signs read as letters. A title of one script alone is mapped too (`titleSkeleton("օո")`).
 */
const CONFUSABLES: Readonly<Record<string, string>> = Object.freeze({
  "\u0430": "a",
  "\u0431": "b",
  "\u0432": "b",
  "\u0435": "e",
  "\u0451": "e",
  "\u043a": "k",
  "\u043c": "m",
  "\u043d": "h",
  "\u043e": "o",
  "\u0440": "p",
  "\u0441": "c",
  "\u0442": "t",
  "\u0443": "y",
  "\u0445": "x",
  "\u0455": "s",
  "\u0456": "i",
  "\u0457": "i",
  "\u0458": "j",
  "\u0461": "w",
  "\u04bb": "h",
  "\u04cf": "l",
  "\u0501": "d",
  "\u051b": "q",
  "\u051d": "w",
  "\u03b1": "a",
  "\u03b2": "b",
  "\u03b4": "d",
  "\u03b5": "e",
  "\u03b7": "n",
  "\u03b9": "i",
  "\u03ba": "k",
  "\u03bd": "v",
  "\u03bf": "o",
  "\u03c1": "p",
  "\u03c4": "t",
  "\u03c5": "u",
  "\u03c7": "x",
  "\u0585": "o",
  "\u0578": "n",
  "\u057d": "u",
  "\ua4d3": "d",
  "\u0966": "o",
  "\u0261": "g",
  "\u0251": "a",
  "\u026a": "i",
  "\u0131": "i",
  "\u0269": "i",
  "\u0237": "j",
  "\u1d00": "a",
  "\u0299": "b",
  "\u1d04": "c",
  "\u1d05": "d",
  "\u1d07": "e",
  "\ua730": "f",
  "\u0262": "g",
  "\u029c": "h",
  "\u1d0a": "j",
  "\u1d0b": "k",
  "\u029f": "l",
  "\u1d0d": "m",
  "\u0274": "n",
  "\u1d0f": "o",
  "\u1d18": "p",
  "\u0280": "r",
  "\ua731": "s",
  "\u1d1b": "t",
  "\u1d1c": "u",
  "\u1d20": "v",
  "\u1d21": "w",
  "\u028f": "y",
  "\u1d22": "z",
  "\u13aa": "a",
  "\uab7a": "a",
  "\u13f4": "b",
  "\u13df": "c",
  "\uabaf": "c",
  "\u13ac": "e",
  "\uab7c": "e",
  "\u13c0": "g",
  "\uab90": "g",
  "\u13bb": "h",
  "\uab8b": "h",
  "\u13ab": "j",
  "\uab7b": "j",
  "\u13e6": "k",
  "\uabb6": "k",
  "\u13de": "l",
  "\uabae": "l",
  "\u13b7": "m",
  "\uab87": "m",
  "\u13e2": "p",
  "\uabb2": "p",
  "\u13da": "s",
  "\uabaa": "s",
  "\u13a2": "t",
  "\uab72": "t",
  "\u13d9": "v",
  "\uaba9": "v",
  "\u13b3": "w",
  "\uab83": "w",
  "\u13c3": "z",
  "\uab93": "z",
  "\u13a0": "d",
  "\uab70": "d",
  "0": "o",
  "1": "l",
  "|": "l",
  "5": "s",
  $: "s",
  "@": "a",
});

/**
 * The text a reader sees in `title`, for comparing titles: compatibility-normalized, case
 * folded, accents, format characters, punctuation and spaces dropped, and look-alike letters
 * mapped to the Latin ones (`I` and `l` alike, `rn` as `m`, `vv` as `w`).
 */
export function titleSkeleton(title: string): string {
  const normalized = title.normalize("NFKC").replace(INVISIBLE, "");
  let mapped = "";
  for (const character of normalized) {
    const lower = character.toLowerCase();
    mapped += CONFUSABLES[character] ?? CONFUSABLES[lower] ?? lower;
  }
  return mapped
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .replace(/i/g, "l")
    .replace(/rn/g, "m")
    .replace(/vv/g, "w");
}

/** The scripts a spoof's letters come from, checked against Latin (and CJK, which Latin may mix with). */
const SCRIPT_NAMES = [
  "Greek",
  "Cyrillic",
  "Armenian",
  "Hebrew",
  "Arabic",
  "Devanagari",
  "Bengali",
  "Thai",
  "Georgian",
  "Ethiopic",
  "Cherokee",
  "Canadian_Aboriginal",
  "Lisu",
  "Vai",
  "Bamum",
  "Coptic",
  "Glagolitic",
  "Tifinagh",
  "Syriac",
  "Thaana",
  "Nko",
  "Tamil",
  "Gujarati",
  "Gurmukhi",
  "Kannada",
  "Malayalam",
  "Telugu",
  "Sinhala",
  "Khmer",
  "Lao",
  "Myanmar",
  "Mongolian",
].map((name) => [name, new RegExp(`^\\p{Script=${name}}$`, "u")] as const);
const CJK =
  /^(?:\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}|\p{Script=Bopomofo})$/u;

/** The script group of a letter or digit (`undefined` for common and inherited characters). */
function scriptGroupOf(character: string): string | undefined {
  if (/^[\p{Script=Common}\p{Script=Inherited}]$/u.test(character)) return undefined;
  if (!/^[\p{L}\p{N}]$/u.test(character)) return undefined;
  if (/^\p{Script=Latin}$/u.test(character)) return "Latin";
  if (CJK.test(character)) return "CJK";
  return SCRIPT_NAMES.find(([, pattern]) => pattern.test(character))?.[0] ?? "Other";
}

/**
 * Whether a title mixes scripts a reader can't tell apart (Latin with Greek, Cyrillic, Armenian,
 * ...): a spoof's letters. Latin mixes with CJK, as Japanese and Korean titles do.
 */
export function mixesScripts(title: string): boolean {
  const groups = new Set<string>();
  for (const character of title.normalize("NFKC")) {
    const group = scriptGroupOf(character);
    if (group !== undefined) groups.add(group);
  }
  if (groups.has("CJK") && groups.has("Latin")) groups.delete("CJK");
  return groups.size > 1;
}
