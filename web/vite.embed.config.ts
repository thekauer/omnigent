// Intermediate library build for the embeddable Omnigent island.
//
// This is a PRE-BUNDLE step, not the final artifact. Vite bundles web and
// ALL of its own dependencies (monaco, shiki, xterm, tiptap, react-query, …)
// into an ESM entry (`dist-embed/omnigent-embed.js`) plus a `chunks/` tree of
// code-split chunks (web's natural `import()` boundaries are PRESERVED, so
// Monaco / shiki language grammars / mermaid diagrams stay lazy) and one scoped
// stylesheet (`dist-embed/omnigent-embed.css`). The universe monolith then
// ingests this graph into its OWN rspack graph (see
// `webapp/web/js/genai/omnigent/embed/loadOmnigentEmbed.ts` + the
// `@omnigent/embed` alias in `app.rsbuild.config.ts`) and emits the FINAL
// hashed/CDN chunks. So Vite owns web's dependency resolution; rspack owns
// chunking, hashing, and serving.
//
// Only React/ReactDOM, react/jsx-runtime, and react-router(-dom) are left as
// BARE externals (not bundled, not shimmed). rspack resolves these bare
// specifiers to the host monolith's own copies (React 18 / react-router 6.4.1,
// matching web), so there is a single React instance and a single
// react-router instance shared with the host — no `__OMNIGENT_SHARED__`, no MF.
// @tanstack/react-query is BUNDLED (the embed owns its own QueryClient now; see
// `embed.tsx`). Standalone (`main.tsx` / `vite.config.ts`) is unaffected.
//
// The CSS is post-processed to prefix every selector with `.omnigent-app` so
// Tailwind's preflight and base resets cannot leak out and clobber the host's
// chrome. `:root` / `html` / `body` are remapped onto the scope root itself.

import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import postcss, { rule as postcssRule } from "postcss";
import { defineConfig, transformWithOxc, type Plugin } from "vite";
import { EMBED_INNER_MARKER } from "./src/theme/themeCss.ts";
import { DEFAULT_TOKENS } from "./src/theme/tokens/registry.ts";
import { workerBuildOptions } from "./vite.workerExports";

const SCOPE = ".omnigent-app";

// The theme tokens standalone registers with `@property` (see `TokenSyntax`). A
// registration is document-global and cannot be scoped: in the embed it would
// retype the host page's own `--ui-*` variables (`--ui-elevation: high` on a host
// element would read 0). The embed drops them; its tokens stay unregistered and
// compute to their `calc()` text, which renders identically. Tailwind's own
// `--tw-*` registrations are unaffected, and so are the internal `omnigent-` tokens
// marked `registerInEmbed` (the elevation guard), whose names no host page uses.
const REGISTERED_TOKEN_PROPERTIES = new Set(
  DEFAULT_TOKENS.filter((token) => token.syntax && !token.registerInEmbed).map(
    (token) => `--${token.id}`,
  ),
);

/** Split a selector list on top-level commas (ignoring commas inside () or []). */
function splitTopLevel(selectorList: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of selectorList) {
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim() !== "") parts.push(current);
  return parts;
}

// The embed's inner root: the scope root's only child, the element that carries the
// `dark` class (and the Radix portal root, so overlays are inside it too). `:where()`
// keeps the marker out of the specificity, so a rule moved onto it keeps the weight it
// had on the scope root.
const INNER = `:where([${EMBED_INNER_MARKER}])`;

/** The first compound selector of `selector` (up to a top-level combinator) and the rest. */
function splitFirstCompound(selector: string): [string, string] {
  let depth = 0;
  for (let index = 0; index < selector.length; index++) {
    const ch = selector[index]!;
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0 && /[\s>+~]/.test(ch)) {
      return [selector.slice(0, index), selector.slice(index)];
    }
  }
  return [selector, ""];
}

