// `session/new` (menus plan MN5): the Sessions "+" has no built-in entries, so it stays a plain
// button; a third-party entry resolves for the place, with `{ projectId }` when one is in scope.
import { afterEach, describe, expect, it } from "vitest";

import { MenuIds } from "@/menus/menuItems";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { startExtensionHost } from "@/vscodeExtensions/extensionHost";

import { resolveSessionNewMenu } from "./sessionNewMenu";

const runtime = startExtensionHost();
let removeContributions: (() => void) | undefined;

afterEach(() => {
  removeContributions?.();
  removeContributions = undefined;
});

describe("session/new", () => {
  it("has no entries while no extension contributes one (the plain button)", () => {
    expect(resolveSessionNewMenu().items).toEqual([]);
    expect(resolveSessionNewMenu({ projectId: "p_alpha" }).items).toEqual([]);
  });

  it("resolves a contributed entry, with the args of the place", () => {
    const { contributions, warnings } = parseContributions("acme.new", {
      commands: [{ command: "acme.new.template", title: "From template" }],
      menus: { [MenuIds.sessionNew]: [{ command: "acme.new.template", group: "acme@0" }] },
    });
    expect(warnings).toEqual([]);
    removeContributions = runtime.menus.addExtension("acme.new", contributions);

    const resolved = resolveSessionNewMenu({ projectId: "p_alpha" });
    expect(resolved.items.map((item) => item.id)).toEqual(["acme.new.template"]);
    expect(resolved.args).toEqual({ projectId: "p_alpha" });
    expect(resolveSessionNewMenu().args).toEqual({});
  });
});
