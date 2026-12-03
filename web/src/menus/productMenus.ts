// The product's menus (menus plan, "Product control"): `product.menus` hides entries, removes commands
// everywhere, replaces built-in commands, orders entries, filters which extensions contribute to a
// menu and locks menus against the user. Three sources, highest first, as the product layout's: each
// mounted embed's `product` prop, the build's `web/product.json`, and the server's `/v1/info`
// (server config `product: menus:`, `load_product_menus` in omnigent/server/server_config.py, which
// budgets and serves it the same way). Each mount has its own policy (`ProductMenusPolicy`); the
// menus apply it in a later step. Plain data plus the React read.

import { useCallback, useSyncExternalStore } from "react";

import { BOOT_PROBE_TIMEOUT_MS } from "@/lib/bootCapabilities";

/** A menu's extension filter: the extension id patterns it takes, and those it refuses. */
export interface ProductMenuContributions {
  readonly allow?: readonly string[];
  readonly deny?: readonly string[];
}

/** `product.menus`, as merged from the product's sources. Every field is optional. */
export interface ProductMenusConfig {
  /** Entries removed from a menu: `<menuId>:<id>`, or a pattern. */
  readonly hidden?: readonly string[];
  /**
   * Menus (`*` covers every menu) whose entries are all hidden but the host's recovery items: a
   * malformed or over-budget `hidden` entry closes the menu it names (every menu, when its menu
   * id isn't readable). Fail closed, as `lock`.
   */
  readonly closed?: readonly string[];
  /** Commands gone from every menu, both palettes and the keybindings, and refused: ids or patterns. */
  readonly hiddenCommands?: readonly string[];
  /** Built-in command to product command: the replacement takes the built-in's place. */
  readonly replace?: Readonly<Record<string, string>>;
  /** Menu, then entry id, then `group@order`. */
  readonly order?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** Per menu id (`*` covers every menu): the extensions it takes, by id pattern. */
  readonly contributions?: Readonly<Record<string, ProductMenuContributions>>;
  /** `true` locks every menu; a list locks the menus it names. No user hiding or reordering there. */
  readonly lock?: boolean | readonly string[];
}

/**
 * The most a source's menus may take, in UTF-16 code units, counted by {@link productMenusCost}:
 * each list entry its text's length and 1, each map entry its key's and value's lengths and 2,
 * `lock: true` 4. Over it, the locks and the closed menus (`hiddenCommands`, a contributions entry)
 * are kept and the rest is dropped. The server counts the same way (`PRODUCT_MENUS_MAX_CHARS`).
 */
export const PRODUCT_MENUS_MAX_CHARS = 131_072;
/** The menu key that covers every menu (in `contributions`, and a closed `hiddenCommands`). */
export const PRODUCT_MENUS_ALL = "*";
/** The keys `product.menus` takes (`closed` is the served form of a malformed `hidden`). */
const PRODUCT_MENUS_KEYS = new Set([
  "hidden",
  "closed",
  "hiddenCommands",
  "replace",
  "order",
  "contributions",
  "lock",
]);
const LIST_LIMIT = 200;
const MAP_LIMIT = 500;
const ID = /^[A-Za-z0-9._*/:-]{1,200}$/;
const MENU = /^[A-Za-z0-9._*/-]{1,200}$/;
const EXTENSION = /^[A-Za-z0-9._*-]{1,200}$/;
const RULE =
  /^(?:[A-Za-z0-9_.:/-]{1,64}(?:@-?[0-9]{1,6}(?:\.[0-9]{1,6})?)?|@-?[0-9]{1,6}(?:\.[0-9]{1,6})?)$/;
/** A property that is a getter: never run, so it reads as malformed. */
const ACCESSOR: unique symbol = Symbol("accessor");

