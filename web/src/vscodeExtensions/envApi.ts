// `omnigent.env`, as `vscode.env`: today only `openExternal`, which opens an http(s) link
// outside the app for an extension. It follows the host's link rules (the in-app browser when
// the user opted in, else a new tab without an opener) and only runs for a user gesture, so an
// extension cannot open windows on its own.
import { isNativeShell } from "@/lib/nativeBridge";
import { maybeOpenLinkInApp } from "@/lib/openLinkInApp";

/** The longest link `openExternal` opens. */
export const MAX_EXTERNAL_URI = 2048;
/** At most this many links open per extension in {@link OPEN_WINDOW_MS}. */
export const MAX_OPENS_PER_WINDOW = 3;
export const OPEN_WINDOW_MS = 5_000;

/**
 * Why `openExternal` refuses `uri`, or undefined when it may open: an absolute http(s) URL of
 * at most {@link MAX_EXTERNAL_URI} characters, with no user info and no control or space
 * characters.
 */
export function externalUriProblem(uri: unknown): string | undefined {
  if (typeof uri !== "string" || uri === "") return "not a string";
  if (uri.length > MAX_EXTERNAL_URI) return `longer than ${MAX_EXTERNAL_URI} characters`;
  // eslint-disable-next-line no-control-regex -- refusing control characters is the point
  if (/[\u0000- \u007f-\u009f]/.test(uri)) return "has spaces or control characters";
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return "not an absolute URL";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "not an http or https URL";
  if (url.username !== "" || url.password !== "") return "has user info";
  return undefined;
}

export interface EnvApiDeps {
  /** The session whose links the in-app browser opens (the one on screen). */
  activeSessionId: () => string | undefined;
  /** Whether a user gesture is being handled (the page's transient activation). */
  hasUserGesture?: () => boolean;
  /** Opens `href` outside the app; true when something opened. */
  open?: (href: string, conversationId: string | undefined) => boolean;
  warn?: (message: string) => void;
  now?: () => number;
}

/**
 * The page's transient user activation: a click, a key or a menu pick in the last few seconds
 * (about 5 in Chrome), anywhere on the page. So a link opens only shortly after the user did
 * something, and {@link MAX_OPENS_PER_WINDOW} bounds how many.
 */
export function pageHasUserGesture(): boolean {
  const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } })
    .userActivation;
  return activation?.isActive === true;
}

/**
 * Opens `href` as the host opens an external link: in the in-app browser when the user opted
 * in (desktop app), through the desktop shell's window-open policy there otherwise, and in a
 * new tab without an opener or referrer on the web. Unlike a link click, a refused popup never
 * navigates the app itself.
 */
export function openExternalLink(href: string, conversationId: string | undefined): boolean {
  if (isNativeShell()) {
    if (maybeOpenLinkInApp(conversationId, href)) return true;
    // The shell's window-open handler sends it to the system browser.
    window.open(href, "_blank", "noopener,noreferrer");
    return true;
  }
  const popup = window.open("about:blank", "_blank");
  if (!popup) return false;
  popup.opener = null;
  const link = popup.document.createElement("a");
  link.href = href;
  link.target = "_self";
  link.rel = "noopener noreferrer";
  link.click();
  return true;
}

/** The `env` namespace for one extension. */
export function createEnvApi(extensionId: string, deps: EnvApiDeps, isDisposed: () => boolean) {
  const hasUserGesture = deps.hasUserGesture ?? pageHasUserGesture;
  const open = deps.open ?? openExternalLink;
  const warn = deps.warn ?? ((message: string) => console.warn(message));
  const now = deps.now ?? Date.now;
  const opened: number[] = [];
  return Object.freeze({
    openExternal(uri: unknown): Promise<boolean> {
      if (isDisposed()) {
        warn(`[omnigent-extensions] ${extensionId}: env.openExternal after deactivation; ignored`);
        return Promise.resolve(false);
      }
      const problem = externalUriProblem(uri);
      if (problem !== undefined) {
        warn(`[omnigent-extensions] ${extensionId}: env.openExternal refused a link (${problem})`);
        return Promise.resolve(false);
      }
      if (!hasUserGesture()) {
        warn(
          `[omnigent-extensions] ${extensionId}: env.openExternal refused outside a user gesture`,
        );
        return Promise.resolve(false);
      }
      const at = now();
      while (opened.length && at - opened[0] >= OPEN_WINDOW_MS) opened.shift();
      if (opened.length >= MAX_OPENS_PER_WINDOW) {
        warn(
          `[omnigent-extensions] ${extensionId}: env.openExternal refused, ${MAX_OPENS_PER_WINDOW} links opened in the last ${OPEN_WINDOW_MS / 1000} seconds`,
        );
        return Promise.resolve(false);
      }
      const href = new URL(uri as string).href;
      try {
        const done = open(href, deps.activeSessionId());
        if (done) opened.push(at);
        return Promise.resolve(done);
      } catch (error) {
        warn(`[omnigent-extensions] ${extensionId}: env.openExternal failed: ${String(error)}`);
        return Promise.resolve(false);
      }
    },
  });
}
