// `window.showOpenDialog`, as VS Code's but for one file: the host's workspace browser for a
// session (the files the `@` menu lists), drawn by `shell/ExtensionPrompts.tsx`. It resolves the
// absolute path of the file the user picks, or `undefined` when the dialog closes without one.

import { composerPlainText } from "./composerItems";
import { ExtensionPromptRegistry, type PromptRequest } from "./extensionPrompts";

const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
/** The extensions a filter may name: letters and digits, as file name endings. */
const EXTENSION = /^[a-z0-9]{1,16}$/;
export const MAX_DIALOG_TITLE_LENGTH = 200;
export const MAX_FILTER_EXTENSIONS = 20;

/** A dialog as the drawer sees it. */
export interface OpenDialogRequest extends PromptRequest {
  readonly extensionId: string;
  /** The extension's display name, the dialog's heading. */
  readonly extensionName: string;
  readonly sessionId: string;
  readonly title: string | undefined;
  /** The extensions that can be picked (lower case, no dot); undefined lists every file. */
  readonly extensions: readonly string[] | undefined;
}

/** The options a dialog takes, checked. */
export interface OpenDialogOptions {
  readonly sessionId: string;
  readonly title: string | undefined;
  readonly extensions: readonly string[] | undefined;
}

/**
 * The options as the dialog may use them. `sessionId` defaults to the session on screen; a
 * missing or malformed one is reported through `warn` and yields `undefined`. Extensions are
 * lower-cased, a leading dot is dropped, and anything that is not a plain extension is dropped
 * with a warning.
 */
export function openDialogOptions(
  options: unknown,
  activeSessionId: string | undefined,
  warn: (message: string) => void = () => {},
): OpenDialogOptions | undefined {
  const fields = (typeof options === "object" && options !== null ? options : {}) as Record<
    string,
    unknown
  >;
  const sessionId = fields.sessionId === undefined ? activeSessionId : fields.sessionId;
  if (typeof sessionId !== "string" || !SESSION_ID.test(sessionId)) {
    warn("showOpenDialog: no session to browse (pass a valid sessionId or open a session)");
    return undefined;
  }
  const titleText = composerPlainText(fields.title, MAX_DIALOG_TITLE_LENGTH);
  const title = titleText === "" ? undefined : titleText;
  let extensions: string[] | undefined;
  const filters = fields.filters as { extensions?: unknown } | undefined;
  if (filters !== undefined && filters !== null) {
    const list = Array.isArray(filters.extensions) ? filters.extensions : [];
    extensions = [];
    for (const raw of list.slice(0, MAX_FILTER_EXTENSIONS)) {
      const extension = typeof raw === "string" ? raw.trim().replace(/^\./, "").toLowerCase() : "";
      if (EXTENSION.test(extension)) extensions.push(extension);
      else warn(`showOpenDialog: a filter extension is not a file ending; it is ignored`);
    }
    // A filter that names no usable extension is refused, not widened to every file.
    if (extensions.length === 0) {
      warn("showOpenDialog: the filter names no file ending; no dialog is shown");
      return undefined;
    }
  }
  return Object.freeze({ sessionId, title, extensions: extensions && Object.freeze(extensions) });
}

/** Whether a file name ends in one of the extensions (every file when there are none). */
export function matchesExtensions(
  name: string,
  extensions: readonly string[] | undefined,
): boolean {
  if (!extensions) return true;
  const dot = name.lastIndexOf(".");
  return dot > 0 && extensions.includes(name.slice(dot + 1).toLowerCase());
}

/** The window's open file dialog: one at a time, resolving the chosen absolute path. */
export const extensionFileDialogs = new ExtensionPromptRegistry<OpenDialogRequest, string>();
