// Contributed keybindings, as VS Code's keybinding service: one capture listener
// on the window runs the command of the first binding whose key and `when`
// clause match, so a binding also works from editors and terminals. While focus
// is in a text field (`inputFocus`), only Ctrl or Cmd chords run, so typing,
// including Option and AltGr characters, reaches the field. On macOS only Cmd
// chords run there: Control-letter keys are Cocoa's text editing (⌃A, ⌃E, ⌃K...).
// An embedded app shares the window with its host page, so it scopes the listener
// to its own roots: keys pressed elsewhere on the page are the host's.
import { isMacPlatform, isTextEntry } from "@/lib/hotkeys";
import { canonicalKeyChord } from "./appKeyChords";
import type { ContextKeyService } from "./contextKeys";
import type { KeybindingContribution } from "./contributions";

/** Context key set while keyboard focus is in a field that takes typed text. */
export const INPUT_FOCUS_CONTEXT_KEY = "inputFocus";

/** The class of an embedded app's scope root, the outer element of each mounted OmnigentApp. */
export const APP_ROOT_CLASS = "omnigent-app";

/**
 * Where key presses dispatch bindings. `window`: anywhere in the page, as the
 * standalone app owns the page. `appRoot`: only from inside a mounted app root
 * (`.omnigent-app`), so an embed leaves the host page's own keys, including
 * those pressed with focus on its fields or on the body, alone.
 */
export type KeybindingScope = "window" | "appRoot";

export interface KeybindingServiceOptions {
  contextKeys: ContextKeyService;
  executeCommand: (command: string) => Promise<unknown>;
  /** Runs a binding's command for the extension that contributed it; `executeCommand` if unset. */
  executeCommandFor?: (command: string, extensionId: string) => Promise<unknown>;
  /**
   * The command a binding runs now (the product's replacement), or none: the key passes on. The
   * binding's own command when unset.
   */
  route?: (command: string) => string | undefined;
  logError: (message: string, error?: unknown) => void;
  isMac?: boolean;
  target?: Pick<Window, "addEventListener" | "removeEventListener">;
  /** `window` by default. */
  scope?: KeybindingScope;
  /** Whether a command's `enablement` holds now: a disabled command's binding passes the key on. */
  isEnabled?: (command: string) => boolean;
}

type KeyEventLike = Pick<
  KeyboardEvent,
  "code" | "ctrlKey" | "shiftKey" | "altKey" | "metaKey" | "repeat" | "isComposing"
> &
  Partial<Pick<KeyboardEvent, "getModifierState">>;

/**
 * The chord of a key event in keybinding terms (`ctrl+shift+f`), from its physical key.
 * Off macOS, AltGr reports as Ctrl+Alt but types a character, so it is no chord.
 */
export function chordOfEvent(event: KeyEventLike, mac = false): string | undefined {
  const { code } = event;
  if (!mac && event.getModifierState?.("AltGraph")) return undefined;
  let key: string | undefined;
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3).toLowerCase();
  else if (/^Digit[0-9]$/.test(code)) key = code.slice(5);
  else if (/^F(?:[1-9]|1[0-2])$/.test(code)) key = code.toLowerCase();
  if (key === undefined) return undefined;
  const modifiers = [
    event.ctrlKey ? "ctrl" : "",
    event.shiftKey ? "shift" : "",
    event.altKey ? "alt" : "",
    event.metaKey ? "cmd" : "",
  ].filter(Boolean);
  return [...modifiers, key].join("+");
}

/**
 * Whether a chord may run while a text field has focus: it holds Cmd, or off macOS
 * Ctrl, which typing never does. On macOS Control-letter keys edit text.
 */
function passesTextField(chord: string, mac: boolean): boolean {
  return chord.includes("cmd+") || (!mac && chord.startsWith("ctrl+"));
}

/** Whether an event's path runs through a mounted app root. */
export function isInAppRoot(event: Pick<Event, "composedPath">): boolean {
  return event
    .composedPath()
    .some(
      (node) =>
        typeof Element !== "undefined" &&
        node instanceof Element &&
        node.classList.contains(APP_ROOT_CLASS) &&
        node.isConnected,
    );
}

function takesText(element: unknown): boolean {
  return (
    typeof HTMLElement !== "undefined" && element instanceof HTMLElement && isTextEntry(element)
  );
}

interface Binding {
  readonly extensionId: string;
  readonly command: string;
  readonly chord: string;
  /** The chord on macOS. */
  readonly macChord: string;
  readonly when: KeybindingContribution["when"];
}

export class KeybindingService {
  private readonly options: KeybindingServiceOptions;
  private readonly bindings: Binding[] = [];
  private readonly target: Pick<Window, "addEventListener" | "removeEventListener"> | undefined;
  private listening = false;

  constructor(options: KeybindingServiceOptions) {
    this.options = options;
    this.target = options.target ?? (typeof window === "undefined" ? undefined : window);
  }

