import { afterEach, describe, expect, it } from "vitest";

import filesManifest from "@/builtinExtensions/omnigent.files/package.json";
import { parseContributions } from "@/vscodeExtensions/contributions";
import { CommandRegistry } from "@/vscodeExtensions/commands";
import { useFileActionStore } from "@/shell/fileCommands/fileActionStore";
import type { FileCommandTarget } from "@/shell/fileCommands/target";
import { standaloneWorkbenchScope } from "@/workbench/workbenchScope";
import {
  FILE_ROW_COMMANDS,
  fileArgs,
  fileCommandId,
  registerFileCommands,
  runFileCommand,
  setFileSurface,
} from "./fileCommands";

afterEach(() => {
  useFileActionStore.setState({ pending: [] });
});

function target(
  relativePath: string,
  overrides: Partial<FileCommandTarget> = {},
): FileCommandTarget {
  return {
    relativePath,
    absolutePath: `/work/${relativePath}`,
    conversationId: "s1",
    hostId: "h1",
    directory: false,
    deleted: false,
    ...overrides,
  };
}

describe("fileArgs", () => {
  it("reads { path, isDirectory } as a frozen copy", () => {
    const args = fileArgs("omnigent.files.copyPath", { path: "src/a.ts", isDirectory: false });
    expect(args).toEqual({ path: "src/a.ts", directory: false });
    expect(Object.isFrozen(args)).toBe(true);
  });

  it("defaults the directory flag to false", () => {
    expect(fileArgs("omnigent.files.copyPath", { path: "src" }).directory).toBe(false);
  });

  it.each([
    ["no args", undefined],
    ["an empty path", { path: "" }],
    ["a path that isn't a string", { path: 3 }],
    ["an over-long path", { path: "a".repeat(4097) }],
    ["an array", ["src/a.ts"]],
  ])("refuses %s", (_label, args) => {
    expect(() => fileArgs("omnigent.files.copyPath", args)).toThrow(TypeError);
  });

  it.each([
    ["../secret.env"],
    ["src/../../x"],
    ["a\\..\\b"],
    ["a\u0000b"],
    ["a\nb"],
    // Windows trims a segment's trailing dots and spaces: each of these is `..` there.
    [".. /secret.env"],
    ["src/.../x"],
    ["a\\.. .\\b"],
  ])("refuses the path %j, which leaves the workspace or is malformed", (path) => {
    expect(() => fileArgs("omnigent.files.copyPath", { path })).toThrow(TypeError);
  });

  it("refuses a directory flag that isn't a boolean", () => {
    expect(() => fileArgs("omnigent.files.copyPath", { path: "a", isDirectory: "yes" })).toThrow(
      TypeError,
    );
  });
});

describe("file commands", () => {
  it("registers every file row command under omnigent.files", () => {
    const commands = new CommandRegistry();
    const disposable = registerFileCommands(commands);
    for (const row of FILE_ROW_COMMANDS) {
      expect(commands.has(fileCommandId(row.name))).toBe(true);
    }
    disposable.dispose();
  });

  it("carries a hosted action to the file action host for the surface that shows the path", () => {
    const remove = setFileSurface(standaloneWorkbenchScope, () => ({
      targetOf: (path) => target(path),
    }));
    try {
      runFileCommand("copyLink", { path: "src/a.ts" });
      const [request] = useFileActionStore.getState().pending;
      expect(request?.command).toBe("copy-link");
      expect(request?.target.relativePath).toBe("src/a.ts");
    } finally {
      remove();
    }
  });

  it("refuses a path no mounted surface shows", () => {
    const remove = setFileSurface(standaloneWorkbenchScope, () => ({
      targetOf: () => null,
    }));
    try {
      expect(() => runFileCommand("copyPath", { path: "src/a.ts" })).toThrow(
        /the file is not open here/,
      );
      expect(useFileActionStore.getState().pending).toEqual([]);
    } finally {
      remove();
    }
  });

  it("keeps a segment that only starts or ends with dots", () => {
    expect(fileArgs("omnigent.files.copyPath", { path: "src/..config/a." }).path).toBe(
      "src/..config/a.",
    );
  });

  it("refuses a path two sessions' surfaces both show in the mount", () => {
    const removeFirst = setFileSurface(standaloneWorkbenchScope, () => ({
      targetOf: (path) => target(path),
    }));
    const removeSecond = setFileSurface(standaloneWorkbenchScope, () => ({
      targetOf: (path) => target(path, { conversationId: "s2" }),
    }));
    try {
      expect(() => runFileCommand("copyPath", { path: "src/a.ts" })).toThrow(
        /more than one session here shows the path/,
      );
      expect(useFileActionStore.getState().pending).toEqual([]);
    } finally {
      removeSecond();
      removeFirst();
    }
  });

  it("runs a path two surfaces of one session show, one not knowing its host yet", () => {
    const removeFirst = setFileSurface(standaloneWorkbenchScope, () => ({
      targetOf: (path) => target(path, { hostId: null }),
    }));
    const removeSecond = setFileSurface(standaloneWorkbenchScope, () => ({
      targetOf: (path) => target(path),
    }));
    try {
      runFileCommand("copyPath", { path: "src/a.ts" });
      expect(useFileActionStore.getState().pending).toHaveLength(1);
    } finally {
      removeSecond();
      removeFirst();
    }
  });

  it("refuses with no surface at all", () => {
    expect(() => runFileCommand("reveal", { path: "src/a.ts" })).toThrow(/not open here/);
  });

  it("runs a surface-only open on the surface that offers it, with the path and folder flag", () => {
    const opened: [string, boolean][] = [];
    const remove = setFileSurface(standaloneWorkbenchScope, () => ({
      targetOf: () => null,
      opens: {
        openInNewTab: (path, directory) => {
          opened.push([path, directory]);
          return true;
        },
      },
    }));
    try {
      runFileCommand("openInNewTab", { path: "src/a.ts" });
      expect(opened).toEqual([["src/a.ts", false]]);
    } finally {
      remove();
    }
  });

  it("refuses a surface-only open that no surface offers", () => {
    expect(() => runFileCommand("openAsRoot", { path: "src" })).toThrow(/not open here/);
  });

  it("refuses a target that leaves the workspace, even when a surface offers it", () => {
    const remove = setFileSurface(standaloneWorkbenchScope, () => ({
      targetOf: (path) => target(path, { relativePath: null, absolutePath: "/elsewhere/x" }),
    }));
    try {
      expect(() => runFileCommand("copyLink", { path: "/elsewhere/x" })).toThrow(
        /outside the workspace/,
      );
      expect(useFileActionStore.getState().pending).toEqual([]);
    } finally {
      remove();
    }
  });

  it("refuses an unknown name", () => {
    expect(() => runFileCommand("nope", { path: "a" })).toThrow(/no such file command/);
  });

  it("keeps the manifest's menu entries and the row commands in step", () => {
    const { contributions } = parseContributions(filesManifest.name, filesManifest.contributes, {
      builtIn: true,
    });
    const rows = contributions.menus["explorer/context"] ?? [];
    expect(rows.map((entry) => entry.command)).toEqual(
      FILE_ROW_COMMANDS.map((row) => fileCommandId(row.name)),
    );
    expect(rows.map((entry) => entry.when?.source)).toEqual(
      FILE_ROW_COMMANDS.map((row) => row.key),
    );
  });
});
