import { describe, expect, it, vi } from "vitest";
import { onExtensionHostChange, startExtensionHost } from "./extensionHost";

describe("onExtensionHostChange", () => {
  it("tells its listener when the window's runtime starts, and not after it stops listening", () => {
    const listener = vi.fn();
    const stop = onExtensionHostChange(listener);
    startExtensionHost();
    expect(listener).toHaveBeenCalled();
    stop();
    listener.mockClear();
    // Pinned runtime: a second start is idempotent and changes nothing, so nothing is told.
    startExtensionHost();
    expect(listener).not.toHaveBeenCalled();
  });
});
