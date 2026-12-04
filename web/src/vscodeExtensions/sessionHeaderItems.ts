// Window-wide registry of extension-contributed session header items. The chat
// header renders its snapshot; extensions only ever see SessionHeaderItem handles.
import type * as omnigent from "omnigent";

export const SessionHeaderItemAlignment = { Left: 1, Right: 2 } as const;
type Alignment = (typeof SessionHeaderItemAlignment)[keyof typeof SessionHeaderItemAlignment];

export const MAX_HEADER_ITEM_TEXT_LENGTH = 40;
export const MAX_HEADER_ITEM_TOOLTIP_LENGTH = 200;
/** A numeric item's prefix and suffix, each. */
export const MAX_HEADER_NUMBER_AFFIX_LENGTH = 8;

/** A checked, frozen copy of an item's `number`; the header draws it as an animated number. */
export interface SessionHeaderNumberSnapshot {
  /** Finite. */
  readonly value: number;
  /** Allow-listed `Intl.NumberFormat` options, formatted in the host's locale. */
  readonly format: Readonly<omnigent.SessionHeaderNumberFormat> | undefined;
  readonly prefix: string | undefined;
  readonly suffix: string | undefined;
}

/** What the header renders for one visible item. Immutable. */
export interface SessionHeaderItemSnapshot {
  /** Unique across the window; also the React key and the test id suffix. */
  readonly key: string;
  readonly extensionId: string;
  readonly alignment: Alignment;
  readonly priority: number | undefined;
  readonly text: string;
  readonly tooltip: string | undefined;
  /** The text's CSS colour, checked (`var(--token)` for a theme colour); undefined: the host's. */
  readonly color: string | undefined;
  /** When set, drawn as an animated number, with `text` as its label and loading fallback. */
  readonly number: SessionHeaderNumberSnapshot | undefined;
}

/** Turns an item's `color` into checked CSS, or undefined (dropping what it can't take). */
export type HeaderItemColorResolver = (value: unknown) => string | undefined;

/** Collapse to one line and cap the length, counting code points. */
export function boundText(value: unknown, maxLength: number): string {
  const singleLine = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const codePoints = Array.from(singleLine);
  if (codePoints.length <= maxLength) return singleLine;
  return `${codePoints.slice(0, maxLength - 1).join("")}…`;
}

// Each allowed `Intl.NumberFormatOptions` key and the values it takes. Others are dropped;
// a disallowed value drops the whole number (the item shows its text).
const NUMBER_FORMAT_KEYS: Record<
  keyof omnigent.SessionHeaderNumberFormat,
  (value: unknown) => boolean
> = {
  style: (value) => value === "decimal" || value === "currency" || value === "percent",
  currency: (value) => typeof value === "string",
  currencyDisplay: (value) =>
    value === "symbol" || value === "narrowSymbol" || value === "code" || value === "name",
  minimumFractionDigits: (value) => typeof value === "number",
  maximumFractionDigits: (value) => typeof value === "number",
  notation: (value) => value === "standard" || value === "compact",
  compactDisplay: (value) => value === "short" || value === "long",
  signDisplay: (value) =>
    value === "auto" ||
    value === "never" ||
    value === "always" ||
    value === "exceptZero" ||
    value === "negative",
  useGrouping: (value) =>
    typeof value === "boolean" || value === "always" || value === "auto" || value === "min2",
};

/** One line and capped, as `boundText`, but untrimmed: a suffix such as " left" keeps its space. */
function boundAffix(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const codePoints = Array.from(value.replace(/\s+/g, " "));
  if (codePoints.length <= MAX_HEADER_NUMBER_AFFIX_LENGTH) return codePoints.join("") || undefined;
  return `${codePoints.slice(0, MAX_HEADER_NUMBER_AFFIX_LENGTH - 1).join("")}…`;
}

/**
 * An item's `number` as the header can draw it, or undefined (the item shows its text): a
 * finite value, allow-listed format options `Intl.NumberFormat` accepts in the host's locale,
 * and formatted output (with prefix and suffix) within the text cap.
 */