/** A compound's top-level mode tests (`.dark`, `:not(.dark)`) and the compound without them. */
function takeModeTests(compound: string): [string[], string] {
  const modes: string[] = [];
  let others = "";
  let depth = 0;
  for (let index = 0; index < compound.length;) {
    const rest = compound.slice(index);
    const mode = depth === 0 ? rest.match(/^(?::not\(\.dark\)|\.dark(?![\w-]))/)?.[0] : undefined;
    if (mode) {
      modes.push(mode);
      index += mode.length;
      continue;
    }
    const ch = compound[index]!;
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    others += ch;
    index++;
  }
  return [modes, others];
}

/**
 * A root selector's compound, `:root`/`html`/`body` already dropped, on the embed's
 * roots. Standalone the document root carries the theme's mode class, so `:root.dark` and
 * `:root:not(.dark) .x` test it there; embedded, the scope root never has the class (a
 * host page's `.dark` rules must not reach it), its child the inner root does. So a mode
 * test moves to the inner root (`.omnigent-app > [inner]:not(.dark) .x`), where it holds
 * for the app and for everything portaled into the inner root. The other conditions
 * (`[data-theme]`, `[data-omni-*]`, `[data-omni-theme]`, the shell attributes) stay on
 * the scope root: the theme ones are stamped on both roots (`getThemeRoots`), the shell
 * ones only on the scope root. One exception: a block for the root itself in light mode
 * (`:root:not(.dark) { … }`) stays on the scope root, its light fallback, which the inner
 * root inherits in light mode and overrides with the dark blocks in dark mode.
 */
function scopeRootSelector(rest: string): string {
  const [compound, tail] = splitFirstCompound(rest);
  const [modes, others] = takeModeTests(compound);
  // A mode test written another way (`:is(.dark)`, `:not(.dark, …)`) would still test
  // the scope root, which never has the class: fail the build rather than ship it.
  if (/\.dark(?![\w-])/.test(others)) {
    throw new Error(
      `scope-omnigent: the root selector "${rest}" tests the theme mode in a form the embed ` +
        "scoping does not move to the inner root; write it as :root.dark or :root:not(.dark).",
    );
  }
  if (modes.length === 0 || (tail === "" && modes.every((mode) => mode === ":not(.dark)"))) {
    return `${SCOPE}${rest}`;
  }
  return `${SCOPE}${others} > ${INNER}${modes.join("")}${tail}`;
}

/**
 * The inner root's form of a root selector's compound (`:root`/`html`/`body` already
 * dropped) that `scopeRootSelector` leaves on the scope root itself, or null when the
 * selector already reaches the inner root or the elements under it. Same weight as the
 * scope root's form, a light block's `:not(.dark)` moved onto the inner root.
 */
function innerRootSelector(rest: string): string | null {
  const [compound, tail] = splitFirstCompound(rest);
  if (tail !== "") return null;
  const [modes, others] = takeModeTests(compound);
  if (modes.length > 0 && !modes.every((mode) => mode === ":not(.dark)")) return null;
  return `${SCOPE}${others} > ${INNER}${modes.join("")}`;
}

/**
 * A custom property's value is computed where it is declared, and its `var()`s with it;
 * an element under it inherits the result. Standalone a root block's aliases
 * (`--color-background: var(--background)`, `--ui-success-text: var(--success)`, …)
 * resolve on the document root, which carries the mode class. Embedded, the scope root
 * never carries it, so they resolved against the light tokens there and the dark inner
 * root inherited light values. Such a declaration is declared again on the inner root,
 * where the mode is, so it resolves there for the app and everything portaled into it;
 * the scope root keeps its own copy. Plain values need no copy (they inherit as they
 * are), and must not get one: the app writes some of them inline on the scope root (the
 * Appearance font size and family), which an inner-root rule would override.
 */
