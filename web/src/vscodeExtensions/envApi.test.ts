import { afterEach, describe, expect, it, vi } from "vitest";
import { createExtensionApi } from "./api";
import { createEnvApi, externalUriProblem, MAX_EXTERNAL_URI, openExternalLink } from "./envApi";
import { hostServices } from "./testServices";

function setup(gesture = true, opened = true) {
  const open = vi.fn((_href: string, _conversationId: string | undefined) => opened);
  const warn = vi.fn();
  const env = createEnvApi(
    "pub.ext",
    { activeSessionId: () => "conv-1", hasUserGesture: () => gesture, open, warn },
    () => false,
  );
  return { env, open, warn };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("env.openExternal", () => {
  it("opens an http(s) link during a user gesture, with the session on screen", async () => {
    const { env, open, warn } = setup();
    await expect(env.openExternal("https://example.com/a?b=1#c")).resolves.toBe(true);
    expect(open).toHaveBeenCalledWith("https://example.com/a?b=1#c", "conv-1");
    await expect(env.openExternal("http://example.com")).resolves.toBe(true);
    expect(open).toHaveBeenLastCalledWith("http://example.com/", "conv-1");
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ["javascript:alert(1)", "not an http or https URL"],
    ["data:text/html,<b>x</b>", "not an http or https URL"],
    ["file:///etc/passwd", "not an http or https URL"],
    ["mailto:someone@example.com", "not an http or https URL"],
    ["//example.com/x", "not an absolute URL"],
    ["/relative", "not an absolute URL"],
    ["https://user:secret@example.com/", "has user info"],
    ["https://user@example.com/", "has user info"],
    ["https://example.com/a b", "has spaces or control characters"],
    ["https://example.com/\n", "has spaces or control characters"],
    [` https://example.com/`, "has spaces or control characters"],
    [`https://example.com/${"a".repeat(MAX_EXTERNAL_URI)}`, "longer than 2048 characters"],
    ["", "not a string"],
  ])("refuses %s (%s) without opening", async (uri, problem) => {
    expect(externalUriProblem(uri)).toBe(problem);
    const { env, open, warn } = setup();
    await expect(env.openExternal(uri)).resolves.toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(problem));
  });

  it("refuses a non-string", async () => {
    const { env, open } = setup();
    await expect(env.openExternal(42 as unknown as string)).resolves.toBe(false);
    expect(open).not.toHaveBeenCalled();
  });

  it("opens at most three links in five seconds", async () => {
    let clock = 0;
    const open = vi.fn(() => true);
    const warn = vi.fn();
    const env = createEnvApi(
      "pub.ext",
      {
        activeSessionId: () => undefined,
        hasUserGesture: () => true,
        open,
        warn,
        now: () => clock,
      },
      () => false,
    );
    const first = await Promise.all([1, 2, 3].map(() => env.openExternal("https://example.com/")));
    expect(first).toEqual([true, true, true]);
    expect(await env.openExternal("https://example.com/")).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("3 links opened"));
    clock = 5_000;
    expect(await env.openExternal("https://example.com/")).toBe(true);
    expect(open).toHaveBeenCalledTimes(4);
  });

  it("refuses outside a user gesture", async () => {
    const { env, open, warn } = setup(false);
    await expect(env.openExternal("https://example.com/")).resolves.toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("outside a user gesture"));
  });

  it("resolves false when nothing opened or the opener threw", async () => {
    expect(await setup(true, false).env.openExternal("https://example.com/")).toBe(false);
    const warn = vi.fn();
    const env = createEnvApi(
      "pub.ext",
      {
        activeSessionId: () => undefined,
        hasUserGesture: () => true,
        open: () => {
          throw new Error("blocked");
        },
        warn,
      },
      () => false,
    );
    expect(await env.openExternal("https://example.com/")).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("blocked"));
  });

  it("opens nothing once the extension is deactivated", async () => {
    const open = vi.fn(() => true);
    const services = hostServices();
    const handle = createExtensionApi(
      "pub.ext",
      {
        ...services,
        env: { hasUserGesture: () => true, open, warn: vi.fn() },
      },
      vi.fn(),
    );
    expect(await handle.api.env.openExternal("https://example.com/")).toBe(true);
    handle.dispose();
    expect(await handle.api.env.openExternal("https://example.com/")).toBe(false);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("defaults to the page's user activation", async () => {
    const services = hostServices();
    const open = vi.fn(() => true);
    const handle = createExtensionApi(
      "pub.ext",
      { ...services, env: { open, warn: vi.fn() } },
      vi.fn(),
    );
    // jsdom has no transient activation, so nothing opens.
    expect(await handle.api.env.openExternal("https://example.com/")).toBe(false);
    Object.defineProperty(navigator, "userActivation", {
      configurable: true,
      value: { isActive: true },
    });
    try {
      expect(await handle.api.env.openExternal("https://example.com/")).toBe(true);
    } finally {
      delete (navigator as { userActivation?: unknown }).userActivation;
    }
  });
});

describe("openExternalLink", () => {
  it("opens a new tab without an opener and never navigates the app", () => {
    const click = vi.fn();
    const link = { href: "", target: "", rel: "", click };
    const popup = {
      opener: {} as unknown,
      document: { createElement: vi.fn(() => link) },
    };
    const open = vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
    expect(openExternalLink("https://example.com/", undefined)).toBe(true);
    expect(open).toHaveBeenCalledWith("about:blank", "_blank");
    expect(popup.opener).toBeNull();
    expect(link).toMatchObject({
      href: "https://example.com/",
      target: "_self",
      rel: "noopener noreferrer",
    });
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("reports a blocked popup as not opened", () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    const before = window.location.href;
    expect(openExternalLink("https://example.com/", undefined)).toBe(false);
    expect(window.location.href).toBe(before);
  });
});
