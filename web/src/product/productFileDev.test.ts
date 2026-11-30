// The dev server's product file override (OMNIGENT_PRODUCT_JSON): the file's contents stand in
// for the build's `web/product.json`, a bad file fails startup, and an edit reloads the page.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  BUILD_PRODUCT_FILE_MODULE,
  omnigentProductFileDev,
  PRODUCT_FILE_MAX_BYTES,
  productFileModule,
  readProductFile,
} from "../../vite.omnigentProductFile";

const PRODUCT = {
  settings: { defaults: { "workbench.view.defaultHidden": ["omnigent.newSession"] } },
  theme: { default: "acme.paper" },
};

let workspace: string;
let root: string;
const servers: ViteDevServer[] = [];

beforeAll(() => {
  workspace = mkdtempSync(path.join(tmpdir(), "omnigent-product-file-"));
  root = path.join(workspace, "app");
  mkdirSync(path.join(root, path.dirname(BUILD_PRODUCT_FILE_MODULE)), { recursive: true });
  writeFileSync(
    path.join(root, BUILD_PRODUCT_FILE_MODULE),
    "export const BUILD_PRODUCT_FILE = undefined;\n",
  );
  writeFileSync(path.join(root, "index.html"), "<!doctype html>");
});

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

afterAll(() => {
  rmSync(workspace, { recursive: true, force: true });
});

function writeProduct(name: string, text: string): string {
  const file = path.join(workspace, name);
  writeFileSync(file, text);
  return file;
}

async function serve(file: string): Promise<ViteDevServer> {
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    server: { port: 0, host: "127.0.0.1", watch: null },
    plugins: [omnigentProductFileDev({ path: file, quiet: true })],
  });
  servers.push(server);
  return server;
}

/** The value the served module exports. */
async function servedValue(server: ViteDevServer): Promise<unknown> {
  const result = await server.transformRequest(`/${BUILD_PRODUCT_FILE_MODULE}`);
  const match = /JSON\.parse\(("(?:[^"\\]|\\.)*")\)/.exec(result?.code ?? "");
  return match ? JSON.parse(JSON.parse(match[1]!) as string) : undefined;
}

describe("readProductFile", () => {
  it("reads a JSON object", () => {
    expect(readProductFile(writeProduct("ok.json", JSON.stringify(PRODUCT)))).toEqual(PRODUCT);
  });

  it("refuses a missing file, bad JSON, a non-object and an oversized file", () => {
    expect(() => readProductFile(path.join(workspace, "missing.json"))).toThrow(/cannot read/);
    expect(() => readProductFile(writeProduct("bad.json", "{"))).toThrow(/not valid JSON/);
    expect(() => readProductFile(writeProduct("array.json", "[]"))).toThrow(/a JSON object/);
    expect(() => readProductFile(writeProduct("null.json", "null"))).toThrow(/a JSON object/);
    const big = writeProduct("big.json", `{"x":"${"a".repeat(PRODUCT_FILE_MAX_BYTES)}"}`);
    expect(() => readProductFile(big)).toThrow(/bytes, over/);
  });
});

describe("productFileModule", () => {
  it("exports the contents, whatever characters they hold", () => {
    const contents = { name: "</script> \"'`${x}" };
    const code = productFileModule(contents);
    const exported = new Function(
      `${code.replace("export const", "const")} return BUILD_PRODUCT_FILE;`,
    )();
    expect(exported).toEqual(contents);
  });
});

describe("the dev server", () => {
  it("serves the product file in place of the build's", async () => {
    const server = await serve(writeProduct("served.json", JSON.stringify(PRODUCT)));
    expect(await servedValue(server)).toEqual(PRODUCT);
  });

  it("leaves the module alone without a file", async () => {
    const server = await serve("");
    const result = await server.transformRequest(`/${BUILD_PRODUCT_FILE_MODULE}`);
    expect(result?.code).toContain("undefined");
    expect(result?.code).not.toContain("JSON.parse");
  });

  it("fails startup on a file it can't use", async () => {
    await expect(serve(writeProduct("broken.json", "{"))).rejects.toThrow(/not valid JSON/);
  });

  it("reloads the page on an edit and keeps the last good contents on a bad one", async () => {
    const file = writeProduct("edited.json", JSON.stringify(PRODUCT));
    const server = await serve(file);
    expect(await servedValue(server)).toEqual(PRODUCT);
    const send = vi.spyOn(server.ws, "send");
    const error = vi.spyOn(server.config.logger, "error").mockImplementation(() => {});

    const edited = { layout: { hiddenParts: ["statusbar"] } };
    writeFileSync(file, JSON.stringify(edited));
    server.watcher.emit("change", file);
    expect(send).toHaveBeenCalledWith({ type: "full-reload" });
    expect(await servedValue(server)).toEqual(edited);

    send.mockClear();
    writeFileSync(file, "{ not json");
    server.watcher.emit("change", file);
    expect(send).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/keeping the last good contents/));
    expect(await servedValue(server)).toEqual(edited);

    send.mockClear();
    server.watcher.emit("change", path.join(workspace, "other.json"));
    expect(send).not.toHaveBeenCalled();
  });
});