export function checkHeaderNumber(input: unknown): SessionHeaderNumberSnapshot | undefined {
  if (typeof input !== "object" || input === null) return undefined;
  const { value, format, prefix, suffix } = input as Record<string, unknown>;
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  let options: omnigent.SessionHeaderNumberFormat | undefined;
  if (format !== undefined && format !== null) {
    if (typeof format !== "object" || Array.isArray(format)) return undefined;
    const kept: Record<string, unknown> = {};
    for (const [key, accepts] of Object.entries(NUMBER_FORMAT_KEYS)) {
      const option = (format as Record<string, unknown>)[key];
      if (option === undefined) continue;
      if (!accepts(option)) return undefined;
      kept[key] = option;
    }
    options = Object.freeze(kept) as omnigent.SessionHeaderNumberFormat;
  }
  const number: SessionHeaderNumberSnapshot = Object.freeze({
    value,
    format: options,
    prefix: boundAffix(prefix),
    suffix: boundAffix(suffix),
  });
  let formatted: string;
  try {
    // The host's locale, as the rest of the UI formats numbers.
    formatted = new Intl.NumberFormat(undefined, options).format(value);
  } catch {
    // A RangeError (an unknown currency, fraction digits out of range, ...).
    return undefined;
  }
  const length = Array.from(`${number.prefix ?? ""}${formatted}${number.suffix ?? ""}`).length;
  return length > MAX_HEADER_ITEM_TEXT_LENGTH ? undefined : number;
}

function sameFormat(
  a: Readonly<omnigent.SessionHeaderNumberFormat> | undefined,
  b: Readonly<omnigent.SessionHeaderNumberFormat> | undefined,
): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  const keysA = Object.keys(a) as (keyof omnigent.SessionHeaderNumberFormat)[];
  return keysA.length === Object.keys(b).length && keysA.every((key) => a[key] === b[key]);
}

/** Equal by value, so setting the same number again does not republish. */
export function sameHeaderNumber(
  a: SessionHeaderNumberSnapshot | undefined,
  b: SessionHeaderNumberSnapshot | undefined,
): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  return (
    Object.is(a.value, b.value) &&
    a.prefix === b.prefix &&
    a.suffix === b.suffix &&
    sameFormat(a.format, b.format)
  );
}

/**
 * Left-aligned items come first, then right-aligned ones, which sit next to the
 * anchor (the agent info button). Within a group, higher priority is closer to
 * that group's edge, as in the VS Code status bar; ties fall back to the key.
 */