/** What a string takes of the budget: its JSON text's length, as JavaScript and the server count it. */
export function productMenusCost(text: string): number {
  return JSON.stringify(text).length;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The entry of a null-prototype map for `menu`, made when absent. */
function menuRules(
  rules: Record<string, Record<string, string>>,
  menu: string,
): Record<string, string> {
  if (!Object.hasOwn(rules, menu)) rules[menu] = Object.create(null) as Record<string, string>;
  return rules[menu];
}

/** A field of a plain object, read as data (a getter reads as {@link ACCESSOR}). */
function field(block: Record<string, unknown>, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(block, key);
  if (!descriptor) return undefined;
  return "value" in descriptor ? descriptor.value : ACCESSOR;
}

/** A list field as a list: absent or null is empty, a single value is a one-entry list. */
function asList(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function isText(value: unknown, pattern: RegExp): value is string {
  return typeof value === "string" && pattern.test(value);
}

/** The budget as the server spends it: what fits is spent, what doesn't is refused. */
class MenusBudget {
  private left = PRODUCT_MENUS_MAX_CHARS;
  take(cost: number): boolean {
    if (cost > this.left) return false;
    this.left -= cost;
    return true;
  }
}

/**
 * Checks a `product.menus` as a product wrote it (camelCase: an embed prop, the build's file, or
 * the server's, renamed to camelCase first). Fail closed where a hide or a lock could be lost: a
 * `lock` that isn't a boolean or a list of menu ids, or a list with a malformed entry, locks every
 * menu; a menus value that isn't an object locks every menu; a malformed or over-budget
 * `hiddenCommands` entry closes every menu to third-party contributions; a contributions menu key
 * that is malformed closes every menu, and a malformed or over-budget `allow` or `deny` entry (or
 * an empty `allow`) closes that menu. A closed menu is `{ deny: ["*"] }`. Other malformed entries
 * are left out with a warning.
 */
export function parseProductMenus(raw: unknown, origin: string): ProductMenusConfig | undefined {
  if (raw === undefined || raw === null) return undefined;
  const warn = (message: string) => console.warn(`[menus] product menus (${origin}): ${message}`);
  if (!isRecord(raw)) {
    warn("must be an object; every menu is locked");
    return { lock: true };
  }
  const budget = new MenusBudget();
  const closed = new Set<string>();
  // An unknown key (a typo, or a snake_case one) may be a hide that was lost: every menu closes.
  for (const key of Object.keys(raw)) {
    if (PRODUCT_MENUS_KEYS.has(key)) continue;
    warn(
      key === "hidden_commands"
        ? "hidden_commands is not a key; did you mean hiddenCommands? every menu is closed to third-party contributions"
        : `${key} is not a key; every menu is closed to third-party contributions`,
    );
    closed.add(PRODUCT_MENUS_ALL);
  }
  // The menus a malformed or over-budget `hidden` entry names (`*` when its menu id can't be read).
  const closedHidden = new Set<string>();
  // Built-ins and items a replacement or order rule couldn't keep: hidden, as the entries name them.
  const hiddenExtra = new Set<string>();
  const hiddenCommandsExtra = new Set<string>();
  const hiddenMenuOf = (entry: unknown): string => {
    if (typeof entry !== "string") return PRODUCT_MENUS_ALL;
    const colon = entry.indexOf(":");
    const menu = colon < 0 ? "" : entry.slice(0, colon);
    return isText(menu, MENU) ? menu : PRODUCT_MENUS_ALL;
  };
  // A replaced built-in that can't stay: hidden everywhere (`*` closes every menu if it can't be named).
  const hideCommand = (command: unknown) => {
    if (isText(command, ID)) hiddenCommandsExtra.add(command);
    else closedHidden.add(PRODUCT_MENUS_ALL);
  };
  // An order rule's item that can't stay: hidden in its menu.
  const hideItem = (menu: unknown, item: unknown) => {
    if (isText(menu, MENU) && isText(item, ID)) hiddenExtra.add(`${menu}:${item}`);
    else closedHidden.add(PRODUCT_MENUS_ALL);
  };
  const out: {
    -readonly [Key in keyof ProductMenusConfig]: ProductMenusConfig[Key];
  } = {};

  let lockAll = false;
  const locks: string[] = [];
  const lock = field(raw, "lock");
  if (typeof lock === "boolean") lockAll = lock;
  else if (Array.isArray(lock)) {
    for (const entry of lock) {
      if (!isText(entry, ID)) {
        warn("lock has a malformed entry; every menu is locked");
        lockAll = true;
      } else if (!budget.take(productMenusCost(entry) + 1)) {
        warn("lock is over the budget; every menu is locked");
        lockAll = true;
      } else locks.push(entry);
    }
  } else if (lock !== undefined && lock !== null) {
    warn("lock is malformed; every menu is locked");
    lockAll = true;
  }
  if (lockAll) out.lock = true;
  else if (locks.length > 0) out.lock = [...new Set(locks)];

  for (const name of ["hidden", "hiddenCommands"] as const) {
    const entries = asList(field(raw, name));
    if (entries.length > LIST_LIMIT) {
      warn(`${name} has more than ${LIST_LIMIT} entries; the rest fail closed`);
      for (const entry of entries.slice(LIST_LIMIT)) {
        if (name === "hidden") closedHidden.add(hiddenMenuOf(entry));
        else closed.add(PRODUCT_MENUS_ALL);
      }
    }
    const kept: string[] = [];
    for (const entry of entries.slice(0, LIST_LIMIT)) {
      // A `hidden` entry names its menu: `<menuId>:<id>`, so one without a colon is malformed.
      const malformed = name === "hidden" && typeof entry === "string" && !entry.includes(":");
      if (!isText(entry, ID) || malformed) {
        if (name === "hiddenCommands") {
          warn(
            "hiddenCommands has a malformed entry; every menu is closed to third-party contributions",
          );
          closed.add(PRODUCT_MENUS_ALL);
        } else {
          warn("hidden has a malformed entry; its menu hides all but the recovery items");
          closedHidden.add(hiddenMenuOf(entry));
        }
      } else if (budget.take(productMenusCost(entry) + 1)) kept.push(entry);
      else if (name === "hiddenCommands") {
        warn(
          "hiddenCommands is over the budget; every menu is closed to third-party contributions",
        );
        closed.add(PRODUCT_MENUS_ALL);
      } else {
        warn("hidden is over the budget; its menu hides all but the recovery items");
        closedHidden.add(hiddenMenuOf(entry));
      }
    }
    if (kept.length > 0) {
      if (name === "hidden") out.hidden = [...new Set(kept)];
      else out.hiddenCommands = [...new Set(kept)];
    }
  }

  // `closed` is the server's answer and the last-known policy's own form: the menus it names stay
  // closed (a malformed or over-budget entry closes every menu, as a hidden one with no menu).
  for (const menu of asList(field(raw, "closed"))) {
    if (!isText(menu, MENU)) {
      warn("closed has a malformed entry; every menu is closed");
      closedHidden.add(PRODUCT_MENUS_ALL);
    } else if (budget.take(productMenusCost(menu) + 1)) closedHidden.add(menu);
    else {
      warn("closed is over the budget; every menu is closed");
      closedHidden.add(PRODUCT_MENUS_ALL);
    }
  }

  const replace = field(raw, "replace");
  if (replace !== undefined && replace !== null && !isRecord(replace)) {
    warn("replace must be an object; ignored");
  } else if (isRecord(replace)) {
    const pairs: Record<string, string> = Object.create(null);
    const commands = Object.entries(replace);
    if (commands.length > MAP_LIMIT)
      warn(`replace has more than ${MAP_LIMIT} entries; the rest are hidden`);
    for (const [index, [command, target]] of commands.entries()) {
      if (index >= MAP_LIMIT) hideCommand(command);
      else if (!isText(command, ID) || !isText(target, ID))
        warn("replace has a malformed entry; left out");
      else if (budget.take(productMenusCost(command) + productMenusCost(target) + 2)) {
        pairs[command] = target;
      } else {
        warn("replace is over the budget; the built-in is hidden");
        hideCommand(command);
      }
    }
    if (Object.keys(pairs).length > 0) out.replace = pairs;
  }

  const order = field(raw, "order");
  if (order !== undefined && order !== null && !isRecord(order)) {
    warn("order must be an object; ignored");
  } else if (isRecord(order)) {
    const rules: Record<string, Record<string, string>> = Object.create(null);
    const menus = Object.entries(order);
    if (menus.length > MAP_LIMIT) {
      warn(
        `order has more than ${MAP_LIMIT} menus; every menu is hidden past the first ${MAP_LIMIT}`,
      );
      closedHidden.add(PRODUCT_MENUS_ALL);
    }
    for (const [menu, ids] of menus.slice(0, MAP_LIMIT)) {
      if (!isText(menu, ID) || !isRecord(ids)) {
        warn("order has a malformed menu; left out");
        continue;
      }
      for (const [index, [item, rule]] of Object.entries(ids).entries()) {
        if (index >= MAP_LIMIT) hideItem(menu, item);
        else if (!isText(item, ID) || !isText(rule, RULE))
          warn("order has a malformed rule; left out");
        else if (
          budget.take(productMenusCost(menu) + productMenusCost(item) + productMenusCost(rule) + 3)
        ) {
          menuRules(rules, menu)[item] = rule;
        } else {
          warn("order is over the budget; the item is hidden");
          hideItem(menu, item);
        }
      }
    }
    if (Object.keys(rules).length > 0) out.order = rules;
  }

  const contributions = field(raw, "contributions");
  const allowed: Record<string, string[]> = Object.create(null);
  const denied: Record<string, string[]> = Object.create(null);
  if (contributions !== undefined && contributions !== null && !isRecord(contributions)) {
    warn("contributions must be an object; every menu is closed to third-party contributions");
    closed.add(PRODUCT_MENUS_ALL);
  } else if (isRecord(contributions)) {
    const menus = Object.entries(contributions);
    if (menus.length > MAP_LIMIT) {
      warn("contributions has too many menus; every menu is closed to third-party contributions");
      closed.add(PRODUCT_MENUS_ALL);
    }
    for (const [menu, rule] of menus.slice(0, MAP_LIMIT)) {
      if (!isText(menu, ID)) {
        warn(
          "contributions has a malformed menu; every menu is closed to third-party contributions",
        );
        closed.add(PRODUCT_MENUS_ALL);
        continue;
      }
      if (!isRecord(rule)) {
        warn(`contributions.${menu} must be an object; the menu is closed`);
        closed.add(menu);
        continue;
      }
      for (const name of ["allow", "deny"] as const) {
        const value = field(rule, name);
        if (value === undefined || value === null) continue;
        const patterns = asList(value);
        if (patterns.length > LIST_LIMIT) {
          warn(
            `contributions.${menu}.${name} has more than ${LIST_LIMIT} entries; the menu is closed`,
          );
          closed.add(menu);
        }
        const kept: string[] = [];
        for (const pattern of patterns.slice(0, LIST_LIMIT)) {
          if (!isText(pattern, EXTENSION)) {
            warn(`contributions.${menu}.${name} has a malformed entry; the menu is closed`);
            closed.add(menu);
          } else if (budget.take(productMenusCost(pattern) + 1)) kept.push(pattern);
          else if (!closed.has(menu)) {
            warn(`contributions is over the budget; ${menu} is closed`);
            closed.add(menu);
          }
        }
        // An allowlist with nothing in it allows nothing.
        if (name === "allow" && kept.length === 0) closed.add(menu);
        if (kept.length > 0) (name === "allow" ? allowed : denied)[menu] = [...new Set(kept)];
      }
      for (const key of Object.keys(rule)) {
        if (key !== "allow" && key !== "deny")
          warn(`contributions.${menu}.${key} is not a key; left out`);
      }
    }
  }
  const contributionsOut: Record<string, ProductMenuContributions> = Object.create(null);
  for (const menu of [...closed].sort()) contributionsOut[menu] = { deny: [PRODUCT_MENUS_ALL] };
  for (const menu of [...new Set([...Object.keys(allowed), ...Object.keys(denied)])].sort()) {
    if (closed.has(menu)) continue;
    const entry: { allow?: readonly string[]; deny?: readonly string[] } = {};
    if (allowed[menu]) entry.allow = allowed[menu];
    if (denied[menu]) entry.deny = denied[menu];
    contributionsOut[menu] = entry;
  }
  if (Object.keys(contributionsOut).length > 0) out.contributions = contributionsOut;
  if (hiddenExtra.size > 0) out.hidden = [...new Set([...(out.hidden ?? []), ...hiddenExtra])];
  if (hiddenCommandsExtra.size > 0) {
    out.hiddenCommands = [...new Set([...(out.hiddenCommands ?? []), ...hiddenCommandsExtra])];
  }
  if (closedHidden.size > 0) out.closed = [...closedHidden].sort();
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * The sources merged, highest first, per the rules of {@link parseProductMenus} and the
 * product's sources: `hidden`, `hiddenCommands` and every `deny` are unions (removal only adds
 * up); `lock` is `true` if any source says so, else the union of the locked menus; `replace` and
 * `order` take each key from the highest source that sets it. The `allow` lists of one menu add
 * up to the most restrictive: sources that disagree on a menu's `allow` close it.
 */
export function mergeProductMenuConfigs(
  configs: readonly (ProductMenusConfig | undefined)[],
): ProductMenusConfig | null {
  const hidden = new Set<string>();
  const hiddenCommands = new Set<string>();
  const closedMenus = new Set<string>();
  const replace: Record<string, string> = Object.create(null);
  const order: Record<string, Record<string, string>> = Object.create(null);
  const locks = new Set<string>();
  let lockAll = false;
  const allowLists = new Map<string, string[][]>();
  const denied = new Map<string, Set<string>>();
  for (const config of configs) {
    if (!config) continue;
    for (const entry of config.hidden ?? []) hidden.add(entry);
    for (const entry of config.hiddenCommands ?? []) hiddenCommands.add(entry);
    for (const menu of config.closed ?? []) closedMenus.add(menu);
    for (const [command, target] of Object.entries(config.replace ?? {})) {
      if (!Object.hasOwn(replace, command)) replace[command] = target;
    }
    for (const [menu, rules] of Object.entries(config.order ?? {})) {
      for (const [item, rule] of Object.entries(rules)) {
        const menuOrder = menuRules(order, menu);
        if (!Object.hasOwn(menuOrder, item)) menuOrder[item] = rule;
      }
    }
    if (config.lock === true) lockAll = true;
    else if (Array.isArray(config.lock)) for (const menu of config.lock) locks.add(menu);
    for (const [menu, filter] of Object.entries(config.contributions ?? {})) {
      if (filter.allow) {
        const lists = allowLists.get(menu) ?? [];
        lists.push([...filter.allow]);
        allowLists.set(menu, lists);
      }
      for (const pattern of filter.deny ?? []) {
        const set = denied.get(menu) ?? new Set<string>();
        set.add(pattern);
        denied.set(menu, set);
      }
    }
  }
  const out: { -readonly [Key in keyof ProductMenusConfig]: ProductMenusConfig[Key] } = {};
  if (lockAll) out.lock = true;
  else if (locks.size > 0) out.lock = [...locks];
  if (hidden.size > 0) out.hidden = [...hidden];
  if (closedMenus.size > 0) out.closed = [...closedMenus].sort();
  if (hiddenCommands.size > 0) out.hiddenCommands = [...hiddenCommands];
  if (Object.keys(replace).length > 0) out.replace = replace;
  if (Object.keys(order).length > 0) out.order = order;
  const contributions: Record<string, { allow?: readonly string[]; deny?: readonly string[] }> =
    Object.create(null);
  for (const menu of new Set([...allowLists.keys(), ...denied.keys()])) {
    const entry: { allow?: readonly string[]; deny?: readonly string[] } = {};
    const lists = allowLists.get(menu) ?? [];
    const distinct = new Set(lists.map((list) => JSON.stringify([...list].sort())));
    if (distinct.size === 1) entry.allow = lists[0];
    const deny = new Set(denied.get(menu) ?? []);
    // Sources that disagree on what a menu allows close it.
    if (distinct.size > 1) deny.add(PRODUCT_MENUS_ALL);
    if (deny.size > 0) entry.deny = [...deny];
    contributions[menu] = entry;
  }
  if (Object.keys(contributions).length > 0) out.contributions = contributions;
  return Object.keys(out).length > 0 ? out : null;
}

const EMPTY: ProductMenusConfig = Object.freeze({});

/**
 * One mount's product menus policy: what its sources merged say. Its listeners hear a change of
 * the policy. Before the server answers, the last-known policy is the fail-closed baseline.
 * `settled` says whether the server's answer (or its failed probe) is in: until it is, a command
 * run waits (see {@link whenActiveProductMenusSettled}). Starts settled, so a window with no
 * product boot (a test, a host that never loads the product) never waits.
 */
export class ProductMenusPolicy {
  private config: ProductMenusConfig = EMPTY;
  private readonly listeners = new Set<() => void>();
  private isSettled = true;
  private settledWaiters: (() => void)[] = [];
  private isAnswered = true;
  private answeredWaiters: (() => void)[] = [];

  get(): ProductMenusConfig {
    return this.config;
  }

  /** Replaces the policy (null: none). */
  set(config: ProductMenusConfig | null): void {
    const next = config ? Object.freeze({ ...config }) : EMPTY;
    if (JSON.stringify(next) === JSON.stringify(this.config)) return;
    this.config = next;
    this.notify();
  }

  /** Whether the product's policy has settled (the server answered, or its probe failed). */
  settled(): boolean {
    return this.isSettled;
  }

  /** Sets whether the policy has settled; settling releases the runs waiting for it. */
  setSettled(value: boolean): void {
    if (value === this.isSettled) return;
    this.isSettled = value;
    if (!value) return;
    const waiters = this.settledWaiters;
    this.settledWaiters = [];
    for (const release of waiters) release();
  }

  /** Resolves once the policy has settled (at once when it has). */
  whenSettled(): Promise<void> {
    if (this.isSettled) return Promise.resolve();
    return new Promise<void>((release) => {
      this.settledWaiters.push(release);
    });
  }

  /**
   * Whether the server's answer (or its failed probe) is in, whatever the sources hold: a third
   * party's run waits for it even where no source holds a menus block yet, since the server's
   * answer may bring one.
   */
  answered(): boolean {
    return this.isAnswered;
  }

  /** Sets whether the server has answered; answering releases the runs waiting for it. */
  setAnswered(value: boolean): void {
    if (value === this.isAnswered) return;
    this.isAnswered = value;
    if (!value) return;
    const waiters = this.answeredWaiters;
    this.answeredWaiters = [];
    for (const release of waiters) release();
  }

  /** Resolves once the server has answered (at once when it has). */
  whenAnswered(): Promise<void> {
    if (this.isAnswered) return Promise.resolve();
    return new Promise<void>((release) => {
      this.answeredWaiters.push(release);
    });
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch (error) {
        console.error("[menus] a product menus listener failed", error);
      }
    }
  }
}

/** The standalone app's product menus policy (built from the build's file and the server's block). */
export const standaloneProductMenus = new ProductMenusPolicy();

/** A mount's product menus, read by React. */
export function useProductMenus(
  policy: ProductMenusPolicy = standaloneProductMenus,
): ProductMenusConfig {
  const subscribe = useCallback((listener: () => void) => policy.subscribe(listener), [policy]);
  const read = useCallback(() => policy.get(), [policy]);
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * The window's product menus policy: the active mount's (`assignActiveProductMenus`, as the
 * window's layout follows the active mount), the standalone app's otherwise. The window-level
 * readers (keybindings, `executeCommand`, the window's stores) read it; a mount's own tree passes
 * its own policy (`useWorkbenchScope().productMenus`).
 */
class ActiveProductMenus {
  private active: ProductMenusPolicy;
  private stopFollowing: (() => void) | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(initial: ProductMenusPolicy) {
    this.active = initial;
    this.follow();
  }

  get(): ProductMenusConfig {
    return this.active.get();
  }

  whenSettled(): Promise<void> {
    return this.active.whenSettled();
  }

  settled(): boolean {
    return this.active.settled();
  }

  answered(): boolean {
    return this.active.answered();
  }

  whenAnswered(): Promise<void> {
    return this.active.whenAnswered();
  }

  /** Makes `next` the policy read, without notifying (see {@link announce}). */
  assign(next: ProductMenusPolicy): boolean {
    if (next === this.active) return false;
    this.active = next;
    this.follow();
    return true;
  }

  announce(): void {
    this.notify();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private follow(): void {
    this.stopFollowing?.();
    this.stopFollowing = this.active.subscribe(() => this.notify());
  }

  private notify(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch (error) {
        console.error("[menus] an active product menus listener failed", error);
      }
    }
  }
}

/** The window's product menus policy (see {@link ActiveProductMenus}). */
export const activeProductMenus = new ActiveProductMenus(standaloneProductMenus);

/**
 * The longest a command run waits for the product's answer. A probe that never answers must not
 * hold every command: past this the run goes under the last-known policy, the fail-closed baseline.
 * It is the boot's own probe wait.
 */
export const PRODUCT_MENUS_SETTLE_WAIT_MS = BOOT_PROBE_TIMEOUT_MS;

/**
 * A promise that resolves once the window's active product menus policy has settled (or after
 * {@link PRODUCT_MENUS_SETTLE_WAIT_MS}), or undefined when it has: the command gate waits for it so
 * a run never uses a last-known policy the server has answered differently. A window with no
 * product menus never waits (its policy settles at once).
 */
export function whenActiveProductMenusSettled(
  waitMs: number = PRODUCT_MENUS_SETTLE_WAIT_MS,
): Promise<void> | undefined {
  if (activeProductMenus.settled()) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, waitMs);
  });
  return Promise.race([activeProductMenus.whenSettled(), timeout]).finally(() => {
    clearTimeout(timer);
  });
}

/**
 * The longest a third party's run waits for the server's answer. Past it the run is refused (fail
 * closed): a policy the server has not sent yet may hide the command, and the extension can retry.
 */
export const PRODUCT_MENUS_EXTENSION_WAIT_MS = 10_000;

/**
 * What a command run waits for under the window's active policy (the command gate's wait). A host
 * run (`thirdParty` false) waits while the policy hasn't settled, at most
 * {@link PRODUCT_MENUS_SETTLE_WAIT_MS}, then runs under the last-known policy; a stock window never
 * waits. A third party's run waits while the server hasn't answered, whatever the sources hold, and
 * is refused after {@link PRODUCT_MENUS_EXTENSION_WAIT_MS}.
 */
export function whenActiveProductMenusAllowRun(
  thirdParty: boolean,
  waitMs: number = PRODUCT_MENUS_EXTENSION_WAIT_MS,
): Promise<void> | undefined {
  if (!thirdParty) return whenActiveProductMenusSettled();
  if (activeProductMenus.answered() && activeProductMenus.settled()) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error("the product's menus policy has not arrived yet")),
      waitMs,
    );
  });
  const answered = Promise.all([
    activeProductMenus.whenAnswered(),
    activeProductMenus.whenSettled(),
  ]).then(() => undefined);
  return Promise.race([answered, timeout]).finally(() => {
    clearTimeout(timer);
  });
}

/** Makes `policy` the one the window reads (null: the standalone app's), without notifying. */
export function assignActiveProductMenus(policy: ProductMenusPolicy | null): boolean {
  return activeProductMenus.assign(policy ?? standaloneProductMenus);
}

export function announceActiveProductMenus(): void {
  activeProductMenus.announce();
}
