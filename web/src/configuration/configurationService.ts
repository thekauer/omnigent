// The configuration service (layout plan L1), VS Code's `IConfigurationService` over the
// settings document: a setting's value is, from low to high, its registered default (or a
// `configurationDefaults` override), the product's default, the user's settings JSON, the
// window's memory, and the product's lock. Values the setting's schema doesn't take are left
// out (the editor marks them), so a wrong value never applies. The theme service reads its
// own keys from the same document and checks them itself.

import type { ConfigurationContributions } from "./configurationContributions";
import {
  ConfigurationRegistry,
  type ConfigurationScope,
  type RegisteredConfigurationProperty,
} from "./configurationRegistry";
import { escapeMarkdown } from "./markdownText";
import { SET_BY_PRODUCT } from "./settingsDocument";
import { type SettingsSchemaNode, valueProblem } from "./settingsSchema";
import { type SettingsStore, settingsStore, SettingsWriteError } from "./settingsStore";

/** Where a write goes, as VS Code's `ConfigurationTarget`. */
export type ConfigurationTarget = "user" | "memory";

/** A setting's value per layer, as VS Code's `inspect`. */
export interface ConfigurationInspection {
  readonly key: string;
  readonly defaultValue: unknown;
  /** The extensions whose `configurationDefaults` set the default (none: the schema's). */
  readonly defaultSources: readonly string[];
  readonly policyDefaultValue?: unknown;
  readonly userValue?: unknown;
  readonly memoryValue?: unknown;
  readonly lockedValue?: unknown;
  /** The value that applies. */
  readonly value: unknown;
}

export interface ConfigurationChangeEvent {
  readonly affectedKeys: readonly string[];
  /** Whether `section` (`omnigent.files` or `omnigent.files.sortOrder`) changed. */
  readonly affectsConfiguration: (section: string) => boolean;
}

/**
 * A locked value that couldn't be read (a product's, from a source that couldn't carry it): the
 * key stays locked, to its default.
 */
export const INVALID_LOCKED_VALUE: unknown = Object.freeze({ invalidLockedValue: true });

/** A product's settings (layout plan L8 fills it from the three product sources). */
export interface ConfigurationPolicy {
  /** Defaults over the registered ones: what a first run and a reset get. */
  readonly defaults?: Readonly<Record<string, unknown>>;
  /** Applied last and refused on write ("Set by product"). */
  readonly locked?: Readonly<Record<string, unknown>>;
  /**
   * Refuses a write the locks of part of a value forbid (a theme's locked option or token
   * inside an object setting): the reason, or undefined to allow it.
   */
  readonly writeProblem?: (key: string, value: unknown) => string | undefined;
}

/** Fields of a registered setting the editor's schema leaves out. */
const REGISTRY_ONLY_FIELDS: ReadonlySet<string> = new Set([
  "scope",
  "order",
  "deprecationMessage",
  "defaultOverridable",
  "mergeDefaultOverrides",
]);

