// Progress and message notifications for extensions, on the app's toasts.
import { toast } from "sonner";
import { plainTitle } from "@/menus/plainText";

/** One open progress notification. */
export interface ProgressNotification {
  report: (message: string | undefined) => void;
  /** Closes it; with `error`, it turns into an error notification instead. */
  close: (error?: string) => void;
}

/** A toast's kind: VS Code's information, warning and error messages. */
export type ToastKind = "info" | "warning" | "error";

/** Most buttons a toast with items draws (the app's toasts have one action and one cancel). */
export const MAX_TOAST_ITEMS = 2;

/** The most characters of a toast button's title (menus plan rule 11: as a menu title). */
export const MAX_TOAST_ITEM = 80;

/**
 * The button titles of a toast: plain one-line text, at most {@link MAX_TOAST_ITEM} characters
 * each. Anything else (a non-string, an empty title, too many items) is refused with a TypeError,
 * so an extension never gets a toast that quietly drops its choices.
 */
export function toastItems(name: string, items: readonly unknown[]): string[] {
  if (items.length > MAX_TOAST_ITEMS) {
    throw new TypeError(`${name} takes at most ${MAX_TOAST_ITEMS} items`);
  }
  return items.map((item) => {
    const title = typeof item === "string" ? plainTitle(item, MAX_TOAST_ITEM) : undefined;
    if (title === undefined) throw new TypeError(`${name}: an item must be a non-empty string`);
    return title;
  });
}

export interface Notifications {
  openProgress: (title: string) => ProgressNotification;
  info: (message: string) => void;
  warning: (message: string) => void;
  error: (message: string) => void;
  /**
   * A toast of `kind` with buttons for `items` (plain titles, at most {@link MAX_TOAST_ITEMS}).
   * Resolves to the chosen item, or undefined when the toast is dismissed or times out.
   */
  choose: (
    kind: ToastKind,
    message: string,
    items: readonly string[],
  ) => Promise<string | undefined>;
}

const ERROR_DURATION_MS = 12_000;

/** The most characters of an extension's toast text (menus plan rule 11, in full in MN12). */
export const MAX_TOAST_TEXT = 500;

/** Extension text capped to {@link MAX_TOAST_TEXT} characters, with an ellipsis when cut. */
export function capToastText(text: string): string {
  const characters = Array.from(text);
  return characters.length <= MAX_TOAST_TEXT
    ? text
    : `${characters.slice(0, MAX_TOAST_TEXT).join("")}…`;
}

/** Notifications through the app's sonner toasts. */
export const toastNotifications: Notifications = {
  openProgress(rawTitle) {
    const title = capToastText(rawTitle);
    const id = toast.loading(title);
    let closed = false;
    return {
      report(message) {
        if (!closed) {
          toast.loading(title, { id, description: message && capToastText(message) });
        }
      },
      close(error) {
        if (closed) return;
        closed = true;
        if (error === undefined) toast.dismiss(id);
        else
          toast.error(title, {
            id,
            description: capToastText(error),
            duration: ERROR_DURATION_MS,
          });
      },
    };
  },
  info(message) {
    toast.success(capToastText(message));
  },
  warning(message) {
    toast.warning(capToastText(message), { duration: ERROR_DURATION_MS });
  },
  error(message) {
    toast.error(capToastText(message), { duration: ERROR_DURATION_MS });
  },
  choose(kind, message, items) {
    return new Promise<string | undefined>((resolve) => {
      // The first answer wins: a button click also dismisses the toast.
      let answered = false;
      const answer = (item: string | undefined) => {
        if (answered) return;
        answered = true;
        resolve(item);
      };
      const [first, second] = items;
      const options = {
        duration: kind === "info" ? undefined : ERROR_DURATION_MS,
        action: first === undefined ? undefined : { label: first, onClick: () => answer(first) },
        cancel: second === undefined ? undefined : { label: second, onClick: () => answer(second) },
        onDismiss: () => answer(undefined),
        onAutoClose: () => answer(undefined),
      };
      const text = capToastText(message);
      if (kind === "info") toast.success(text, options);
      else if (kind === "warning") toast.warning(text, options);
      else toast.error(text, options);
    });
  },
};

export interface ProgressReport {
  message?: string;
  increment?: number;
}

/** The `progress` a `withProgress` task gets: the last reported message is shown. */
export interface ProgressReporter {
  report: (value: ProgressReport) => void;
}

export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  return typeof error === "string" ? error : "Something went wrong.";
}

/**
 * Shows `title` while `task` runs, with each reported message. When the task
 * fails, the notification shows its error, and the promise rejects with it.
 */
export async function runWithProgress<T>(
  notifications: Notifications,
  title: string,
  task: (progress: ProgressReporter) => T | Promise<T>,
  onOpen?: (progress: ProgressReporter) => () => void,
): Promise<T> {
  const notification = notifications.openProgress(title);
  const progress: ProgressReporter = Object.freeze({
    report(value: ProgressReport) {
      if (typeof value?.message === "string") notification.report(value.message);
    },
  });
  const onClose = onOpen?.(progress);
  try {
    const result = await task(progress);
    notification.close();
    return result;
  } catch (error) {
    notification.close(errorText(error));
    throw error;
  } finally {
    onClose?.();
  }
}
