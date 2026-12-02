// The side bar's navigation rows under a product's `replace` (menus plan MN6, validation 2 part B):
// a replaced row closes when its replacement is itself replaced (a chain), as the registry's rule
// says, and draws the replacement's title otherwise.
import { describe, expect, it } from "vitest";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { startExtensionHost } from "@/vscodeExtensions/extensionHost";
import { mergeProductMenuConfigs, parseProductMenus } from "@/menus/productMenus";
import type { ProductMenusConfig } from "@/menus/productMenus";
import { ProductLayoutPolicy } from "@/workbench/productLayout";
import { NavigationEntries } from "@/workbench/sidebarNavigation";
import { allNavigationEntries } from "./Sidebar";

const runtime = startExtensionHost();
const holdsAll = () => true;

function productOf(raw: unknown): ProductMenusConfig {
  const config = mergeProductMenuConfigs([parseProductMenus(raw, "test")]);
  if (config === null) throw new Error("the test's product config is empty");
  return config;
}

function contributeCommands(extensionId: string, commands: { command: string; title: string }[]) {
  const { contributions } = parseContributions(extensionId, { commands });
  return runtime.menus.addExtension(extensionId, contributions);
}

describe("the side bar's replaced navigation row", () => {
  it("draws the replacement's title where the built-in row stood", () => {
    const remove = contributeCommands("acme.nav", [
      { command: "acme.nav.usage", title: "Acme usage" },
    ]);
    try {
      const entries = allNavigationEntries(
        holdsAll,
        [],
        new ProductLayoutPolicy(),
        productOf({ replace: { [NavigationEntries.usage]: "acme.nav.usage" } }),
      );
      const row = entries.find((entry) => entry.id === NavigationEntries.usage);
      expect(row?.command).toBe("acme.nav.usage");
      expect(row?.title).toBe("Acme usage");
    } finally {
      remove();
    }
  });

  it("closes the row when its replacement is replaced too (a chain)", () => {
    const remove = contributeCommands("acme.nav", [
      { command: "acme.nav.usage", title: "Acme usage" },
      { command: "acme.nav.other", title: "Acme other" },
    ]);
    try {
      const entries = allNavigationEntries(
        holdsAll,
        [],
        new ProductLayoutPolicy(),
        productOf({
          replace: {
            [NavigationEntries.usage]: "acme.nav.usage",
            "acme.nav.usage": "acme.nav.other",
          },
        }),
      );
      expect(entries.some((entry) => entry.id === NavigationEntries.usage)).toBe(false);
      expect(entries.some((entry) => entry.command === "acme.nav.usage")).toBe(false);
    } finally {
      remove();
    }
  });
});