/** `text` as one code span, fenced longer than any backtick run it holds. */
export function codeSpan(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  const pad = longest > 0 || text.startsWith(" ") || text.endsWith(" ") ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

/** Whether a changed `key` falls under `section`. */
export function affectsSection(keys: readonly string[], section: string): boolean {
  return keys.some(
    (key) => key === section || key.startsWith(`${section}.`) || section.startsWith(`${key}.`),
  );
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

function freezeDeep<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

/** A frozen copy of plain JSON data, so a caller can't change what others read. */
function copyOf<T>(value: T): T {
  if (typeof value !== "object" || value === null) return value;
  return freezeDeep(JSON.parse(JSON.stringify(value)) as T);
}

export class ConfigurationService {
  readonly registry: ConfigurationRegistry;
  private readonly store: SettingsStore;
  private readonly memory = new Map<string, unknown>();
  private readonly policies = new Map<string, ConfigurationPolicy>();
  /** The extensions that added their configuration, and which of them are built-in. */
  private readonly extensionIds = new Set<string>();
  private readonly builtInOwners = new Set<string>();
  private readonly listeners = new Set<(event: ConfigurationChangeEvent) => void>();
  private readonly schemaListeners = new Set<() => void>();
  private snapshot: Map<string, unknown> | null = null;
  private version = 0;
  /** What the editor's schema adds to a key from outside the registry (ids to complete). */
  private readonly schemaAugmentations = new Map<
    string,
    Set<(schema: SettingsSchemaNode) => SettingsSchemaNode>
  >();

  constructor(
    registry: ConfigurationRegistry = new ConfigurationRegistry(),
    store: SettingsStore = settingsStore,
  ) {
    this.registry = registry;
    this.store = store;
    registry.onDidChange(() => {
      this.changed();
      this.schemaChanged();
    });
    store.subscribe(() => this.changed());
  }

  /** Bumped on each change of the registry, the policy or a value. */
  getVersion(): number {
    return this.version + this.registry.getVersion();
  }

  // --- reading ---------------------------------------------------------------------

  private userValues(): Readonly<Record<string, unknown>> {
    return this.store.read().values;
  }

  /** The user's value for `key`, when the setting's schema takes it. */
  private userValue(key: string): unknown {
    const values = this.userValues();
    if (!Object.hasOwn(values, key)) return undefined;
    return this.accepted(key, values[key]);
  }

  /** `value`, or undefined when the registered setting `key` doesn't take it. */
  private accepted(key: string, value: unknown): unknown {
    const property = this.registry.getProperty(key);
    if (property && valueProblem(property.schema, value) !== undefined) return undefined;
    return value;
  }

  private policyValue(kind: "defaults" | "locked", key: string): unknown {
    let found: unknown;
    for (const policy of this.policies.values()) {
      const values = policy[kind];
      if (values && Object.hasOwn(values, key) && values[key] !== INVALID_LOCKED_VALUE) {
        const value = this.accepted(key, values[key]);
        if (value !== undefined) found = value;
      }
    }
    return found;
  }

  /** Whether some policy locks `key`, whether or not its value fits the schema. */
  private lockPresent(key: string): boolean {
    return [...this.policies.values()].some(
      (policy) => policy.locked !== undefined && Object.hasOwn(policy.locked, key),
    );
  }

  private readonly warnedLocks = new Set<string>();

  /** A lock whose value the schema doesn't take: the default applies, and writes stay refused. */
  private warnInvalidLock(key: string): void {
    if (this.warnedLocks.has(key)) return;
    this.warnedLocks.add(key);
    console.warn(
      `[configuration] the product's locked value for ${key} doesn't fit its schema; the default applies`,
    );
  }

  /** The value that applies for `key`, or undefined for a key nothing sets. */
  getValue<T = unknown>(key: string): T | undefined {
    return this.inspect(key).value as T | undefined;
  }

  inspect(key: string): ConfigurationInspection {
    const { value: defaultValue, sources: defaultSources } = this.registry.inspectDefault(key);
    const policyDefaultValue = this.policyValue("defaults", key);
    const userValue = this.userValue(key);
    const memoryValue = this.memory.get(key);
    const lockedValue = this.policyValue("locked", key);
    const locked = lockedValue !== undefined || this.lockPresent(key);
    if (locked && lockedValue === undefined) this.warnInvalidLock(key);
    const value = locked
      ? (lockedValue ?? policyDefaultValue ?? defaultValue)
      : (memoryValue ?? userValue ?? policyDefaultValue ?? defaultValue);
    return Object.freeze({
      key,
      defaultValue: copyOf(defaultValue),
      defaultSources: Object.freeze([...defaultSources]),
      ...(policyDefaultValue === undefined
        ? {}
        : { policyDefaultValue: copyOf(policyDefaultValue) }),
      ...(userValue === undefined ? {} : { userValue: copyOf(userValue) }),
      ...(memoryValue === undefined ? {} : { memoryValue: copyOf(memoryValue) }),
      ...(lockedValue === undefined ? {} : { lockedValue: copyOf(lockedValue) }),
      value: copyOf(value),
    });
  }

  /** Whether the user's settings JSON has `key`, whether or not its schema takes the value. */
  hasUserEntry(key: string): boolean {
    return Object.hasOwn(this.userValues(), key);
  }

  /** Whether `key` is a registered setting. */
  has(key: string): boolean {
    return this.registry.getProperty(key) !== undefined;
  }

  /** Every key that is registered or set by the user. */
  keys(): string[] {
    return [
      ...new Set([
        ...this.registry.getProperties().map((property) => property.key),
        ...Object.keys(this.userValues()),
      ]),
    ];
  }

  /** Whether the product locks `key` (even with a value its schema doesn't take). */
  isLocked(key: string): boolean {
    return this.lockPresent(key);
  }

  // --- writing ---------------------------------------------------------------------

  /** Why `value` can't be written to `key`, or undefined (undefined clears it). */
  writeProblem(
    key: string,
    value: unknown,
    target: ConfigurationTarget = "user",
  ): string | undefined {
    if (this.isLocked(key)) return `${key}: ${SET_BY_PRODUCT}`;
    // VS Code's `application` scope: only the user's settings, not one window's memory.
    if (target === "memory" && this.scopeOf(key) === "application") {
      return `${key} is an application setting: it can only be set in the settings JSON`;
    }
    for (const policy of this.policies.values()) {
      const problem = policy.writeProblem?.(key, value);
      if (problem) return `${key}: ${problem}`;
    }
    const property = this.registry.getProperty(key);
    if (value !== undefined && property) {
      const problem = valueProblem(property.schema, value);
      if (problem) return `invalid value for ${key}: ${problem}`;
    }
    if (target === "user") return this.store.writeBlocked() ?? undefined;
    return undefined;
  }

  /**
   * Writes `value` (undefined: removes it) for `key` to the user's settings JSON, in place
   * with its comments kept, or to the window's memory. Throws {@link SettingsWriteError} when
   * the key is locked, the value doesn't fit its schema, or the document doesn't parse.
   */
  update(key: string, value: unknown, target: ConfigurationTarget = "user"): void {
    const problem = this.writeProblem(key, value, target);
    if (problem) throw new SettingsWriteError(problem);
    if (target === "memory") {
      if (value === undefined) this.memory.delete(key);
      else this.memory.set(key, copyOf(value));
      this.changed();
      return;
    }
    const memoryValue = this.memory.get(key);
    const hadMemory = this.memory.delete(key);
    try {
      this.store.edit([[[key], value === undefined ? undefined : copyOf(value)]], this);
    } catch (error) {
      // Refused: the window keeps what it had.
      if (hadMemory) this.memory.set(key, memoryValue);
      throw error;
    }
  }

  /**
   * Writes several keys to the user's settings JSON in one edit: all of them, or (throwing
   * {@link SettingsWriteError}) none, when any is refused. Returns whether storage kept the
   * document (false: the browser refused it, and the values are not kept).
   */
  updateUserValues(entries: readonly (readonly [string, unknown])[]): boolean {
    return this.updateUserPaths(entries.map(([key, value]) => [[key], value]));
  }

  /**
   * Like {@link updateUserValues}, but each write sets the value at a path under a key (`[key,
   * ...path]`), so the text's other members, and its comments, stay as they are. A write's new
   * whole value is checked against the key's schema.
   */
  updateUserPaths(writes: readonly (readonly [readonly string[], unknown])[]): boolean {
    if (writes.length === 0) return true;
    for (const [[key, ...path], value] of writes) {
      const whole = withValueAt(this.inspect(key).userValue, path, value);
      const problem = this.writeProblem(key, whole, "user");
      if (problem) throw new SettingsWriteError(problem);
    }
    const memory = new Map<string, unknown>();
    for (const [[key]] of writes) {
      if (this.memory.has(key)) memory.set(key, this.memory.get(key));
      this.memory.delete(key);
    }
    try {
      return this.store.edit(
        writes.map(([path, value]) => [path, value === undefined ? undefined : copyOf(value)]),
        this,
      );
    } catch (error) {
      for (const [key, value] of memory) this.memory.set(key, value);
      throw error;
    }
  }

  /**
   * Adds to the editor's schema of `key` (the registered schema stays what values are checked
   * with): `augment` gets the schema and returns it with more, such as the ids to complete.
   * `subscribe` tells when what it adds changed. Returns the removal.
   */
  augmentSchema(
    key: string,
    augment: (schema: SettingsSchemaNode) => SettingsSchemaNode,
    subscribe?: (listener: () => void) => () => void,
  ): () => void {
    const augmentations = this.schemaAugmentations.get(key) ?? new Set();
    augmentations.add(augment);
    this.schemaAugmentations.set(key, augmentations);
    const refresh = () => {
      this.version += 1;
      this.schemaChanged();
    };
    const unsubscribe = subscribe?.(refresh);
    refresh();
    return () => {
      unsubscribe?.();
      augmentations.delete(augment);
      if (augmentations.size === 0) this.schemaAugmentations.delete(key);
      refresh();
    };
  }

  /**
   * Registers an extension's `contributes.configuration` and `configurationDefaults`; returns
   * their removal. A default the setting doesn't take, or may not be given, is a warning
   * (checked again once the setting registers).
   */
  addExtension(
    extensionId: string,
    contributions: ConfigurationContributions,
    log: Pick<Console, "warn"> = console,
    { builtIn = false }: { builtIn?: boolean } = {},
  ): () => void {
    // A key belongs to the longest loaded extension id it starts with: `acme.tools` can't
    // take `acme.tools.extra.key` from a loaded `acme.tools.extra`, which takes it back.
    this.extensionIds.add(extensionId);
    for (const property of this.registry.getProperties()) {
      const owner = property.owner;
      if (
        owner !== extensionId &&
        !this.builtInOwners.has(owner) &&
        extensionId.startsWith(`${owner}.`) &&
        property.key.startsWith(`${extensionId}.`)
      ) {
        log.warn(
          `[configuration] ${owner}: ${property.key} belongs to ${extensionId}; dropping it`,
        );
        this.registry.unregisterKey(property.key);
      }
    }
    if (builtIn) this.builtInOwners.add(extensionId);
    const nodes = contributions.nodes.map((node) => {
      if (builtIn) return node;
      const properties = Object.fromEntries(
        Object.entries(node.properties).filter(([key]) => {
          const longer = [...this.extensionIds].find(
            (other) =>
              other !== extensionId &&
              other.startsWith(`${extensionId}.`) &&
              key.startsWith(`${other}.`),
          );
          if (longer) {
            log.warn(`[configuration] ${extensionId}: ${key} belongs to ${longer}; ignoring it`);
          }
          return longer === undefined;
        }),
      );
      return { ...node, properties };
    });
    const removals = nodes.map((node) => this.registry.registerConfiguration(node));
    const defaults = contributions.defaults;
    if (Object.keys(defaults).length > 0) {
      for (const [key, value] of Object.entries(defaults)) {
        const problem = this.registry.defaultOverrideProblem(key, value);
        if (problem) {
          log.warn(`[configuration] ${extensionId}: configurationDefaults ${key}: ${problem}`);
        }
      }
      removals.push(
        this.registry.registerDefaultConfigurations(extensionId, defaults, { trusted: builtIn }),
      );
    }
    return () => {
      this.extensionIds.delete(extensionId);
      this.builtInOwners.delete(extensionId);
      for (const remove of removals.reverse()) remove();
    };
  }

  /** Sets the product's settings of `source` (null removes them). */
  setPolicy(source: string, policy: ConfigurationPolicy | null): void {
    if (policy) this.policies.set(source, policy);
    else this.policies.delete(source);
    this.warnedLocks.clear();
    this.changed();
    this.schemaChanged();
  }

  /** The editor's schema of the registered settings, with the product's locks marked. */
  getSchema(): SettingsSchemaNode {
    const properties: Record<string, SettingsSchemaNode> = {};
    for (const property of this.registry.getProperties()) {
      properties[property.key] = this.schemaOf(property);
    }
    return { type: "object", properties, additionalProperties: false };
  }

  private schemaOf(property: RegisteredConfigurationProperty): SettingsSchemaNode {
    const schema = Object.fromEntries(
      Object.entries(property.schema).filter(([field]) => !REGISTRY_ONLY_FIELDS.has(field)),
    ) as SettingsSchemaNode;
    const { deprecationMessage } = property.schema;
    const { value: defaultValue, sources } = this.registry.inspectDefault(property.key);
    const policyDefault = this.policyValue("defaults", property.key);
    // Where the default comes from: the extensions' `configurationDefaults`, then the product's.
    const notes = [
      schema.description,
      deprecationMessage ? `Deprecated: ${deprecationMessage}` : undefined,
      defaultValue === undefined
        ? undefined
        : `Default: ${codeSpan(JSON.stringify(defaultValue))}.`,
      sources.length === 0
        ? undefined
        : `Default set by ${sources.map((source) => escapeMarkdown(source)).join(", ")}.`,
      policyDefault === undefined
        ? undefined
        : `The product's default: ${codeSpan(JSON.stringify(policyDefault))}.`,
    ].filter((note): note is string => Boolean(note));
    const locked = this.lockPresent(property.key)
      ? (this.policyValue("locked", property.key) ?? defaultValue)
      : undefined;
    const lockPresent = this.lockPresent(property.key);
    let node: SettingsSchemaNode = {
      ...schema,
      ...(defaultValue === undefined ? {} : { default: defaultValue }),
      ...(notes.length > 0 ? { description: notes.join(" ") } : {}),
      ...(lockPresent ? { locked: { value: locked } } : {}),
    };
    for (const augment of this.schemaAugmentations.get(property.key) ?? []) {
      try {
        node = augment(node);
      } catch (error) {
        console.error(`[configuration] the schema of ${property.key} couldn't be completed`, error);
      }
    }
    return node;
  }

  /** The scope `key` is registered with (`window` when it doesn't say). */
  scopeOf(key: string): ConfigurationScope {
    return this.registry.getProperty(key)?.schema.scope ?? "window";
  }

  // --- events ----------------------------------------------------------------------

  onDidChangeConfiguration(listener: (event: ConfigurationChangeEvent) => void): () => void {
    if (this.snapshot === null) this.snapshot = this.values();
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Calls `listener` when the schema changes (a registration, the product's policy). */
  onDidChangeSchema(listener: () => void): () => void {
    this.schemaListeners.add(listener);
    return () => {
      this.schemaListeners.delete(listener);
    };
  }

  private schemaChanged(): void {
    for (const listener of [...this.schemaListeners]) {
      try {
        listener();
      } catch (error) {
        console.error("[configuration] a schema listener failed", error);
      }
    }
  }

  /** Re-reads the document after something else stored it (a settings import). */
  reload(): void {
    this.changed();
  }

  private values(): Map<string, unknown> {
    return new Map(this.keys().map((key) => [key, this.getValue(key)]));
  }

  private changed(): void {
    this.version += 1;
    const previous = this.snapshot;
    if (previous === null) return;
    const next = this.values();
    this.snapshot = next;
    const affected = [...new Set([...previous.keys(), ...next.keys()])].filter(
      (key) => !sameValue(previous.get(key), next.get(key)),
    );
    if (affected.length === 0) return;
    const event: ConfigurationChangeEvent = Object.freeze({
      affectedKeys: Object.freeze(affected),
      affectsConfiguration: (section: string) => affectsSection(affected, section),
    });
    for (const listener of [...this.listeners]) {
      try {
        listener(event);
      } catch (error) {
        console.error("[configuration] a configuration listener failed", error);
      }
    }
  }
}

/** The app's configuration: the registry the extension host fills, over the settings document. */
export const configurationService = new ConfigurationService();

/** `root` with `value` set at `path` (a copy; undefined removes it), creating objects on the way. */
function withValueAt(root: unknown, path: readonly string[], value: unknown): unknown {
  if (path.length === 0) return value;
  const [head, ...rest] = path as [string, ...string[]];
  const base =
    typeof root === "object" && root !== null && !Array.isArray(root)
      ? (root as Record<string, unknown>)
      : {};
  const next: Record<string, unknown> = { ...base };
  if (value === undefined && rest.length === 0) Reflect.deleteProperty(next, head);
  else next[head] = withValueAt(base[head], rest, value);
  return next;
}