export function compareHeaderItems(
  a: SessionHeaderItemSnapshot,
  b: SessionHeaderItemSnapshot,
): number {
  if (a.alignment !== b.alignment) return a.alignment - b.alignment;
  const priorityA = a.priority ?? 0;
  const priorityB = b.priority ?? 0;
  if (priorityA !== priorityB) {
    return a.alignment === SessionHeaderItemAlignment.Left
      ? priorityB - priorityA
      : priorityA - priorityB;
  }
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

interface ItemState {
  snapshot: SessionHeaderItemSnapshot;
  visible: boolean;
}

const EMPTY: readonly SessionHeaderItemSnapshot[] = Object.freeze([]);

export class SessionHeaderItemRegistry {
  private readonly items = new Map<string, ItemState>();
  private readonly listeners = new Set<() => void>();
  private visibleItems: readonly SessionHeaderItemSnapshot[] = EMPTY;
  private generatedIds = 0;

  /**
   * `keySeparator` joins the extension id and the item's own id into its key (`:`, which no
   * extension id holds, keeps `a` + `b.x` apart from `a.b` + `x`).
   */
  private readonly keySeparator: string;

  constructor(keySeparator = ".") {
    this.keySeparator = keySeparator;
  }

  /** For `useSyncExternalStore`. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Visible items in display order; a stable reference until something changes. */
  readonly getSnapshot = (): readonly SessionHeaderItemSnapshot[] => this.visibleItems;

  create(
    extensionId: string,
    id: string | undefined,
    alignment: number | undefined,
    priority: number | undefined,
    colorOf?: HeaderItemColorResolver,
  ): omnigent.SessionHeaderItem {
    let key = `${extensionId}${this.keySeparator}${id ?? `item${++this.generatedIds}`}`;
    if (this.items.has(key)) {
      console.warn(`[omnigent-extensions] ${extensionId}: duplicate session header item ${key}`);
      let suffix = 2;
      while (this.items.has(`${key}#${suffix}`)) suffix += 1;
      key = `${key}#${suffix}`;
    }
    const state: ItemState = {
      snapshot: {
        key,
        extensionId,
        alignment:
          alignment === SessionHeaderItemAlignment.Right
            ? SessionHeaderItemAlignment.Right
            : SessionHeaderItemAlignment.Left,
        priority: typeof priority === "number" && Number.isFinite(priority) ? priority : undefined,
        text: "",
        tooltip: undefined,
        color: undefined,
        number: undefined,
      },
      visible: false,
    };
    this.items.set(key, state);
    return this.createHandle(state, colorOf);
  }

  private createHandle(
    state: ItemState,
    colorOf: HeaderItemColorResolver | undefined,
  ): omnigent.SessionHeaderItem {
    let disposed = false;
    let color: string | omnigent.ThemeColor | undefined;
    const update = (patch: Partial<SessionHeaderItemSnapshot>, visible = state.visible) => {
      if (disposed) return;
      const changed =
        visible !== state.visible ||
        Object.entries(patch).some(
          ([field, value]) => state.snapshot[field as keyof SessionHeaderItemSnapshot] !== value,
        );
      if (!changed) return;
      const wasVisible = state.visible;
      state.snapshot = { ...state.snapshot, ...patch };
      state.visible = visible;
      if (wasVisible || visible) this.publish();
    };
    const { key, alignment, priority } = state.snapshot;
    return {
      id: key,
      alignment: alignment as omnigent.SessionHeaderItemAlignment,
      priority,
      get text() {
        return state.snapshot.text;
      },
      set text(value: string) {
        update({ text: boundText(value, MAX_HEADER_ITEM_TEXT_LENGTH) });
      },
      get tooltip() {
        return state.snapshot.tooltip;
      },
      set tooltip(value: string | undefined) {
        const tooltip =
          value === undefined || value === null
            ? undefined
            : boundText(value, MAX_HEADER_ITEM_TOOLTIP_LENGTH) || undefined;
        update({ tooltip });
      },
      get color() {
        return color;
      },
      set color(value: string | omnigent.ThemeColor | undefined) {
        color = value ?? undefined;
        update({ color: colorOf && color !== undefined ? colorOf(color) : undefined });
      },
      get number() {
        return state.snapshot.number;
      },
      set number(value: omnigent.SessionHeaderNumber | undefined) {
        const number = checkHeaderNumber(value);
        // Keep the published object when nothing changed (update compares by reference).
        update({
          number: sameHeaderNumber(number, state.snapshot.number) ? state.snapshot.number : number,
        });
      },
      show: () => update({}, true),
      hide: () => update({}, false),
      dispose: () => {
        if (disposed) return;
        const wasVisible = state.visible;
        disposed = true;
        this.items.delete(key);
        if (wasVisible) this.publish();
      },
    };
  }

  private publish(): void {
    const visible = [...this.items.values()]
      // An item with no text would be an empty box; it renders once it has some.
      .filter((item) => item.visible && item.snapshot.text !== "")
      .map((item) => item.snapshot)
      .sort(compareHeaderItems);
    this.visibleItems = visible.length === 0 ? EMPTY : Object.freeze(visible);
    for (const listener of [...this.listeners]) listener();
  }
}

/** The window's registry, shared by the extension host and the chat header. */
export const sessionHeaderItems = new SessionHeaderItemRegistry();
