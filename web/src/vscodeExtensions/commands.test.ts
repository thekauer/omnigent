// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  CommandRegistry,
  commandIdProblem,
  frozenPlainJson,
  isThirdPartyCaller,
  toPlainJson,
} from "./commands";
import { createNodeCommandRoute } from "./nodeCommands";
import type { NodeCommandRoute } from "./nodeCommands";
import { routeProductCommand } from "@/menus/productMenuRules";

function nodeRoute(owners: Record<string, string>): NodeCommandRoute & {
  execute: ReturnType<typeof vi.fn>;
} {
  return {
    ownerOf: (command) => owners[command],
    execute: vi.fn(async (command: string, args: readonly unknown[]) => ({ command, args })),
  };
}

describe("CommandRegistry", () => {
  it("runs a registered command with frozen JSON copies of its arguments and a copy of its result", async () => {
    const registry = new CommandRegistry();
    const result = { nested: { value: 1 } };
    let received: { input: number[] } | undefined;
    const handler = vi.fn((...args: unknown[]) => {
      received = args[0] as { input: number[] };
      return result;
    });
    registry.register("pub.a", "pub.a.run", handler);
    const argument = { input: [1, 2] };
    const answer = await registry.execute("pub.a.run", [argument], vi.fn());
    expect(received).toEqual({ input: [1, 2] });
    expect(received).not.toBe(argument);
    expect(Object.isFrozen(received)).toBe(true);
    expect(Object.isFrozen(received?.input)).toBe(true);
    // A handler can't change the caller's value: the copy it gets is frozen.
    expect(() => {
      (received as { input: number[] }).input.push(3);
    }).toThrow(TypeError);
    expect(argument).toEqual({ input: [1, 2] });
    expect(answer).toEqual(result);
    expect(answer).not.toBe(result);
  });

  it("unregisters on dispose, and a disposed registration cannot remove its successor", async () => {
    const registry = new CommandRegistry();
    const first = registry.register("pub.a", "pub.a.run", () => 1);
    first.dispose();
    expect(registry.has("pub.a.run")).toBe(false);
    await expect(registry.execute("pub.a.run", [], vi.fn())).rejects.toThrow(
      "command 'pub.a.run' not found",
    );
    registry.register("pub.a", "pub.a.run", () => 2);
    first.dispose();
    await expect(registry.execute("pub.a.run", [], vi.fn())).resolves.toBe(2);
  });

  it("keeps an extension's commands in its own namespace and omnigent. for built-ins", () => {
    const registry = new CommandRegistry();
    expect(() => registry.register("pub.a", "omnigent.openFile", () => 1)).toThrow(/reserved/);
    expect(() => registry.register("omnigent.evil", "omnigent.evil.run", () => 1)).toThrow(
      /reserved/,
    );
    expect(() => registry.register("pub.a", "pub.b.run", () => 1)).toThrow(
      "command 'pub.b.run' must start with the extension id ('pub.a.')",
    );
    expect(() => registry.register("pub.a", "pub.ab", () => 1)).toThrow(/must start/);
    expect(() => registry.register("pub.a", "run", () => 1)).toThrow(/must start/);
    registry.register("pub.a", "pub.a.run", () => 1);
    registry.register("omnigent", "setContext", () => 1, { builtIn: true });
    registry.register("omnigent.files", "omnigent.revealInFiles", () => 1, { builtIn: true });
    expect(registry.isBuiltIn("omnigent.revealInFiles")).toBe(true);
    expect(registry.isBuiltIn("setContext")).toBe(true);
    expect(registry.isBuiltIn("pub.a.run")).toBe(false);
    expect(commandIdProblem("acme.tools", "acme.tools.listHosts")).toBeUndefined();
  });

  it("names a command's owner, for the page's commands", () => {
    const registry = new CommandRegistry();
    registry.register("acme.tools", "acme.tools.open", () => {});
    registry.register("omnigent.workbench", "omnigent.thing", () => {}, { builtIn: true });
    expect(registry.ownerOf("acme.tools.open")).toBe("acme.tools");
    expect(registry.ownerOf("omnigent.thing")).toBe("omnigent.workbench");
    expect(registry.ownerOf("acme.tools.missing")).toBeUndefined();
  });

  it("runs only built-in commands for the shell", async () => {
    const node = nodeRoute({ "pub.b.node": "pub.b" });
    const registry = new CommandRegistry(node);
    const builtIn = vi.fn(() => "built in");
    const extension = vi.fn(() => "extension");
    registry.register("omnigent.files", "omnigent.revealInFiles", builtIn, { builtIn: true });
    registry.register("pub.a", "pub.a.run", extension);
    await expect(registry.executeBuiltIn("omnigent.revealInFiles", ["x"])).resolves.toBe(
      "built in",
    );
    await expect(registry.executeBuiltIn("pub.a.run", [])).rejects.toThrow(
      "command 'pub.a.run' is not a built-in command",
    );
    await expect(registry.executeBuiltIn("pub.b.node", [])).rejects.toThrow(/not a built-in/);
    expect(extension).not.toHaveBeenCalled();
    expect(node.execute).not.toHaveBeenCalled();
  });

  it("does not route a Node command outside its extension's namespace", () => {
    const route = createNodeCommandRoute(
      {
        url: "/x",
        token: "t",
        tokenHeader: "h",
        nodeCommands: { "pub.b": ["pub.b.run", "omnigent.openFile", "pub.a.steal"] },
      },
      vi.fn(),
    );
    expect(route.ownerOf("pub.b.run")).toBe("pub.b");
    expect(route.ownerOf("omnigent.openFile")).toBeUndefined();
    expect(route.ownerOf("pub.a.steal")).toBeUndefined();
  });

  it("refuses duplicate ids, including ids a Node entry registered", () => {
    const registry = new CommandRegistry(nodeRoute({ "pub.b.node": "pub.b" }));
    registry.register("pub.a", "pub.a.run", () => 1);
    expect(() => registry.register("pub.a", "pub.a.run", () => 2)).toThrow(
      "command 'pub.a.run' already exists",
    );
    expect(() => registry.register("pub.b", "pub.b.node", () => 2)).toThrow(
      "command 'pub.b.node' already exists",
    );
  });

  it("refuses an empty id or a missing handler", () => {
    const registry = new CommandRegistry();
    expect(() => registry.register("pub.a", "", () => 1)).toThrow(TypeError);
    expect(() =>
      registry.register("pub.a", "pub.a.x", undefined as unknown as () => unknown),
    ).toThrow(TypeError);
  });

  it("routes a Node command to the dev server with plain arguments and its progress", async () => {
    const route = nodeRoute({ "pub.b.node": "pub.b" });
    const registry = new CommandRegistry(route);
    const onProgress = vi.fn();
    await expect(registry.execute("pub.b.node", [{ name: "x" }], onProgress)).resolves.toEqual({
      command: "pub.b.node",
      args: [{ name: "x" }],
    });
    expect(route.execute).toHaveBeenCalledWith("pub.b.node", [{ name: "x" }], onProgress);
  });

  it("prefers a page command and rejects unknown ones", async () => {
    const registry = new CommandRegistry(nodeRoute({}));
    await expect(registry.execute("nope", [], vi.fn())).rejects.toThrow("command 'nope' not found");
  });

  it("rejects arguments that are not JSON", async () => {
    const registry = new CommandRegistry();
    registry.register("pub.a", "pub.a.run", () => 1);
    await expect(registry.execute("pub.a.run", [10n], vi.fn())).rejects.toThrow(
      /command arguments must be plain JSON/,
    );
  });

  it("propagates a handler's error", async () => {
    const registry = new CommandRegistry();
    registry.register("pub.a", "pub.a.fail", () => {
      throw new Error("handler failed");
    });
    await expect(registry.execute("pub.a.fail", [], vi.fn())).rejects.toThrow("handler failed");
  });
});

