import { afterEach, describe, expect, it, vi } from "vitest";

import changesManifest from "@/builtinExtensions/omnigent.changes/package.json";
import { CommandRegistry } from "@/vscodeExtensions/commands";
import { standaloneWorkbenchScope } from "@/workbench/workbenchScope";
import {
  REVIEW_FILE_COMMANDS,
  registerReviewFileCommands,
  reviewPathArg,
  runReviewFileCommand,
  setReviewFileMenu,
} from "./reviewFileCommands";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("reviewPathArg", () => {
  it("reads { path }", () => {
    expect(reviewPathArg("omnigent.scm.copyPath", { path: "src/a.ts" })).toBe("src/a.ts");
  });

  it.each([[undefined], [{}], [{ path: "" }], [{ path: 3 }], [{ path: "x".repeat(4097) }]])(
    "refuses %o",
    (args) => {
      expect(() => reviewPathArg("omnigent.scm.copyPath", args)).toThrow(TypeError);
    },
  );
});

describe("runReviewFileCommand", () => {
  it("runs the row the review offers for the path", () => {
    const run = vi.fn();
    const remove = setReviewFileMenu("src/a.ts", {}, standaloneWorkbenchScope, () => [
      { name: "copyPath", disabled: false, run },
    ]);
    try {
      runReviewFileCommand("omnigent.scm.copyPath", "copyPath", { path: "src/a.ts" });
      expect(run).toHaveBeenCalledOnce();
    } finally {
      remove();
    }
  });

  it("refuses a row disabled now, without running it", () => {
    const run = vi.fn();
    const remove = setReviewFileMenu("src/a.ts", {}, standaloneWorkbenchScope, () => [
      { name: "openOnCodeHost", disabled: true, run },
    ]);
    try {
      expect(() =>
        runReviewFileCommand("omnigent.scm.openOnCodeHost", "openOnCodeHost", { path: "src/a.ts" }),
      ).toThrow(/can't do this now/);
      expect(run).not.toHaveBeenCalled();
    } finally {
      remove();
    }
  });

  it("refuses a path no open review offers, and a row it doesn't offer", () => {
    expect(() =>
      runReviewFileCommand("omnigent.scm.reveal", "reveal", { path: "src/missing.ts" }),
    ).toThrow(/not open in a review here/);
    const remove = setReviewFileMenu("src/b.ts", {}, standaloneWorkbenchScope, () => [
      { name: "copyPath", disabled: false, run: () => {} },
    ]);
    try {
      expect(() =>
        runReviewFileCommand("omnigent.scm.reveal", "reveal", { path: "src/b.ts" }),
      ).toThrow(/not open in a review here/);
    } finally {
      remove();
    }
  });

  it("refuses a name that is not a review command, and args without a path", () => {
    expect(() => runReviewFileCommand("omnigent.scm.nope", "nope", { path: "a" })).toThrow(
      /no such review command/,
    );
    expect(() => runReviewFileCommand("omnigent.scm.reveal", "reveal", {})).toThrow(TypeError);
  });

  it("refuses a path two reviews show in the mount, rather than guessing", () => {
    const first = setReviewFileMenu("src/d.ts", {}, standaloneWorkbenchScope, () => [
      { name: "copyPath", disabled: false, run: () => {} },
    ]);
    const second = setReviewFileMenu("src/d.ts", {}, standaloneWorkbenchScope, () => [
      { name: "copyPath", disabled: false, run: () => {} },
    ]);
    try {
      expect(() =>
        runReviewFileCommand("omnigent.scm.copyPath", "copyPath", { path: "src/d.ts" }),
      ).toThrow(/more than one review/);
    } finally {
      first();
      second();
    }
  });

  it("one review offering a path from two surfaces (its header and its row) is not ambiguous", () => {
    const review = {};
    const run = vi.fn();
    const first = setReviewFileMenu("src/e.ts", review, standaloneWorkbenchScope, () => [
      { name: "copyPath", disabled: false, run },
    ]);
    const second = setReviewFileMenu("src/e.ts", review, standaloneWorkbenchScope, () => [
      { name: "copyPath", disabled: false, run },
    ]);
    try {
      runReviewFileCommand("omnigent.scm.copyPath", "copyPath", { path: "src/e.ts" });
      expect(run).toHaveBeenCalledOnce();
    } finally {
      first();
      second();
    }
  });

  it("offers each file's latest rows (a surface's later actions run)", () => {
    let rows = [{ name: "copyPath", disabled: true, run: vi.fn() }];
    const remove = setReviewFileMenu("src/c.ts", {}, standaloneWorkbenchScope, () => rows);
    try {
      expect(() =>
        runReviewFileCommand("omnigent.scm.copyPath", "copyPath", { path: "src/c.ts" }),
      ).toThrow(/can't do this now/);
      const run = vi.fn();
      rows = [{ name: "copyPath", disabled: false, run }];
      runReviewFileCommand("omnigent.scm.copyPath", "copyPath", { path: "src/c.ts" });
      expect(run).toHaveBeenCalledOnce();
    } finally {
      remove();
    }
  });
});

describe("registerReviewFileCommands", () => {
  it("registers each review command as a built-in, with the commands the manifest names", () => {
    const commands = new CommandRegistry();
    const disposable = registerReviewFileCommands(commands);
    for (const { name } of REVIEW_FILE_COMMANDS) {
      expect(commands.has(`omnigent.scm.${name}`)).toBe(true);
    }
    const declared = changesManifest.contributes.commands
      .map((entry) => entry.command)
      .filter((id) => id.startsWith("omnigent.scm."));
    expect(declared.sort()).toEqual(
      REVIEW_FILE_COMMANDS.map(({ name }) => `omnigent.scm.${name}`).sort(),
    );
    disposable.dispose();
  });
});
