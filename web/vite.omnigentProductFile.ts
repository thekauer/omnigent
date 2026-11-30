// Dev-server override of the build's product file (`web/product.json`).
//
// OMNIGENT_PRODUCT_JSON names a product file (`{ "theme": ..., "settings": ..., "layout": ... }`)
// that the dev server serves in place of `web/product.json`, as the web's middle product source
// (an embed's `product` prop over it, the server's `/v1/info` blocks under it). It lets a dev
// server against a server whose config you don't control show a product's theme, settings and
// layout. The file must hold a JSON object; the web checks each field as it checks
// `web/product.json`. An edit reloads the page; a file that stops parsing keeps the last good
// contents with an error. Serving only: builds and tests read `web/product.json` as before.

import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { normalizePath, type Plugin } from "vite";

export const PRODUCT_FILE_ENV = "OMNIGENT_PRODUCT_JSON";
/** The web module whose value the override replaces. */
export const BUILD_PRODUCT_FILE_MODULE = "src/product/buildProductFile.ts";
/** Larger than any product file the web's budgets would keep. */
export const PRODUCT_FILE_MAX_BYTES = 4 * 1024 * 1024;

export interface ProductFileDevOptions {
  /** The product file; defaults to `$OMNIGENT_PRODUCT_JSON`. Empty means none. */
  path?: string;
  /** Skip the startup line naming the file. */
  quiet?: boolean;
}

/** Reads and checks a product file; throws with the reason when it can't be used. */
export function readProductFile(file: string): Record<string, unknown> {
  let size: number;
  try {
    size = statSync(file).size;
  } catch (error) {
    throw new Error(`${PRODUCT_FILE_ENV}: cannot read ${file}: ${(error as Error).message}`, {
      cause: error,
    });
  }
  if (size > PRODUCT_FILE_MAX_BYTES) {
    throw new Error(
      `${PRODUCT_FILE_ENV}: ${file} is ${size} bytes, over ${PRODUCT_FILE_MAX_BYTES}`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${PRODUCT_FILE_ENV}: ${file} is not valid JSON: ${(error as Error).message}`, {
      cause: error,
    });
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${PRODUCT_FILE_ENV}: ${file} must hold a JSON object`);
  }
  return parsed as Record<string, unknown>;
}

/** The module source that stands in for `buildProductFile.ts`. */
export function productFileModule(contents: Record<string, unknown>): string {
  return `export const BUILD_PRODUCT_FILE = JSON.parse(${JSON.stringify(JSON.stringify(contents))});\n`;
}

export function omnigentProductFileDev(options: ProductFileDevOptions = {}): Plugin {
  const configured = options.path ?? process.env[PRODUCT_FILE_ENV] ?? "";
  // Vitest serves through this config too; its runs keep the build's file unless given a path.
  const enabled = configured !== "" && (options.path !== undefined || !process.env.VITEST);
  const file = path.resolve(configured);
  let modulePath = "";
  let contents: Record<string, unknown> = {};

  return {
    name: "omnigent-product-file-dev",
    apply: "serve",
    enforce: "pre",
    configResolved(config) {
      if (!enabled) return;
      modulePath = normalizePath(path.resolve(config.root, BUILD_PRODUCT_FILE_MODULE));
      contents = readProductFile(file);
      if (!options.quiet) config.logger.info(`[omnigent-product] product file: ${file}`);
    },
    load(id) {
      if (!enabled || normalizePath(id.split("?")[0]!) !== modulePath) return null;
      return productFileModule(contents);
    },
    configureServer(server) {
      if (!enabled) return;
      server.watcher.add(file);
      const reload = (changed: string) => {
        if (path.resolve(changed) !== file) return;
        try {
          contents = readProductFile(file);
        } catch (error) {
          server.config.logger.error(
            `[omnigent-product] ${(error as Error).message}; keeping the last good contents`,
          );
          return;
        }
        for (const module of server.moduleGraph.getModulesByFile(modulePath) ?? []) {
          server.moduleGraph.invalidateModule(module);
        }
        server.ws.send({ type: "full-reload" });
      };
      server.watcher.on("change", reload);
      server.watcher.on("add", reload);
    },
  };
}
