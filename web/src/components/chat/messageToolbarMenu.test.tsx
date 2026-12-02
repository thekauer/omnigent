import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import chatManifest from "@/builtinExtensions/omnigent.chat/package.json";
import { MenuRegistry } from "@/menus/menuRegistry";
import { MenuIds } from "@/menus/menuItems";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import { forkFromResponseAvailability } from "@/components/chat/messageActions";
import { isCommandListed } from "@/store/paletteCommands";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { chatCommandId } from "@/workbench/chatCommands";

import {
  MessageToolbarItems,
  messageToolbarKeys,
  resolveMessageToolbar,
} from "./messageToolbarMenu";

afterEach(() => cleanup());

const NO_FORK = { canFork: false, disabledReason: undefined };
const BASE = { pending: false, canCopy: true, canEdit: false, canFork: false, canRetry: false };
const COPY = chatCommandId("copyMessage");
const EDIT = chatCommandId("editAndResend");
const LINK = chatCommandId("copyMessageLink");
const FORK = chatCommandId("forkFromHere");
const RETRY = chatCommandId("retry");
const ARGS = { sessionId: "sess_1", messageId: "msg_1", role: "user" as const };

describe("message toolbar entries", () => {
  it("draws each role's built-in items in the order the toolbars always had", () => {
    const ids = (facts: Parameters<typeof resolveMessageToolbar>[0]) =>
      resolveMessageToolbar(facts).map((item) => item.id);
    expect(ids({ ...BASE, role: "user", canEdit: true })).toEqual([COPY, EDIT, LINK]);
    expect(ids({ ...BASE, role: "user", canCopy: false })).toEqual([LINK]);
    expect(ids({ ...BASE, role: "assistant", canFork: true })).toEqual([COPY, FORK, LINK]);
    expect(ids({ ...BASE, role: "assistant", canFork: false })).toEqual([COPY, LINK]);
    expect(ids({ ...BASE, role: "error", canCopy: false, canRetry: true })).toEqual([RETRY]);
    expect(ids({ ...BASE, role: "error", canCopy: false })).toEqual([]);
  });

  it("offers fork in a message's toolbar exactly when the message's fork action is listed", () => {
    for (const lifecycle of ["completed", "streaming", "failed"] as const) {
      for (const fork of [
        null,
        { canFork: true, disabledReason: undefined },
        { canFork: true, disabledReason: "Not supported yet." },
        NO_FORK,
      ]) {
        const listed = isCommandListed(forkFromResponseAvailability(fork, lifecycle));
        const facts = {
          ...BASE,
          role: "assistant" as const,
          canFork: fork !== null && isCommandListed(forkFromResponseAvailability(fork, lifecycle)),
        };
        const offered = resolveMessageToolbar(facts).some((item) => item.id === FORK);
        expect(offered).toBe(listed && fork !== null);
      }
    }
  });

  it("keys the menu's when clauses with the message's role and pending state", () => {
    expect(messageToolbarKeys({ ...BASE, role: "user", canEdit: true })).toMatchObject({
      chatMessageRole: "user",
      chatMessagePending: false,
      "omnigent.chat.canEdit": true,
    });
  });

  it("hides a built-in item the settings hide", () => {
    const registry = new MenuRegistry();
    registry.addExtension(
      "omnigent.chat",
      parseContributions("omnigent.chat", chatManifest.contributes, { builtIn: true })
        .contributions,
      { builtIn: true },
    );
    registry.setCustomizations(
      new Map([[MenuIds.chatMessageTitle, { hidden: [{ pattern: COPY }], order: new Map() }]]),
    );
    const ids = registry
      .resolve(MenuIds.chatMessageTitle, {
        lookup: (name) => messageToolbarKeys({ ...BASE, role: "user", canEdit: true })[name],
      })
      .map((item) => item.id);
    expect(ids).toEqual([EDIT, LINK]);
  });

  it("registers every chat command as an argument-only command, so the palette lists none", () => {
    expect(chatManifest.contributes.commands.length).toBeGreaterThan(0);
    for (const command of chatManifest.contributes.commands) {
      expect(command).toMatchObject({ "omnigent.requiresArgs": true });
    }
  });
});

describe("third-party entries in a message toolbar", () => {
  function registryWithThirdParty(): readonly ResolvedMenuItem[] {
    const registry = new MenuRegistry();
    registry.addExtension(
      "omnigent.chat",
      parseContributions("omnigent.chat", chatManifest.contributes, { builtIn: true })
        .contributions,
      { builtIn: true },
    );
    const acme = {
      commands: [
        { command: "acme.tools.one", title: "One", icon: "puzzle" },
        { command: "acme.tools.two", title: "Two" },
        { command: "acme.tools.three", title: "Three" },
      ],
      menus: {
        [MenuIds.chatMessageTitle]: [
          { command: "acme.tools.one", group: "tools@0" },
          { command: "acme.tools.two", group: "tools@1" },
          { command: "acme.tools.three", group: "tools@2" },
        ],
      },
    };
    registry.addExtension("acme.tools", parseContributions("acme.tools", acme).contributions);
    return registry.resolve(MenuIds.chatMessageTitle, {
      lookup: (name) => messageToolbarKeys({ ...BASE, role: "user", canEdit: true })[name],
    });
  }

  it('draws two inline and the rest in a "..." menu, with the message\'s args', () => {
    const items = registryWithThirdParty();
    render(
      <MessageToolbarItems
        items={items}
        args={ARGS}
        overrides={{}}
        renderBuiltIn={(item) => <span data-testid={`built-in-${item.id}`} />}
      />,
    );
    expect(screen.getByTestId(`built-in-${COPY}`)).toBeInTheDocument();
    expect(document.querySelectorAll("[data-menu-item]")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "More message actions" })).toBeInTheDocument();
  });

  it("draws no third-party entry for a message with no session (a pending one)", () => {
    const items = registryWithThirdParty();
    render(
      <MessageToolbarItems
        items={items}
        args={{ ...ARGS, sessionId: null }}
        overrides={{}}
        renderBuiltIn={(item) => <span data-testid={`built-in-${item.id}`} />}
      />,
    );
    expect(screen.getByTestId(`built-in-${COPY}`)).toBeInTheDocument();
    expect(document.querySelectorAll("[data-menu-item]")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "More message actions" })).toBeNull();
  });

  it("draws no overflow menu for a stock toolbar", () => {
    render(
      <MessageToolbarItems items={[]} args={ARGS} overrides={{}} renderBuiltIn={() => null} />,
    );
    expect(screen.queryByRole("button", { name: "More message actions" })).toBeNull();
  });
});
