// Asks the mount that runs a host command to do a thing it owns (open its Settings page, show its
// Command Palette): the command runs in the window's extension host, so the request names the
// mount, and only that mount's shell acts on it. Plain data.

import { create } from "zustand";

export type MountAction = "openSettings" | "showCommandPalette" | "quickOpen";

export interface MountRequest {
  readonly mountId: string;
  readonly action: MountAction;
  /** `quickOpen`'s query: the text ⌘K opens with, such as a prefix (`>`). */
  readonly query?: string;
  /** Increases with each request, so a repeated one is still a new request. */
  readonly sequence: number;
}

interface MountRequestState {
  readonly request: MountRequest | null;
}

export const useMountRequests = create<MountRequestState>(() => ({ request: null }));

let sequence = 0;

/** Asks the mount `mountId` to do `action` (`quickOpen` with `query`). */
export function requestMountAction(mountId: string, action: MountAction, query?: string): void {
  sequence += 1;
  useMountRequests.setState({
    request: { mountId, action, sequence, ...(query === undefined ? {} : { query }) },
  });
}

/**
 * The request `mountId` acts on, if it is one it hasn't handled yet (`handled` is the last
 * sequence it took) and it is this mount's; null otherwise.
 */
export function ownMountRequest(
  request: MountRequest | null,
  mountId: string,
  handled: number,
): MountRequest | null {
  if (request === null || request.sequence <= handled) return null;
  return request.mountId === mountId ? request : null;
}
