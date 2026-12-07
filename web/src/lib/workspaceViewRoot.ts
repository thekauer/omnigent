// The per-session view root (`workspace.viewRoot`): a workspace-relative folder the Files and
// Changes views start at and stay inside. Plain text rules, shared by the session store (which
// keeps only valid values), the host API (which refuses the rest) and the built-in views.

/** The longest view root, as set (before trailing slashes are dropped). */
export const MAX_VIEW_ROOT_LENGTH = 1024;

export type ViewRootProblem =
  | "notString"
  | "tooLong"
  | "absolute"
  | "backslash"
  | "control"
  | "emptySegment"
  | "dotSegment"
  | "escapedSeparator";

export type ViewRootCheck =
  | { readonly ok: true; readonly value: string | undefined }
  | { readonly ok: false; readonly problem: ViewRootProblem };

// Format characters, other controls and separators.
const CONTROL_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

/** `part` with its percent-escapes decoded, as a server that decodes again would read it. */
export function decodedPathSegment(part: string): string {
  let current = part;
  for (let round = 0; round < 3 && current.includes("%"); round += 1) {
    let next: string;
    try {
      next = decodeURIComponent(current);
    } catch {
      return current;
    }
    if (next === current) break;
    current = next;
  }
  return current;
}

/**
 * Checks a view root as an extension set it. `""` clears it (value undefined). Otherwise the
 * path is workspace-relative, with no leading `/`, no backslash, no empty or dot segment
 * (`.`, `..`, or an escaped one such as `%2e%2e`) and no escaped separator, at most
 * {@link MAX_VIEW_ROOT_LENGTH} characters. Trailing slashes are dropped.
 */
export function checkViewRoot(value: unknown): ViewRootCheck {
  if (typeof value !== "string") return { ok: false, problem: "notString" };
  if (value === "") return { ok: true, value: undefined };
  if (value.length > MAX_VIEW_ROOT_LENGTH) return { ok: false, problem: "tooLong" };
  if (value.includes("\\")) return { ok: false, problem: "backslash" };
  if (value.startsWith("/")) return { ok: false, problem: "absolute" };
  if (CONTROL_CHARACTERS.test(value)) return { ok: false, problem: "control" };
  const normalized = value.replace(/\/+$/, "");
  for (const part of normalized.split("/")) {
    if (part === "") return { ok: false, problem: "emptySegment" };
    const decoded = decodedPathSegment(part);
    if (part === "." || decoded === "." || decoded === "..") {
      return { ok: false, problem: "dotSegment" };
    }
    if (decoded !== part && /[/\\]/.test(decoded)) {
      return { ok: false, problem: "escapedSeparator" };
    }
  }
  return { ok: true, value: normalized };
}

/** The view root kept for a session: the valid value, else undefined (no view root). */
export function viewRootOf(value: unknown): string | undefined {
  const checked = checkViewRoot(value);
  return checked.ok ? checked.value : undefined;
}

/**
 * Whether a workspace-relative `path` lies under `viewRoot` (strictly inside it). With no view
 * root every path does. In multi-repository mode a path carries its repository as the first
 * segment (`universe/apps/x`), so a root such as `universe/apps` is written that way.
 */
export function isUnderViewRoot(path: string, viewRoot: string | undefined): boolean {
  return viewRoot === undefined || path.startsWith(`${viewRoot}/`);
}
