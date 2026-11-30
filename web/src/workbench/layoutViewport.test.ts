// The standalone app's <html> carries the window's layout for the `md` / `max-md` variants.
import { afterEach, describe, expect, it, vi } from "vitest";

import { applyWindowLayoutAttribute, LAYOUT_WIDTH_ATTRIBUTE, MOBILE_QUERY } from "./layoutViewport";

type Listener = () => void;

/** A matchMedia whose query results the test sets and whose change listeners it fires. */
function stubWindowWidth(matches: Record<string, boolean>) {
  const listeners = new Map<string, Set<Listener>>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return matches[query] ?? false;
    },
    addEventListener: (_type: string, listener: Listener) => {
      if (!listeners.has(query)) listeners.set(query, new Set());
      listeners.get(query)!.add(listener);
    },
    removeEventListener: (_type: string, listener: Listener) => {
      listeners.get(query)?.delete(listener);
    },
  }));
  return (query: string, next: boolean) => {
    matches[query] = next;
    for (const listener of listeners.get(query) ?? []) listener();
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute(LAYOUT_WIDTH_ATTRIBUTE);
  document.documentElement.removeAttribute("data-desktop-app");
});

describe("applyWindowLayoutAttribute", () => {
  it("marks the document desktop above the phone width and mobile below it", () => {
    const setWindow = stubWindowWidth({ [MOBILE_QUERY]: false });
    const stop = applyWindowLayoutAttribute();
    expect(document.documentElement.getAttribute(LAYOUT_WIDTH_ATTRIBUTE)).toBe("desktop");

    setWindow(MOBILE_QUERY, true);
    expect(document.documentElement.getAttribute(LAYOUT_WIDTH_ATTRIBUTE)).toBe("mobile");

    setWindow(MOBILE_QUERY, false);
    expect(document.documentElement.getAttribute(LAYOUT_WIDTH_ATTRIBUTE)).toBe("desktop");
    stop();
  });

  it("keeps the desktop app desktop at a phone width", () => {
    vi.stubGlobal("omnigentDesktop", { kind: "electron" });
    stubWindowWidth({ [MOBILE_QUERY]: true });
    const stop = applyWindowLayoutAttribute();
    expect(document.documentElement.getAttribute(LAYOUT_WIDTH_ATTRIBUTE)).toBe("desktop");
    stop();
  });

  it("stops following the window once the returned function is called", () => {
    const setWindow = stubWindowWidth({ [MOBILE_QUERY]: false });
    applyWindowLayoutAttribute()();
    setWindow(MOBILE_QUERY, true);
    expect(document.documentElement.getAttribute(LAYOUT_WIDTH_ATTRIBUTE)).toBe("desktop");
  });
});
