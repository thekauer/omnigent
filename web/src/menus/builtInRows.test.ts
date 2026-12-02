import { describe, expect, it, vi } from "vitest";
import { MessageCircleIcon, SettingsIcon } from "lucide-react";

import { applyBuiltInRows, type BuiltInPaletteRow, builtInRoute } from "./builtInRows";
import type { ProductMenusConfig } from "./productMenus";

const registered =
  (...commands: string[]) =>
  (command: string) =>
    commands.includes(command);

describe("builtInRoute", () => {
  it("runs the built-in command itself under no policy", () => {
    expect(builtInRoute("omnigent.newSession", undefined)).toEqual({
      command: "omnigent.newSession",
    });
    expect(builtInRoute("omnigent.newSession", {})).toEqual({ command: "omnigent.newSession" });
  });

  it("passes a hidden command's key on", () => {
    const product: ProductMenusConfig = { hiddenCommands: ["omnigent.newSession"] };
    expect(builtInRoute("omnigent.newSession", product)).toEqual({ passOn: true });
  });

  it("routes a replaced command to its registered replacement", () => {
    const product: ProductMenusConfig = { replace: { "omnigent.newSession": "acme.newChat" } };
    expect(builtInRoute("omnigent.newSession", product, registered("acme.newChat"))).toEqual({
      command: "acme.newChat",
    });
  });

  it("passes on when the replacement is not registered or is itself hidden", () => {
    const product: ProductMenusConfig = { replace: { "omnigent.newSession": "acme.newChat" } };
    expect(builtInRoute("omnigent.newSession", product, registered())).toEqual({ passOn: true });
    const hiddenReplacement: ProductMenusConfig = {
      replace: { "omnigent.newSession": "acme.newChat" },
      hiddenCommands: ["acme.*"],
    };
    expect(
      builtInRoute("omnigent.newSession", hiddenReplacement, registered("acme.newChat")),
    ).toEqual({ passOn: true });
  });
});

describe("applyBuiltInRows", () => {
  const row = (id: string, builtIn: string | undefined, label: string): BuiltInPaletteRow => ({
    id,
    label,
    icon: MessageCircleIcon,
    run: vi.fn(),
    builtIn,
  });
  const scope = {} as Parameters<typeof applyBuiltInRows>[1]["scope"];
  const presentations: Record<string, { label: string; icon: typeof SettingsIcon }> = {
    "acme.newChat": { label: "Acme: Start", icon: SettingsIcon },
  };
  const policy = (product: ProductMenusConfig | undefined) => ({
    scope,
    product: product ?? {},
    presentationOf: (command: string) => presentations[command],
  });
  const rows = [
    row("new-chat", "omnigent.newSession", "New chat"),
    row("go-inbox", "omnigent.openInbox", "Go to Inbox"),
    row("find", undefined, "Find…"),
  ];

  it("leaves every row as it is under no policy", () => {
    const applied = applyBuiltInRows(rows, policy(undefined));
    expect(applied).toEqual(rows);
    expect(applied[0]).toBe(rows[0]);
  });

  it("drops a row whose built-in command is hidden and keeps the others in order", () => {
    const applied = applyBuiltInRows(rows, policy({ hiddenCommands: ["omnigent.newSession"] }));
    expect(applied.map((entry) => entry.id)).toEqual(["go-inbox", "find"]);
  });

  it("replaces a row in place with the replacement's title and icon, running the replacement", () => {
    const applied = applyBuiltInRows(
      rows,
      policy({ replace: { "omnigent.newSession": "acme.newChat" } }),
    );
    expect(applied.map((entry) => entry.id)).toEqual(["new-chat", "go-inbox", "find"]);
    expect(applied[0]!.label).toBe("Acme: Start");
    expect(applied[0]!.icon).toBe(SettingsIcon);
    expect(applied[0]!.run).not.toBe(rows[0]!.run);
  });

  it("drops a replaced row whose replacement has no declared title", () => {
    const applied = applyBuiltInRows(
      rows,
      policy({ replace: { "omnigent.newSession": "acme.unknown" } }),
    );
    expect(applied.map((entry) => entry.id)).toEqual(["go-inbox", "find"]);
  });
});
