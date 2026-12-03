// A product hides Settings sections through `product.menus` (menus plan MN11, decision 15): a
// `hidden` entry naming the section list, or a closed list. General is never hidden: it is the
// fallback section and the Back target.
import { describe, expect, it } from "vitest";

import { settingsSectionHidden } from "@/shell/settingsNav";

describe("settingsSectionHidden", () => {
  it("hides the section a product names in the settings sections list", () => {
    const product = { hidden: ["settings/sections:policies"] };
    expect(settingsSectionHidden("policies", product)).toBe(true);
    expect(settingsSectionHidden("sharing", product)).toBe(false);
  });

  it("hides every section but General when the list is closed (fail closed)", () => {
    const product = { closed: ["settings/sections"] };
    expect(settingsSectionHidden("policies", product)).toBe(true);
    expect(settingsSectionHidden("general", product)).toBe(false);
  });

  it("hides by pattern, and never hides General", () => {
    const product = { hidden: ["settings/sections:*"] };
    expect(settingsSectionHidden("archived", product)).toBe(true);
    expect(settingsSectionHidden("general", product)).toBe(false);
  });

  it("hides nothing without a product policy", () => {
    expect(settingsSectionHidden("policies", undefined)).toBe(false);
  });
});
