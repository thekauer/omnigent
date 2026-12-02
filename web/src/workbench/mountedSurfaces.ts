// The command surfaces of each mount (menus plan, rule 13): a session row, a project row or a
// section header registers with the mount that drew it, and a command runs only among the
// surfaces of the mount it runs in (the active one), so one embed's command never acts on another
// embed's surface.

/** A surface's registration: the mount that drew it and its latest actions. */
interface MountedSurface<Actions> {
  readonly mount: object;
  readonly current: () => Actions;
}

/** Surfaces by key (a session's or project's id, or a single key), each with its mount. */
export class MountedSurfaces<Actions> {
  private readonly byKey = new Map<string, MountedSurface<Actions>[]>();

  /** Registers `current` for `key` in `mount`; returns the removal. */
  register(key: string, mount: object, current: () => Actions): () => void {
    const entry: MountedSurface<Actions> = { mount, current };
    const stack = this.byKey.get(key) ?? [];
    stack.push(entry);
    this.byKey.set(key, stack);
    return () => {
      const list = this.byKey.get(key);
      if (!list) return;
      const index = list.indexOf(entry);
      if (index >= 0) list.splice(index, 1);
      if (list.length === 0) this.byKey.delete(key);
    };
  }

  /** The actions of the surfaces of `key` drawn in `mount`, newest first. */
  offering(key: string, mount: object): (() => Actions)[] {
    const stack = this.byKey.get(key) ?? [];
    const found: (() => Actions)[] = [];
    for (let index = stack.length - 1; index >= 0; index -= 1) {
      const surface = stack[index];
      if (surface?.mount === mount) found.push(surface.current);
    }
    return found;
  }

  /** The surfaces drawn in `mount`, newest first (for a key-less single surface). */
  ofMount(mount: object): (() => Actions)[] {
    return this.offering(SINGLE_KEY, mount);
  }

  /** Registers a key-less surface in `mount` (a section header); returns the removal. */
  registerSingle(mount: object, current: () => Actions): () => void {
    return this.register(SINGLE_KEY, mount, current);
  }
}

const SINGLE_KEY = "";
