// The typings' menu ids and args (`MenuArgs` in omnigent.d.ts) list exactly the menus the host
// registers, so an extension's types never name a menu the host doesn't take, or miss one.
import { describe, expect, it } from "vitest";

import "@/builtinExtensions";
import typings from "@/vscodeExtensions/omnigent.d.ts?raw";
import { registeredMenus } from "./menuItems";

describe("MenuArgs typings", () => {
  it("names every registered menu id, and no other", () => {
    const body = typings.match(/export interface MenuArgs \{([\s\S]*?)\n {2}\}/)?.[1] ?? "";
    const typed = [...body.matchAll(/^ {4}readonly "?([\w/]+)"?:/gm)].map((match) => match[1]);
    expect(new Set(typed)).toEqual(new Set(registeredMenus().map((menu) => menu.id)));
  });
});