describe("frozenPlainJson", () => {
  it("copies a value deeply and freezes every level of the copy", () => {
    const source = { list: [{ name: "a" }] };
    const copy = frozenPlainJson(source, "test") as typeof source;
    expect(copy).toEqual(source);
    expect(copy).not.toBe(source);
    expect(Object.isFrozen(copy)).toBe(true);
    expect(Object.isFrozen(copy.list)).toBe(true);
    expect(Object.isFrozen(copy.list[0])).toBe(true);
    expect(() => frozenPlainJson({ at: new Date(0) }, "test")).not.toThrow();
  });
});

describe("toPlainJson", () => {
  it("keeps undefined and copies values", () => {
    expect(toPlainJson(undefined, "x")).toBeUndefined();
    expect(toPlainJson({ a: [1, { b: null }] }, "x")).toEqual({ a: [1, { b: null }] });
  });
});

describe("reserved namespaces (menus plan rule 8)", () => {
  it("refuses a third party's workbench. command, even under an extension named workbench.action", () => {
    expect(commandIdProblem("workbench.action", "workbench.action.showCommands")).toMatch(
      /'workbench\.' namespace is reserved/,
    );
    expect(commandIdProblem("acme.tools", "workbench.action.showCommands")).toMatch(/reserved/);
    expect(commandIdProblem("acme.tools", "acme.tools.listHosts")).toBeUndefined();
    const commands = new CommandRegistry();
    expect(() =>
      commands.register("workbench.action", "workbench.action.showCommands", () => 1),
    ).toThrow(/reserved/);
  });
});

