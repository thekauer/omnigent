// The menus stock draws with no built-in items (menus plan MN10): the "+" new tab control, a
// terminal's right-click, the diff review toolbar and a pane strip's third-party rows. Stock
// resolves nothing for them; a third party's entry resolves, and the entry is drawn after
// nothing else (no built-in item sits in those menus).
import { afterEach, describe, expect, it } from "vitest";

import { parseContributions } from "@/vscodeExtensions/contributions";
import { startExtensionHost } from "@/vscodeExtensions/extensionHost";
import { resolveBuiltInMenu } from "./builtInMenuList";
import { menuDescriptor, MenuIds } from "./menuItems";

const runtime = startExtensionHost();
const SOURCE = Object.freeze({ extensionId: "omnigent.contributionOnlyTest", contributes: {} });
let removers: (() => void)[] = [];

afterEach(() => {
  for (const remove of removers) remove();
  removers = [];
});

function contribute(extensionId: string, contributes: unknown): void {
  const { contributions, warnings } = parseContributions(extensionId, contributes);
  expect(warnings).toEqual([]);
  removers.push(runtime.menus.addExtension(extensionId, contributions));
}

const THIRD_PARTY = {
  commands: [{ command: "acme.fixture.run", title: "Run fixture" }],
  menus: {
    "workspace/newTab": [{ command: "acme.fixture.run", group: "acme@1" }],
    "terminal/context": [{ command: "acme.fixture.run", group: "acme@1" }],
    "terminal/title/context": [{ command: "acme.fixture.run", group: "acme@1" }],
    "scm/title": [{ command: "acme.fixture.run", group: "navigation@1" }],
  },
};

const MENUS = [
  "workspace/newTab",
  "terminal/context",
  "terminal/title/context",
  "scm/title",
] as const;

describe("contribution-only menus", () => {
  it("are registered by the host with their own ids", () => {
    expect(menuDescriptor(MenuIds.workspaceNewTab)?.id).toBe("workspace/newTab");
    expect(menuDescriptor(MenuIds.terminalContext)?.id).toBe("terminal/context");
    expect(menuDescriptor(MenuIds.terminalTitleContext)?.id).toBe("terminal/title/context");
    expect(menuDescriptor(MenuIds.scmTitle)?.id).toBe("scm/title");
  });

  it("resolve nothing in stock, whatever the keys", () => {
    for (const menu of MENUS) {
      expect(
        resolveBuiltInMenu(menu, SOURCE, { terminalFocus: true, "omnigent.pane.primary": true }),
      ).toEqual([]);
    }
  });

  it("resolve a third party's entry once it contributes", () => {
    contribute("acme.fixture", THIRD_PARTY);
    for (const menu of MENUS) {
      const items = resolveBuiltInMenu(menu, SOURCE, {});
      expect(items.map((item) => [item.id, item.builtIn ?? false])).toEqual([
        ["acme.fixture.run", false],
      ]);
    }
  });
});
