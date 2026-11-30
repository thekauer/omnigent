// The window's context keys, as VS Code's context key service: set through the
// `setContext` command and read by `when` clauses. One store per window. Keys the
// host keeps (`inputFocus`, `config.*`, `view.*.available`) are written with
// `setHost` and don't count toward the extensions' cap, so a full store never
// stops the host from writing them. An extension writes only keys under its own id
// (menus plan rule 9, unlike VS Code): never a host key, nor another extension's.
import { EventEmitter } from "./base";

export type ContextKeyValue = string | number | boolean | null | readonly (string | number)[];

const KEY_PATTERN = /^[A-Za-z0-9_.:-]{1,128}$/;
const MAX_KEYS = 500;
const MAX_STRING_LENGTH = 1000;

function isContextKeyValue(value: unknown): value is ContextKeyValue {
  if (value === null || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return value.length <= MAX_STRING_LENGTH;
  return (
    Array.isArray(value) &&
    value.length <= 100 &&
    value.every(
      (item) =>
        (typeof item === "string" && item.length <= MAX_STRING_LENGTH) ||
        (typeof item === "number" && Number.isFinite(item)),
    )
  );
}

const RESERVED_NAMESPACE = "omnigent";

/** Keys the host sets, whatever extension id they would fall under. */
const HOST_KEY_PREFIXES = [
  "config.",
  "view.",
  "viewContainer.",
  "viewItem.",
  "workbench.",
  "omnigent.session.",
  "omnigent.serverFeature.",
];

/** Why `extensionId` may not write `key`, if it may not. */
export function contextKeyWriteProblem(
  extensionId: string,
  key: string,
  loadedExtensions: Iterable<string>,
  hostKey: boolean,
): string | undefined {
  const refused = `context key ${JSON.stringify(key)} is not ${extensionId}'s`;
  // Extension ids compare case-insensitively, as the host loads them.
  const id = extensionId.toLowerCase();
  const name = key.toLowerCase();
  if (!name.startsWith(`${id}.`)) {
    return `${refused}: an extension sets only keys under its own id ("${extensionId}.")`;
  }
  const hostNamespace =
    HOST_KEY_PREFIXES.some((prefix) => name.startsWith(prefix)) ||
    // `omnigent.*` is the host's and its built-in extensions' (whose ids are `omnigent.<name>`).
    (name.startsWith(`${RESERVED_NAMESPACE}.`) && !id.startsWith(`${RESERVED_NAMESPACE}.`));
  if (hostKey || hostNamespace) return `${refused}: the host sets it`;
  for (const other of loadedExtensions) {
    const otherId = other.toLowerCase();
    if (otherId.length > id.length && name.startsWith(`${otherId}.`)) {
      return `${refused}: it is under ${other}'s id`;
    }
  }
  return undefined;
}

export class ContextKeyService {
  private changeVersion = 0;
  /** The loaded extensions' ids, for the longest-owner rule; unset, no extension writes. */
  private extensionIds: (() => Iterable<string>) | undefined;
  private readonly values = new Map<string, ContextKeyValue>();
  /** Keys the host wrote; they don't count toward `MAX_KEYS`. */
  private readonly hostKeys = new Set<string>();
  private readonly changeEmitter = new EventEmitter<readonly string[]>();
  /** Fires with the keys that changed. */
  readonly onDidChange = this.changeEmitter.event;

  /** Changes with every write, for React snapshots. */
  getVersion = (): number => this.changeVersion;

  /** Where the loaded extensions' ids come from (the menu registry's); the first one set stays. */
  setExtensionIds(provider: () => Iterable<string>): void {
    this.extensionIds ??= provider;
  }

  get(key: string): ContextKeyValue | undefined {
    return this.values.get(key);
  }

  /**
   * Sets `key` for an extension (`setContext`); `undefined` removes it. Invalid keys or
   * values throw a TypeError, and a new key past the extensions' cap throws.
   */
  set(key: unknown, value: unknown): void {
    this.write(key, value, false);
  }

  /**
   * Sets `key` for `extensionId` (its `setContext`): only a key under its own id that the
   * host doesn't set; any other throws, naming the key, and leaves the store as it was.
   */
  setForExtension(extensionId: string, key: unknown, value: unknown): void {
    if (typeof key !== "string" || !KEY_PATTERN.test(key)) {
      throw new TypeError(`invalid context key ${JSON.stringify(key)}`);
    }
    // Without the loaded extensions the longest-owner rule can't hold: refuse (fail closed).
    const problem =
      this.extensionIds === undefined
        ? `context key ${JSON.stringify(key)}: no extension registry to check its owner`
        : contextKeyWriteProblem(extensionId, key, this.extensionIds(), this.hostKeys.has(key));
    if (problem !== undefined) {
      console.warn(`[omnigent-extensions] ${extensionId}: setContext refused: ${problem}`);
      throw new Error(problem);
    }
    this.write(key, value, false);
  }

  /** Sets a key the host owns, outside the extensions' cap; `undefined` removes it. */
  setHost(key: string, value: ContextKeyValue | undefined): void {
    this.write(key, value, true);
  }

  private write(key: unknown, value: unknown, host: boolean): void {
    if (typeof key !== "string" || !KEY_PATTERN.test(key)) {
      throw new TypeError(`invalid context key ${JSON.stringify(key)}`);
    }
    // A key the host set is the host's: no other write overwrites or deletes it.
    if (!host && this.hostKeys.has(key)) {
      const problem = `context key ${JSON.stringify(key)} is set by the host`;
      console.warn(`[omnigent-extensions] setContext refused: ${problem}`);
      throw new Error(problem);
    }
    if (value === undefined) {
      this.hostKeys.delete(key);
      if (this.values.delete(key)) this.fire(key);
      return;
    }
    if (!isContextKeyValue(value)) {
      throw new TypeError(`context key ${key} needs a string, number, boolean or null value`);
    }
    if (host) {
      this.hostKeys.add(key);
    } else if (!this.values.has(key) && this.values.size - this.hostKeys.size >= MAX_KEYS) {
      throw new Error(`too many context keys (at most ${MAX_KEYS})`);
    }
    const frozen = Array.isArray(value) ? Object.freeze([...value]) : value;
    const previous = this.values.get(key);
    if (previous === frozen || JSON.stringify(previous) === JSON.stringify(frozen)) return;
    this.values.set(key, frozen);
    this.fire(key);
  }

  private fire(key: string): void {
    this.changeVersion += 1;
    this.changeEmitter.fire([key]);
  }

  /** A lookup for `when` clauses, with `overrides` (such as `view`) on top. */
  lookup(overrides: Readonly<Record<string, ContextKeyValue>> = {}): (key: string) => unknown {
    return (key) => (Object.hasOwn(overrides, key) ? overrides[key] : this.values.get(key));
  }
}
