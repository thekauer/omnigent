import { describe, expect, it, vi } from "vitest";

import { disabledEntries } from "@/menus/builtInMenuList";
import type { MenuViewEntry } from "@/menus/MenuView";

function entry(id: string, run: () => void): MenuViewEntry {
  return { id, title: id, group: "g", enabled: true, run } as unknown as MenuViewEntry;
}

describe("disabledEntries", () => {
  it("keeps the entries as they are while the surface is enabled", () => {
    const run = vi.fn();
    const [kept] = disabledEntries([entry("acme.run", run)], false);
    expect(kept?.enabled).toBe(true);
    kept?.run();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("disables each entry and runs nothing while the surface is disabled", () => {
    const run = vi.fn();
    const [disabled] = disabledEntries([entry("acme.run", run)], true);
    expect(disabled?.enabled).toBe(false);
    disabled?.run();
    expect(run).not.toHaveBeenCalled();
  });
});
