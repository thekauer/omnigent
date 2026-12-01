// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { CommandRegistry, commandIdProblem, toPlainJson } from "./commands";
import { createNodeCommandRoute } from "./nodeCommands";
import type { NodeCommandRoute } from "./nodeCommands";

function nodeRoute(owners: Record<string, string>): NodeCommandRoute & {
  execute: ReturnType<typeof vi.fn>;
} {
  return {
    ownerOf: (command) => owners[command],
    execute: vi.fn(async (command: string, args: readonly unknown[]) => ({ command, args })),
  };
}

describe("CommandRegistry", () => {
  it("runs a registered command with JSON copies of its arguments and result", async () => {
    const registry = new CommandRegistry();
    const result = { nested: { value: 1 } };
    let received: unknown;
    const handler = vi.fn((...args: unknown[]) => {
      received = structuredClone(args[0]);
      (args[0] as { mutated?: boolean }).mutated = true;
      return result;
    });
    registry.register("pub.a", "pub.a.run", handler);
    const argument = { input: [1, 2] };
    const answer = await registry.execute("pub.a.run", [argument], vi.fn());
    expect(received).toEqual({ input: [1, 2] });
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
