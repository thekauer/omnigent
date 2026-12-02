// A window-level list of entries (the side bar's navigation, the title bar's contributed entries)
// resolved under each mount's own product menus policy (menus plan, "Product control", per mount).
// The window keeps one resolution per policy config and refreshes them when the window's inputs
// change (context keys, menus, customizations, the policies), so a mount draws its own and a
// non-active mount never draws another's hiding or replacement. A policy with no config shares
// one resolution, so stock looks and DOM are the same as before.
import { activeProductMenus, type ProductMenusConfig } from "./productMenus";

const NONE: readonly never[] = Object.freeze([]);
/** Most policies kept resolved at once; the active one is never dropped. */
const MAX_CACHED_PRODUCTS = 16;

export class ProductKeyedEntries<T> {
  private readonly byProduct = new Map<ProductMenusConfig, readonly T[]>();
  private resolver: (product: ProductMenusConfig) => readonly T[] = () => NONE;
  private readonly listeners = new Set<() => void>();

  private readonly keyOf: (entry: T) => unknown;

  constructor(keyOf: (entry: T) => unknown) {
    this.keyOf = keyOf;
  }

  /** The entries under the window's active mount's policy. */
  getSnapshot = (): readonly T[] => this.snapshotFor(activeProductMenus.get());

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** The entries under `product`: the same array until a refresh changes them. */
  snapshotFor(product: ProductMenusConfig): readonly T[] {
    const cached = this.byProduct.get(product);
    if (cached !== undefined) return cached;
    const entries = Object.freeze([...this.resolver(product)]);
    this.remember(product, entries);
    return entries;
  }

  /** Resolves the entries for each policy from now on (the window's entries for all mounts). */
  setResolver(resolver: (product: ProductMenusConfig) => readonly T[]): void {
    this.resolver = resolver;
    this.refresh();
  }

  /**
   * Resolves again under each policy in use (and the active one), and tells the listeners when
   * one of their lists changed.
   */
  refresh(): void {
    const products = new Set<ProductMenusConfig>([
      activeProductMenus.get(),
      ...this.byProduct.keys(),
    ]);
    let changed = false;
    for (const product of products) {
      const previous = this.byProduct.get(product) ?? NONE;
      const next = Object.freeze([...this.resolver(product)]);
      if (this.sameKeys(previous, next)) {
        // Nothing drawn differs: keep the list (and its identity) the readers have.
        if (!this.byProduct.has(product)) this.remember(product, next);
        continue;
      }
      changed = true;
      this.remember(product, next);
    }
    if (!changed) return;
    for (const listener of [...this.listeners]) listener();
  }

  /** Keeps `entries` for `product`, most recent last; the oldest policies past the cap are dropped. */
  private remember(product: ProductMenusConfig, entries: readonly T[]): void {
    this.byProduct.delete(product);
    this.byProduct.set(product, entries);
    for (const cached of this.byProduct.keys()) {
      if (this.byProduct.size <= MAX_CACHED_PRODUCTS) break;
      if (cached !== activeProductMenus.get()) this.byProduct.delete(cached);
    }
  }

  private sameKeys(left: readonly T[], right: readonly T[]): boolean {
    return (
      left.length === right.length &&
      JSON.stringify(left.map(this.keyOf)) === JSON.stringify(right.map(this.keyOf))
    );
  }
}