function redeclareAliasesOnInnerRoot(rule: postcss.Rule, selectors: readonly string[]): void {
  const inner = selectors.flatMap((selector) => {
    const rootMatch = selector.trim().match(/^(?::root|html|body)(?![\w-])(.*)$/);
    const scoped = rootMatch ? innerRootSelector(rootMatch[1]!) : null;
    return scoped ? [scoped] : [];
  });
  if (inner.length === 0) return;
  const aliases = rule.nodes.filter(
    (node): node is postcss.Declaration =>
      node.type === "decl" && node.prop.startsWith("--") && /var\(/i.test(node.value),
  );
  if (aliases.length === 0) return;
  rule.after(
    postcssRule({ selector: inner.join(", ") }).append(aliases.map((alias) => alias.clone())),
  );
}

// The app's own `::highlight()` names (see index.css). Scoped, each element would walk its ancestors to match them.
const APP_HIGHLIGHTS = new Set([
  "::highlight(md-preview-search)",
  "::highlight(md-preview-search-current)",
  "::highlight(diff-review-find-current)",
]);

export function prefixSelector(selector: string): string {
  // Tailwind's dark variants must not inherit a dark ancestor from the host.
  const s = selector.trim().replaceAll(":is(.dark *)", `:is(${SCOPE} .dark *)`);
  if (s === "" || s.startsWith(SCOPE)) return s;
  // Root-level selectors collapse onto the scope element itself, mode tests onto the
  // inner root.
  const rootMatch = s.match(/^(?::root|html|body)(?![\w-])(.*)$/);
  if (rootMatch) {
    return scopeRootSelector(rootMatch[1]!);
  }
  if (APP_HIGHLIGHTS.has(s)) return s;
  return `${SCOPE} ${s}`;
}

const scopePlugin = (): postcss.Plugin => ({
  postcssPlugin: "scope-omnigent",
  // Flatten `@layer` so embed rules become UNLAYERED. Tailwind v4 emits its
  // utilities inside `@layer utilities`, but the host monolith's base rules
  // (e.g. `body h2`) are unlayered — and in the cascade, unlayered styles ALWAYS
  // beat layered ones regardless of specificity. That let `body h2` override a
  // scoped utility like `.omnigent-app .text-[11px]`. Since every embed rule is
  // already scoped under `.omnigent-app`, we don't need layers for internal
  // ordering; dropping them makes the embed compete on specificity, which it
  // wins (`.omnigent-app .util` ≥ host's typical element selectors).
  AtRule(atRule) {
    if (atRule.name === "property") {
      if (REGISTERED_TOKEN_PROPERTIES.has(atRule.params.trim())) atRule.remove();
      return;
    }
    if (atRule.name !== "layer") return;
    // Tailwind's `@property` fallback for browsers without it sets each registered
    // property's initial value on the root; the dropped token registrations go too.
    if (atRule.params === "properties") {
      atRule.walkDecls((declaration) => {
        if (REGISTERED_TOKEN_PROPERTIES.has(declaration.prop)) declaration.remove();
      });
    }
    // Statement form `@layer a, b, c;` (no body) — just delete the declaration.
    if (!atRule.nodes) {
      atRule.remove();
      return;
    }
    // Block form `@layer name { … }` — hoist its children in place.
    atRule.replaceWith(atRule.nodes);
  },
  Rule(rule) {
    const parent = rule.parent;
    // Leave @keyframes step selectors (0%, from, to) untouched.
    if (parent && parent.type === "atrule" && /keyframes$/i.test((parent as postcss.AtRule).name)) {
      return;
    }
    if (rule.selectors.every((sel) => sel.trim().startsWith(SCOPE))) return;
    const selectors = splitTopLevel(rule.selector);
    rule.selector = selectors.map(prefixSelector).join(", ");
    redeclareAliasesOnInnerRoot(rule, selectors);
  },
});
scopePlugin.postcss = true;

export function scopeCss(css: string): string {
  return postcss([scopePlugin()]).process(css, { from: undefined }).css;
}

// Some of web's bundled CJS deps (e.g. the `use-sync-external-store` shim
// pulled in transitively) do `var React = require("react")` at runtime. Because
// react/react-dom/react-router(-dom) are ESM EXTERNALS here, rolldown can't
// statically rewrite those CJS `require()` calls into the ESM imports — it
// routes them through its runtime `__require` helper, which in a browser (no
// global `require`) throws: `Calling \`require\` for "react" …`. (It also made
// rspack emit a `webpackEmptyContext` because the bare `require` token looks
// magic.)
//
// Fix: rewrite rolldown's `__require` helper so that, for our known externals,
// it returns the module that's ALREADY statically ESM-imported at the top of
// the bundle (rspack dedupes these to the host monolith's single React /
// react-router instance — same identity as the rest of the embed). We inject
// stable-named namespace imports and point the helper at them. Anything else
// still throws (no other external is `require()`d at runtime). This keeps the
// "single shared React" guarantee while making the CJS deps work in the browser.
function resolveExternalCjsRequire(externals: readonly string[]): Plugin {
  // Stable identifiers for the injected namespace imports (minifier-proof).
  const importName = (spec: string) => `__omnigentExt_${spec.replace(/[^a-zA-Z0-9]/g, "_")}`;

  // We anchor the patch on rolldown's own user-facing error STRING rather than
  // on the minifier-shaped `((x) => typeof require…` prefix. That string is
  // part of rolldown's documented behaviour (it links the user to the
  // bundling-cjs docs), so it's the most stable thing to key on — if it ever
  // changes, the locator below returns null, the per-build assertion fires, and
  // we get a loud, actionable failure instead of a silent runtime break.
  const HELPER_ERROR_MARKER = "Calling `require` for";
  // The helper assignment opens with `<var> = /* @__PURE__ */ ((<arg>) =>` and
  // the IIFE body closes with `})` after the throw. We locate the opener by
  // scanning back from the marker, and the closer by scanning forward.
  const HELPER_OPENER =
    /([A-Za-z_$][\w$]*)\s*=\s*\/\* @__PURE__ \*\/\s*\(\([A-Za-z_$][\w$]*\)\s*=>\s*typeof require[^]*$/;

  /**
   * Locate rolldown's `__require` helper assignment around the error marker.
   * Returns the [start, end) slice covering `<var> = …(function(){…throw…})`
   * plus the captured LHS variable name, or null if the shape is unrecognised.
   */
  function locateHelper(code: string): { start: number; end: number; varName: string } | null {
    const markerIdx = code.indexOf(HELPER_ERROR_MARKER);
    if (markerIdx === -1) return null;

    // Opener: the last `<var> = /* @__PURE__ */ ((x) => typeof require…` before
    // the marker. Search the prefix and take the final match.
    const opener = code.slice(0, markerIdx).match(HELPER_OPENER);
    if (!opener || opener.index === undefined) return null;
    const start = opener.index;
    const varName = opener[1];

    // Closer: the IIFE ends at the first `})` after the throw's marker.
    const closeIdx = code.indexOf("})", markerIdx);
    if (closeIdx === -1) return null;
    const end = closeIdx + 2;

    return { start, end, varName };
  }

  // rolldown emits the helper exactly once — in the entry (single-file build) or
  // in a shared runtime chunk (multi-chunk build). `renderChunk` runs per-chunk,
  // so most chunks won't contain it; we patch the one that does and assert at
  // the end that we patched exactly once.
  let patchedCount = 0;
  return {
    name: "resolve-external-cjs-require",
    enforce: "post",
    buildStart() {
      patchedCount = 0;
    },
    renderChunk(code) {
      const helper = locateHelper(code);
      if (!helper) return null;
      patchedCount++;

      const imports = externals
        .map((spec) => `import * as ${importName(spec)} from ${JSON.stringify(spec)};`)
        .join("\n");
      const table = externals
        .map((spec) => `${JSON.stringify(spec)}: ${importName(spec)}`)
        .join(", ");

      // Replace the helper with a function that resolves our externals from the
      // injected ESM namespaces (rspack dedupes those to the host's single React
      // / react-router). No `require` token survives, so rspack never sees a
      // magic require (no `webpackEmptyContext`); anything unexpected still
      // throws the same error rolldown would have.
      const replacement =
        `${helper.varName} = function(id) {\n` +
        `\tconst __omnigentExternals = { ${table} };\n` +
        `\tif (Object.prototype.hasOwnProperty.call(__omnigentExternals, id)) return __omnigentExternals[id];\n` +
        `\tthrow Error("Calling \`require\` for \\"" + id + "\\" in an environment that doesn't expose the \`require\` function.");\n` +
        `}`;

      const next =
        imports + "\n" + code.slice(0, helper.start) + replacement + code.slice(helper.end);
      return { code: next, map: null };
    },
    generateBundle() {
      if (patchedCount !== 1) {
        throw new Error(
          `resolve-external-cjs-require: expected to patch rolldown's __require helper exactly once, but patched it ${patchedCount} times. ` +
            `The runtime shim shape or chunking changed and the external CJS require fix would silently break. ` +
            `Re-check locateHelper() against the current rolldown output.`,
        );
      }
    },
  };
}

// The host's process shim can make rspack miscompile Monaco's guarded Node
// detection. Resolve the browser-only embed's process reference before rebundling.
export function forceMonacoBrowserPlatform(): Plugin {
  return {
    name: "force-monaco-browser-platform",
    enforce: "pre",
    transform(code, id) {
      if (!id.endsWith("/monaco-editor/esm/vs/base/common/platform.js")) return;
      return transformWithOxc(code, id, {
        define: { process: "undefined" },
        sourcemap: true,
      });
    },
  };
}

// The worker asset then inherits the regular CDN publicPath and `new Worker(<cross-origin URL>)`
// throws a SecurityError under managed omnigent — breaking BOTH the pdf.js and Monaco
// module workers (pdf.js surfaced it first). Rewrite the construction back to the
// literal `new Worker(new URL("./asset", import.meta.url), …)` so rspack treats it
// as a worker chunk and serves it same-origin. Standalone Vite is unaffected (the
// literal is what it resolves to anyway). Fails the build loudly if Vite's emitted
// shape changes, mirroring resolveExternalCjsRequire's assert contract.
function inlineWorkerUrlForHost(): Plugin {
  // Vite injects the wrapper AFTER renderChunk, so we rewrite in generateBundle
  // where the final chunk code exists. Captures the inner asset specifier ($1,
  // quotes included). Anchored on `new Worker(` so plain asset `new URL(...)`
  // references (e.g. wasm), which fetch fine cross-origin, are left untouched.
  const VITE_WORKER_URL =
    /new Worker\(\s*new URL\(\s*(?:\/\*\s*@vite-ignore\s*\*\/\s*)?""\s*\+\s*new URL\(\s*("(?:[^"\\]|\\.)*")\s*,\s*import\.meta\.url\s*\)\.href\s*,\s*""\s*\+\s*import\.meta\.url\s*\)/g;
  return {
    name: "inline-worker-url-for-host",
    enforce: "post",
    generateBundle(_options, bundle) {
      let patchedCount = 0;
      for (const file of Object.values(bundle)) {
        if (file.type !== "chunk") continue;
        file.code = file.code.replace(VITE_WORKER_URL, (_m, spec: string) => {
          patchedCount++;
          return `new Worker(new URL(${spec}, import.meta.url)`;
        });
      }
      // The embed always builds the Monaco and pdf.js module workers through
      // `new Worker(new URL(..., import.meta.url))`; both share this shape. Zero
      // matches means Vite's worker emission changed and the rewrite rotted,
      // silently reintroducing the cross-origin worker break.
      if (patchedCount < 1) {
        let sample: string | undefined;
        for (const file of Object.values(bundle)) {
          if (file.type !== "chunk") continue;
          sample = file.code.match(/new Worker\([^;]{0,160}/)?.[0];
          if (sample) break;
        }
        throw new Error(
          "inline-worker-url-for-host: expected to rewrite Vite's worker-URL construction at least once, " +
            "but matched 0 times. Vite's worker emission shape changed — re-check the VITE_WORKER_URL pattern. " +
            `First 'new Worker(' seen: ${sample ?? "<none>"}`,
        );
      }
    },
  };
}

function scopeOmnigentCss(): Plugin {
  return {
    name: "scope-omnigent-css",
    enforce: "post",
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === "asset" && file.fileName.endsWith(".css")) {
          const css =
            typeof file.source === "string"
              ? file.source
              : Buffer.from(file.source).toString("utf8");
          file.source = scopeCss(css);
        }
      }
    },
  };
}

// Bare externals: web's React plumbing is NOT bundled. The host monolith's
// rspack resolves these specifiers to its own copies, so the embed shares the
// host's single React + react-router instance. Kept as bare strings (no shims,
// no globals) — rspack does the resolution at its build time.
const SHARED_EXTERNALS = [
  "react",
  "react-dom",
  "react/jsx-runtime",
  "react-router",
  "react-router-dom",
];

export default defineConfig({
  // `base: "./"` makes Vite reference the emitted Monaco worker via a RELATIVE
  // `new URL("./<worker>", import.meta.url)` (instead of an absolute
  // `/assets/...` string). Monaco is omnigent_ui's own dep, so Vite builds the
  // worker; the relative `new URL` then survives into the intermediate as a
  // module reference the monolith's rspack can resolve, re-emit, and
  // content-hash on its own CDN (see the `@omnigent/embed` wiring in
  // app.rsbuild.config.ts). rspack owns the FINAL hashed worker name.
  base: "./",
  plugins: [
    react(),
    tailwindcss(),
    scopeOmnigentCss(),
    resolveExternalCjsRequire(SHARED_EXTERNALS),
    forceMonacoBrowserPlatform(),
    inlineWorkerUrlForHost(),
  ],
  // Workers have no DOM, so they take a package's worker entry over its browser one.
  worker: workerBuildOptions,
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // React reads process.env.NODE_ENV; replace at build time so the bundle
  // runs in a host without a `process` global.
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  build: {
    outDir: path.resolve(__dirname, "./dist-embed"),
    emptyOutDir: true,
    cssCodeSplit: false,
    // Emit source maps so downstream bundlers embedding this build (e.g. the
    // Databricks monolith's rspack/webpack) can chain through to the original
    // src/** — without them, host-side error stack frames bottom out at
    // omnigent-embed.js:<line>. Consumed at the host build via source-map-loader.
    sourcemap: true,
    lib: {
      entry: path.resolve(__dirname, "./src/embed.tsx"),
      formats: ["es"],
    },
    rollupOptions: {
      // Bare externals — see SHARED_EXTERNALS. rspack resolves them to the
      // host's React/react-router; everything else is bundled by Vite here.
      external: SHARED_EXTERNALS,
      output: {
        // PRESERVE Vite's natural code-splitting: web already lazy-loads its
        // heaviest deps (`lazy(() => import("./MonacoCodeEditor"))`, shiki
        // language grammars, mermaid diagrams …). We DON'T inline those — Vite
        // emits the entry plus a `chunks/` tree of dynamic-import chunks, and the
        // monolith's rspack follows those `./chunks/*` imports into ITS OWN graph
        // and re-chunks/hashes/CDN-serves them (the entry is the only eager load;
        // Monaco etc. stay lazy). Stable, unhashed names here — rspack does the
        // FINAL content-hashing downstream. The Monaco worker + wasm assets are
        // emitted under `assets/` and re-emitted by rspack.
        entryFileNames: "omnigent-embed.js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: (assetInfo) => {
          const name = assetInfo.names?.[0] ?? "";
          return name.endsWith(".css") ? "omnigent-embed.css" : "assets/[name].[ext]";
        },
      },
    },
  },
});
