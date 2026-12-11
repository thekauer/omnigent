// The host prompts an extension opens with `window.showOpenDialog` and `window.showInputBox`: one
// open at a time per window, a dismissal refuses new ones for a moment, and a prompt no mounted
// drawer has drawn closes itself, the rules of `window.showQuickPick` (`quickPick.ts`). The drawers
// are in `shell/ExtensionPrompts.tsx`, mounted only once an extension has asked.

import { useSyncExternalStore } from "react";
import { QUICK_PICK_DISMISS_COOLDOWN_MS, QUICK_PICK_UNDRAWN_TIMEOUT_MS } from "./quickPick";

/** A prompt as the drawer sees it: its id, and the workbench mount it opens in. */
export interface PromptRequest {
  readonly id: number;
  readonly scopeId: string;
}

interface PendingPrompt<Request, Result> {
  readonly request: Request;
  readonly resolve: (value: Result | undefined) => void;
}

/** The window's open prompt of one kind, resolving `undefined` on a dismissal. */
export class ExtensionPromptRegistry<Request extends PromptRequest, Result> {
  private pending: PendingPrompt<Request, Result> | undefined;
  private dismissedAt = -Infinity;
  private undrawnTimer: ReturnType<typeof setTimeout> | undefined;
  private requestedOnce = false;
  private nextId = 0;
  private readonly listeners = new Set<() => void>();

  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** The open prompt, or null. Stable until it closes. */
  readonly getSnapshot = (): Request | null => this.pending?.request ?? null;

  /** Whether any extension has asked for this kind: its drawer is mounted from then on. */
  isRequested(): boolean {
    return this.requestedOnce;
  }

  /**
   * Opens `request` (without its id) and resolves with the chosen value, or `undefined` when the
   * prompt closes without one. A call while another prompt is open, or just after a dismissal,
   * resolves `undefined` after `warn`.
   */
  open(
    request: Omit<Request, "id">,
    warn: (message: string) => void = () => {},
  ): Promise<Result | undefined> {
    if (this.pending) {
      warn("a prompt is already open; this one is not shown");
      return Promise.resolve(undefined);
    }
    if (this.now() - this.dismissedAt < QUICK_PICK_DISMISS_COOLDOWN_MS) {
      warn("a prompt was just dismissed; this one is not shown");
      return Promise.resolve(undefined);
    }
    this.requestedOnce = true;
    const id = ++this.nextId;
    return new Promise<Result | undefined>((resolve) => {
      this.pending = { request: { ...request, id } as Request, resolve };
      this.undrawnTimer = setTimeout(() => {
        if (this.pending?.request.id === id) this.close(undefined);
      }, QUICK_PICK_UNDRAWN_TIMEOUT_MS);
      this.publish();
    });
  }

  /** A mounted drawer drew prompt `id`: it no longer times out undrawn. */
  drawn(id: number): void {
    if (this.pending?.request.id === id && this.undrawnTimer !== undefined) {
      clearTimeout(this.undrawnTimer);
      this.undrawnTimer = undefined;
    }
  }

  /** Closes any open prompt and forgets the last dismissal (tests). */
  reset(): void {
    this.close(undefined);
    this.dismissedAt = -Infinity;
  }

  /** The drawer of `scopeId` that drew prompt `id` unmounted: that prompt closes with no choice. */
  closeScope(scopeId: string, id: number): void {
    const request = this.pending?.request;
    if (request?.scopeId === scopeId && request.id === id) this.close(undefined);
  }

  /** Closes the open prompt with `value` (undefined for none); a closed one ignores it. */
  close(value: Result | undefined): void {
    const pending = this.pending;
    if (!pending) return;
    this.pending = undefined;
    if (this.undrawnTimer !== undefined) clearTimeout(this.undrawnTimer);
    this.undrawnTimer = undefined;
    if (value === undefined) this.dismissedAt = this.now();
    pending.resolve(value);
    this.publish();
  }

  private publish(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

/** Whether an extension has asked for a prompt of this registry, so its drawer is mounted. */
export function usePromptRequested<Request extends PromptRequest, Result>(
  registry: ExtensionPromptRegistry<Request, Result>,
): boolean {
  return useSyncExternalStore(
    registry.subscribe,
    () => registry.isRequested(),
    () => registry.isRequested(),
  );
}