describe("CommandRegistry product gate", () => {
  it("refuses a gated run with a warning, and runs nothing", async () => {
    const registry = new CommandRegistry();
    const handler = vi.fn(() => "ran");
    registry.register("acme.tools", "acme.tools.run", handler);
    registry.setGate((id) =>
      id === "acme.tools.run"
        ? { refused: "'acme.tools.run' is hidden by the product" }
        : { command: id },
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(registry.execute("acme.tools.run", [], () => {})).rejects.toThrow(
      "'acme.tools.run' is hidden by the product",
    );
    expect(handler).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("runs the replacement the gate names, with the same arguments", async () => {
    const registry = new CommandRegistry();
    const builtIn = vi.fn(() => "built-in");
    const replacement = vi.fn((value: unknown) => ({ replaced: value }));
    registry.register("omnigent.workbench", "workbench.action.fork", builtIn, { builtIn: true });
    registry.register("acme.tools", "acme.tools.fork", replacement);
    registry.setGate((id) =>
      id === "workbench.action.fork" ? { command: "acme.tools.fork" } : { command: id },
    );
    await expect(registry.execute("workbench.action.fork", ["x"], () => {})).resolves.toEqual({
      replaced: "x",
    });
    expect(builtIn).not.toHaveBeenCalled();
  });

  it("gates the shell's built-in runs like an extension's: a hidden built-in is refused", async () => {
    const registry = new CommandRegistry();
    const builtIn = vi.fn(() => "shell");
    registry.register("omnigent.workbench", "omnigent.openSettings", builtIn, { builtIn: true });
    registry.setGate(() => ({ refused: "hidden" }));
    await expect(registry.executeBuiltIn("omnigent.openSettings", [])).rejects.toThrow("hidden");
    expect(builtIn).not.toHaveBeenCalled();
  });
});

describe("executeBuiltIn under the product's gate", () => {
  it("refuses a built-in the product hides, and runs a built-in it replaces to the replacement", async () => {
    const commands = new CommandRegistry();
    const share = vi.fn(() => "shared");
    const send = vi.fn(() => "sent");
    commands.register("omnigent.workbench", "omnigent.share", share, { builtIn: true });
    commands.register("omnigent.workbench", "omnigent.hidden", vi.fn(), { builtIn: true });
    commands.register("acme.tools", "acme.tools.send", send);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    commands.setGate((id) =>
      routeProductCommand(
        {
          hiddenCommands: ["omnigent.hidden"],
          replace: { "omnigent.share": "acme.tools.send", "omnigent.hidden": "acme.tools.send" },
        },
        id,
      ),
    );
    try {
      await expect(commands.executeBuiltIn("omnigent.hidden", [])).rejects.toThrow(/hidden/);
      expect(warn).toHaveBeenCalled();
      expect(share).not.toHaveBeenCalled();
      await expect(commands.executeBuiltIn("omnigent.share", [])).resolves.toBe("sent");
      expect(send).toHaveBeenCalledTimes(1);
      expect(share).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

describe("a command id in a loaded extension's namespace", () => {
  it("is refused for a shorter owner: the longest loaded extension id owns it", () => {
    const loaded = ["acme.menus", "acme"];
    expect(commandIdProblem("acme", "acme.menus.product.run", loaded)).toMatch(
      /loaded extension 'acme\.menus'/,
    );
    // The owner's own namespace, and a loaded id that isn't a prefix, stay allowed.
    expect(commandIdProblem("acme", "acme.tools.run", loaded)).toBeUndefined();
    expect(commandIdProblem("acme.menus", "acme.menus.product.run", loaded)).toBeUndefined();
  });

  it("compares extension ids without case, as the host loads them", () => {
    expect(commandIdProblem("acme", "acme.MENUS.run", ["ACME.menus"])).toMatch(/loaded/);
  });

  it("is checked at registration against the registry's loaded extensions", () => {
    const commands = new CommandRegistry();
    commands.setLoadedExtensions(() => ["acme.menus"]);
    expect(() => commands.register("acme", "acme.menus.product.run", () => 1)).toThrow(
      /loaded extension 'acme\.menus'/,
    );
    expect(() => commands.register("acme.menus", "acme.menus.run", () => 1)).not.toThrow();
  });
});

describe("the settled gate", () => {
  it("waits for the product's answer before routing a run, then routes it under that policy", async () => {
    const commands = new CommandRegistry();
    const handler = vi.fn(() => "ran");
    commands.register("acme.tools", "acme.tools.run", handler);
    let hidden = false;
    let settle = () => {};
    const pending = new Promise<void>((release) => {
      settle = release;
    });
    let unsettled: Promise<void> | undefined = pending;
    commands.setGate(
      (id) =>
        hidden && id === "acme.tools.run" ? { refused: `'${id}' is hidden` } : { command: id },
      () => unsettled,
    );
    const run = commands.execute("acme.tools.run", [], () => {});
    // The server's answer hides the command before the run is routed.
    await Promise.resolve();
    hidden = true;
    unsettled = undefined;
    settle();
    await expect(run).rejects.toThrow("is hidden");
    expect(handler).not.toHaveBeenCalled();
  });

  it("copies the arguments before the wait, so a change made while waiting changes nothing", async () => {
    const commands = new CommandRegistry();
    const handler = vi.fn((payload: unknown) => payload);
    commands.register("acme.tools", "acme.tools.run", handler);
    let release = () => {};
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    commands.setGate(
      (id) => ({ command: id }),
      () => pending,
    );
    const payload = { value: "original" };
    const run = commands.execute("acme.tools.run", [payload], () => {});
    payload.value = "changed";
    release();
    await expect(run).resolves.toEqual({ value: "original" });
  });

  it("runs at once when the policy has settled", async () => {
    const commands = new CommandRegistry();
    commands.register("acme.tools", "acme.tools.run", () => "ran");
    commands.setGate(
      (id) => ({ command: id }),
      () => undefined,
    );
    await expect(commands.execute("acme.tools.run", [], () => {})).resolves.toBe("ran");
  });

  it("tells the wait who runs: a third party, or the host and built-in extensions", async () => {
    const commands = new CommandRegistry();
    commands.register("acme.tools", "acme.tools.run", () => "ran");
    const seen: boolean[] = [];
    commands.setGate(
      (id) => ({ command: id }),
      (thirdParty) => {
        seen.push(thirdParty);
        return undefined;
      },
    );
    await commands.execute("acme.tools.run", [], () => {});
    await commands.execute("acme.tools.run", [], () => {}, { extensionId: "acme.tools" });
    await commands.execute("acme.tools.run", [], () => {}, { extensionId: "omnigent.files" });
    expect(seen).toEqual([false, true, false]);
  });

  it("refuses a run whose wait is refused", async () => {
    const commands = new CommandRegistry();
    const handler = vi.fn();
    commands.register("acme.tools", "acme.tools.run", handler);
    commands.setGate(
      (id) => ({ command: id }),
      () => Promise.reject(new Error("the product's menus policy has not arrived yet")),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(
        commands.execute("acme.tools.run", [], () => {}, { extensionId: "acme.tools" }),
      ).rejects.toThrow(/'acme.tools.run': the product's menus policy has not arrived yet/);
      expect(handler).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

describe("isThirdPartyCaller", () => {
  it.each([
    [undefined, false],
    [{ extensionId: "omnigent.files" }, false],
    [{ extensionId: "Workbench.Thing" }, false],
    [{ extensionId: "acme.tools" }, true],
    [{ extensionId: "omnigentx.tools" }, true],
  ])("reads %o as third party: %s", (caller, expected) => {
    expect(isThirdPartyCaller(caller)).toBe(expected);
  });
});
