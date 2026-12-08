// The dev plugin's `contributes.icons`: each declared SVG sanitized, capped and served by
// exact allow-list; refused files are warnings and are not servable.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { readDevExtension } from "../../vite.omnigentExtensions";

let workspace: string;
let folder: string;

function write(file: string, content: string): void {
  mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
  writeFileSync(path.join(folder, file), content);
}

beforeAll(() => {
  workspace = mkdtempSync(path.join(tmpdir(), "omnigent-icon-ext-test-"));
  folder = path.join(workspace, "fixture-icons");
  write(
    "package.json",
    JSON.stringify({
      name: "fixture-icons",
      publisher: "acme",
      version: "1.0.0",
      engines: { omnigent: "^0.24.0" },
      browser: "./src/extension.js",
      activationEvents: ["onStartupFinished"],
      contributes: {
        icons: {
          "acme.fixture-icons.swap": { description: "Swap", default: "./icons/swap.svg" },
          "acme.fixture-icons.big": { default: "./icons/big.svg" },
          "acme.fixture-icons.html": { default: "./icons/page.svg" },
          "acme.fixture-icons.missing": { default: "./icons/none.svg" },
          "other.ext.icon": { default: "./icons/other.svg" },
        },
      },
    }),
  );
  write("src/extension.js", "export function activate() {}\n");
  write(
    "icons/swap.svg",
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" onload="x()"><script>x()</script><path d="M0 0h24v24H0z"/></svg>',
  );
  write(
    "icons/big.svg",
    `<svg xmlns="http://www.w3.org/2000/svg"><desc>${"x".repeat(20_000)}</desc></svg>`,
  );
  write("icons/page.svg", "<html><body>not an svg</body></html>");
  write("icons/other.svg", '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
});

afterAll(() => rmSync(workspace, { recursive: true, force: true }));

describe("dev plugin contributes.icons", () => {
  it("serves the sanitized SVG of each valid icon, and only those", () => {
    const result = readDevExtension(folder);
    if ("error" in result) throw new Error(result.error);
    const files = result.extension.files ?? {};
    expect(Object.keys(files)).toEqual(["icons/swap.svg"]);
    const swap = files["icons/swap.svg"];
    expect(swap?.kind).toBe("asset");
    if (swap?.kind !== "asset") return;
    expect(swap.type).toBe("image/svg+xml");
    expect(swap.url).toMatch(
      /^\/__omnigent\/extension-assets\/acme\.fixture-icons\/[0-9a-f]{8}\/icons\/swap\.svg$/,
    );
    const body = new TextDecoder().decode(result.assets.get(swap.url)?.body);
    expect(body).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>',
    );
    expect(result.assets.size).toBe(1);
    const warnings = result.warnings.join("\n");
    expect(warnings).toMatch(/icons\/big\.svg is larger than 16384 bytes/);
    expect(warnings).toMatch(/icons\/page\.svg: the root element is not <svg>; not served/);
    expect(warnings).toMatch(/icons\/none\.svg does not exist/);
    expect(warnings).not.toMatch(/other\.svg/);
  });
});