  /** Whether the event happened where this service dispatches. */
  private inScope(event: Event): boolean {
    return (this.options.scope ?? "window") === "window" || isInAppRoot(event);
  }

  /**
   * Keeps `inputFocus` in step with focus: set while a text field has it. Scoped
   * to the app roots, a field of the host page is not the app's input focus.
   */
  private readonly onFocusIn = (event: FocusEvent): void => {
    this.setInputFocus(this.inScope(event) && takesText(event.target));
  };

  private readonly onFocusOut = (event: FocusEvent): void => {
    // Focus moving to another field inside the scope sets it again on its focusin.
    this.setInputFocus(
      (this.options.scope ?? "window") === "window" && takesText(event.relatedTarget),
    );
  };

  /** A host key, outside the extensions' cap; an error is logged, never thrown into the page. */
  private setInputFocus(focused: boolean): void {
    try {
      this.options.contextKeys.setHost(INPUT_FOCUS_CONTEXT_KEY, focused ? true : undefined);
    } catch (error) {
      this.options.logError(`could not set ${INPUT_FOCUS_CONTEXT_KEY}`, error);
    }
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    try {
      this.handleKeyDown(event);
    } catch (error) {
      this.options.logError("keybinding dispatch failed", error);
    }
  };

  private handleKeyDown(event: KeyboardEvent): void {
    if (event.repeat || event.isComposing) return;
    if (!this.inScope(event)) return;
    const mac = this.options.isMac ?? isMacPlatform();
    const chord = chordOfEvent(event, mac);
    if (chord === undefined) return;
    // The event's own target decides, so a stale or extension-set key can't let typing through.
    const inputFocus = takesText(event.target);
    this.setInputFocus(inputFocus);
    if (inputFocus && !passesTextField(chord, mac)) return;
    const lookup = this.options.contextKeys.lookup();
    const binding = this.bindings.find(
      (candidate) =>
        (mac ? candidate.macChord : candidate.chord) === chord &&
        (!candidate.when || candidate.when.evaluate(lookup)),
    );
    if (!binding) return;
    const command = this.options.route ? this.options.route(binding.command) : binding.command;
    if (command === undefined) return;
    if (this.options.isEnabled && !this.options.isEnabled(command)) return;
    event.preventDefault();
    event.stopPropagation();
    let running: Promise<unknown>;
    try {
      running = this.options.executeCommandFor
        ? this.options.executeCommandFor(command, binding.extensionId)
        : this.options.executeCommand(command);
    } catch (error) {
      running = Promise.reject(error);
    }
    running.catch((error: unknown) => {
      this.options.logError(`${binding.extensionId}: keybinding ${binding.command} failed`, error);
    });
  }

  /**
   * The chord for this OS of the first binding of `command` whose `when` holds and that a key
   * press would dispatch to (no earlier binding of the same chord holds): a menu's label.
   */
  primaryChord(
    command: string,
    lookup: (key: string) => unknown,
    mac: boolean,
  ): string | undefined {
    const holds = (candidate: Binding) => !candidate.when || candidate.when.evaluate(lookup);
    const chordOf = (candidate: Binding) => (mac ? candidate.macChord : candidate.chord);
    for (const binding of this.bindings) {
      if (binding.command !== command || !holds(binding)) continue;
      const chord = chordOf(binding);
      if (chord === undefined) continue;
      const dispatched = this.bindings.find(
        (candidate) => chordOf(candidate) === chord && holds(candidate),
      );
      if (dispatched === binding) return chord;
    }
    return undefined;
  }

  /** Adds an extension's keybindings; returns their removal. */
  add(extensionId: string, contributions: readonly KeybindingContribution[]): () => void {
    const added = contributions.map((contribution) => ({
      extensionId,
      command: contribution.command,
      chord: canonicalKeyChord(contribution.key),
      macChord: canonicalKeyChord(contribution.mac ?? contribution.key),
      when: contribution.when,
    }));
    this.bindings.push(...added);
    if (added.length > 0 && !this.listening && this.target) {
      this.listening = true;
      this.target.addEventListener("keydown", this.onKeyDown, true);
      this.target.addEventListener("focusin", this.onFocusIn as EventListener, true);
      this.target.addEventListener("focusout", this.onFocusOut as EventListener, true);
    }
    return () => {
      for (const binding of added) {
        const index = this.bindings.indexOf(binding);
        if (index >= 0) this.bindings.splice(index, 1);
      }
    };
  }

  dispose(): void {
    this.bindings.length = 0;
    if (this.listening) {
      this.target?.removeEventListener("keydown", this.onKeyDown, true);
      this.target?.removeEventListener("focusin", this.onFocusIn as EventListener, true);
      this.target?.removeEventListener("focusout", this.onFocusOut as EventListener, true);
    }
    this.listening = false;
  }
}
