# Product config plan: one place for a product to shape the whole UI (Stage 5)

Status: Skipped (user decision 2026-12-07). Kept for reference; not planned.
Why: for the dev plugin it adds little, since `dev/product.json` already covers themes, settings,
layout and menus, and the rest would serve hypothetical other products.

Proposed, not yet reviewed. Nothing here is implemented. Stage 1 (theming) is
[theming_plan.md](theming_plan.md), Stage 2 (layout) is [layout_plan.md](layout_plan.md), Stage 3
(menus) is [menus_plan.md](menus_plan.md); the extension API is
[vscode_style_extensions.md](vscode_style_extensions.md).

## Stock parity

Stock Omnigent (no extension, no product file, no `product` prop, no server `product:` block)
looks and behaves as upstream's merge base `8761ccdae8`, held by `verify.sh --stock`. Every knob
this stage adds is a product field that is absent in stock; absent means today's behaviour. The
stage adds no Settings rows, palette rows, dialogs or other stock UI: a product shapes the UI
through JSON only.

## Status

The durable state to resume from. Update it in the same commit that lands each milestone.

| # | State | Notes |
|---|---|---|
| Plan | Proposed | 2026-12-07: waiting for the user's decisions (end of this doc). |
| PC0 to PC11 | Not started | |

## Context

- Roadmap: theming, layout and menus are done. This stage is **product config**: one documented,
  versioned place for a product to shape the whole UI. Stage 6 (the trusted React
  tier) is parked too and the menus follow-up ([menus_followup_plan.md](menus_followup_plan.md))
  is dropped (2026-12-07); current work is dev plugin features (chunk 2). No App Builder work.
- User rules that shape every choice: stock stays upstream's (`--stock`); customization is JSON or
  extensions, never new stock UI; VS Code and Theia models and names; generic (no
  deployment-specific names in the fork); lighter checks (targeted tests per milestone, the full
  suite and screens once per batch, one quick review); development cost carries little weight.
- **Delivery constraint.** The user's dev server proxies to a production Omnigent server, and
  sessions run the released `isaac omni`. Server and runner changes on `extensible-ui` reach the
  user only after upstream ships them; web changes reach the user at once (through
  `my-extensions/bin/omni-ui`, which serves `my-extensions/dev/product.json` as
  `OMNIGENT_PRODUCT_JSON`). The production server sends no `product` block on `/v1/info` today.
  So this plan is web first:

  | Piece | Reaches the user | Plan |
  |---|---|---|
  | Web parsing, merging, applying of every section | Now | PC1 to PC9 |
  | `web/product.json` and the dev server's product file | Now | The carrier of every section, new ones included |
  | The embed's `product` prop | Now (for embedders) | Same schema, highest source |
  | Server `product:` blocks (theme, settings, layout, menus) | After upstream ships | Kept as they are; no new per-section server loaders |
  | One generic server block for the whole schema | After upstream ships | PC11, an upstream proposal; the web already reads it if present |
  | Runner or `omni` CLI | Never needed | Nothing in this stage touches them |

## Findings: product config today

Paths are relative to the omnigent repo root unless they start with `my-extensions/`.

### Inventory

| Knob | Fields | Where (web) | Server | Merge across sources | Lock and failure | Scope | Budget |
|---|---|---|---|---|---|---|---|
| `product.theme` (theming M10) | `default`, `allowed`, `lockMode`, `lockedTokens`, `lockedOptions`, `lockedVariants`, `hidePicker`, `hideCustomizations` | `web/src/theme/productTheme.ts` (462 lines, own parser, merge, sources, boot) | `load_product_theme`, `server_config.py:380`; `ProductThemeInfo`, `app.py:278` | Each field from the highest source; locked maps per key; an empty list or map is no opinion | Per field fail open with a warning; `allowed` with no well-formed entry fails open on both sides; a locked token never falls to a lower layer | Window: every mount's prop merged, the later mount winning | `PRODUCT_THEME_MAX_CHARS` 131072, own cost (`productThemeCost`: JSON string length, 2 per map entry, 1 per allowed id) |
| `product.settings` (layout L8) | `defaults`, `locked` (any registered key), `lockedInvalid` (served form) | `web/src/product/productConfig.ts` (781 lines) into `configurationService.setPolicy` | `load_product_settings`, `server_config.py:567` | Per key, the highest source wins | A lock that can't be read, is over budget or past 500 entries still locks its key to the default (fail closed); a default fails open | Window (one settings document per origin; mounts merge) | `PRODUCT_SETTINGS_MAX_CHARS` 131072, `productValueCost`; depth 8, 2000 nodes, numbers 24 |
| `product.layout` (L6, L8, L9) | `hiddenParts`, `hiddenContainers`, `hiddenViews`, `containerOrder`, `lockViewLocations`, `breakpoints` | `productConfig.ts` (parse, merge), `web/src/workbench/productLayout.ts` (policy) | `load_product_layout`, `server_config.py:684` | `hidden*` the union; `lockViewLocations` true from any source; `containerOrder` and `breakpoints` from the highest | Each entry fails open with a warning | Per mount (`workbenchScope`) | `PRODUCT_LAYOUT_MAX_CHARS` 131072, id length + 1 |
| `product.menus` (MN6) | `hidden`, `closed` (served form), `hiddenCommands`, `replace`, `order`, `contributions`, `lock` | `web/src/menus/productMenus.ts` (697 lines), `productMenuRules.ts` | `load_product_menus`, `server_config.py:814` | `hidden`, `hiddenCommands`, `deny`, `lock` add up (`lock: true` wins); `replace`, `order` per key by precedence; differing `allow` lists close the menu | Fail closed (the table in the menus plan), settled gate for runs | Per mount | `PRODUCT_MENUS_MAX_CHARS` 131072, UTF-16, ASCII ids |
| Server `branding:` (upstream) | `app_name`, `heading`, `logos.main/loading/favicon`, `powered_by` | `web/src/lib/capabilities.ts:495`, `lib/branding.ts` | `load_branding_snapshot`, `/v1/branding/logo/*` | Only the server; a theme's `brand` section (`appName`, logo, favicon) is an override over it | Unset falls back to the defaults | Window | Name 64 characters, URL 2048 |
| Server `features` (upstream) | `features: { <FeatureKey>: bool }` | `capabilities.ts:56`, context keys `omnigent.serverFeature.<flag>` (`workbench/workbenchContext.ts`) | `app.state.feature_flags` | Only the server | Missing is off | Window | n/a |
| Host config (embed props) | `connectHostCommand`, `cliServerUrlSuffix`, `analytics`, `fetcher`, `serverIdentity`, `transformShareLink`, ... | `web/src/lib/host.ts:162` | none | Prop only | `connectHostCommand` with shell operators is ignored | Window (`setOmnigentHostConfig`) | n/a |
| Mount props | `basename`, `workbenchId`, `breakpoints`, `isDarkMode`, `sidebarConfig` | `web/src/embed.tsx:140` | none | `breakpoints` prop over `product.layout.breakpoints` | n/a | Per mount | n/a |

Shared plumbing:

| Piece | Today |
|---|---|
| Sources | Embed `product` prop > `web/product.json` (`product/buildProductFile.ts`, absent in git and in upstream builds) > server `/v1/info` `product` (snake_case). `OMNIGENT_PRODUCT_JSON` replaces the build file's module on the dev server only (`web/vite.omnigentProductFile.ts`, 4 MiB cap, keeps the last good file on a parse error, full reload on change) |
| Last-known server policy | Two stores: `omnigent:ui-product-theme-server` (not keyed by server) and `omnigent:ui-product-config-server@<server identity>` (settings, layout, menus; unidentified embedders in memory only). A failed probe keeps both; an answer without the block clears it |
| Boot | Two paths: `applyBootProductThemes` and `applyBootProductConfigs`; the embed creates two sources per mount (`createEmbedProductThemeSource`, `createEmbedProductConfigSource`) and two server calls |
| Hardening (all sections) | Own-data reads (no getters), null-prototype maps, `__proto__` as data, lone surrogates refused, UTF-16 counting equal on server and web, snake_case keys warned on the web and camelCase on the server |
| Schema and docs | No JSON schema for the product file, no `version`, no operator reference page: the fields are spread over three plan docs and `vscode_style_extensions.md` ("Product control: `product.menus`", "Stock parity") |
| Tests | `product/productConfig.test.ts`, `productFileDev.test.ts`, `theme/productTheme.test.ts`, `menus/productMenus.test.ts`, `productMenuRules.test.ts`, `productMenusParity.json` (a web and server parity corpus, menus only), `workbench/layoutValidation.test.tsx`, `embed.test.tsx`; pytest `test_server_config.py`, `test_openapi_drift.py`, the `/v1/info` tests of `test_app.py`; harness `--only-themes`, `--only-layout`, `--only-menus` |

### Inconsistencies

| # | Inconsistency | Effect |
|---|---|---|
| I1 | Theme flags (`hidePicker`, `hideCustomizations`, `lockMode`) take the highest source; `lockViewLocations` and menus `lock` are true from any source | A higher source can lift a lower source's theme lock but not its layout or menus lock |
| I2 | Theme `allowed` with no well-formed entry fails open; menus `allow` closes; theme `allowed` is the highest source's, menus' differing `allow` lists close | A restriction fails open in one section only |
| I3 | Layout `hidden*` entries fail open; menus `hidden` entries fail closed | Same kind of field, opposite failure |
| I4 | Theme is window scoped (later mount wins), settings window (merged), layout and menus per mount | Documented, but nowhere in one table |
| I5 | Four cost functions for one 131072 budget each | The server repeats each one; no total cap besides the dev file's 4 MiB |
| I6 | Two parsers' worth of `readBlock`, `ownEntries`, `Budget`, `isRecord`, snake-case warnings; two boot paths; two last-known stores, one not per server | Each fix lands twice (theming M10's and layout L8's validation rounds fixed the same classes) |
| I7 | Branding has no product source: only the server's `branding:` and a theme's `brand` | A product can rebrand only by shipping a theme or owning the server |
| I8 | Embed-only host config (`connectHostCommand`, `cliServerUrlSuffix`) has no `product.json` form | A standalone product build can't set the connect text |

### Gaps a product still hits

| Need | Today | Gap |
|---|---|---|
| App name, title, favicon, logos | Server `branding:` or a theme's `brand` | No `product.branding`; the document title is `appName` only |
| About, help and docs links | Hard-coded `https://omnigent.ai/...` in `pages/onboarding/CliInstallStep.tsx:39`, `ServerSelectStep.tsx:48`, `server-selector-v2.tsx:25`, `LandingFooter.tsx:21,27` | No way to point them at the product's docs or hide them |
| Connect-host text | `connectHostCommand` prop | Not in `product.json` (I8) |
| Hide a whole feature | Piecewise: `layout.hiddenContainers`, `menus.hiddenCommands`, `settings.locked` | No one switch per feature; routes stay reachable by URL |
| Server feature flags | Server only | A product can't narrow them in the web |
| Built-in extensions | Always on | No disable (VS Code can disable built-ins) |
| Third-party extension allow or deny | Per menu `contributions` only | No load-time allow list (VS Code `extensions.allowed`) |
| Preinstalled extensions | Built-ins in builds, dev paths in dev | No production loader for other extensions (on the extension API's "Later" list) |
| Keybinding defaults and locks | Built-in shortcut registry and `contributes.keybindings`; `hiddenCommands` removes keys | No product key rules; no user keybindings JSON exists, so nothing to lock |
| Welcome and landing content | `branding.heading`; `viewsWelcome` on `omnigent.newSession.landing`, `omnigent.chat.empty`, `omnigent.sideChat.empty` (extensions only) | No product welcome blocks |
| Product strings | None; no i18n layer in the web | No override of the handful of product-facing strings |
| Telemetry | The `analytics` host prop; standalone records nothing | Nothing to add: there is no telemetry to turn off |
| Embed prop vs `product.json` parity | Same four sections | Mount props and host fields have no JSON form; nothing checks the two stay equal |
| Validation | Console warnings at runtime | No schema, no check command, no list of effects (what was ignored, closed, locked to its default) |

## Findings: how others do it

| System | Model | Takeaway |
|---|---|---|
| VS Code `product.json` | One build-time JSON per distribution: `nameShort`, `nameLong`, `applicationName`, `extensionsGallery`, `builtInExtensions`, `extensionEnabledApiProposals`, `linkProtectionTrustedDomains`, `configurationDefaults` ([product.ts](https://github.com/microsoft/vscode/blob/main/src/vs/base/common/product.ts), [product.json](https://github.com/microsoft/vscode/blob/main/product.json)) | One file, typed by one interface (`IProductConfiguration`), read through `IProductService`; no per-field server |
| VS Code web embedder | `IWorkbenchConstructionOptions.productConfiguration` is mixed over the built-in product, `configurationDefaults` beside it ([web.main.ts](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/browser/web.main.ts), [workbench.ts](https://github.com/microsoft/vscode/blob/main/src/vs/code/browser/workbench/workbench.ts)) | Same as our embed prop over `web/product.json`: keep one schema for both |
| VS Code policies | A setting declares `policy`; values come from ADMX, MDM or Linux `policy.json`, lock the setting and show "managed by your organization"; `extensions.allowed` / `AllowedExtensions` is a publisher, id or version map with `*` ([policies](https://code.visualstudio.com/docs/enterprise/policies), [extensions](https://code.visualstudio.com/docs/enterprise/extensions)) | Our `settings.locked` is the policy layer; take `extensions.allowed`'s map format as is |
| Theia | `theia.frontend.config` in the app's `package.json`: `applicationName`, `defaultTheme` (`{ light, dark }`), `defaultIconTheme`, `preferences` (defaults, user settings override); baked into the bundle; `ApplicationShell.Options` for panel sizes through DI ([examples/browser/package.json](https://github.com/eclipse-theia/theia/blob/master/examples/browser/package.json), [application-shell.ts](https://github.com/eclipse-theia/theia/blob/master/packages/core/src/browser/shell/application-shell.ts)) | Static data for the frontend; code goes through DI modules (Stage 6's tier), not through the config |
| Code-OSS forks (VSCodium, Cursor, openvscode-server, code-server) | Each ships its own `product.json`: name, gallery (Open VSX), trusted domains, telemetry off ([openvscode-server product.json](https://github.com/gitpod-io/openvscode-server/blob/main/product.json)) | A product is mostly data; forks keep upstream code and swap the file |
| Eclipse Che `che-code` | A `/branding/product.json` overlay (`nameShort`, `nameLong`, `welcomePageTitle`, `icons.favicon`, `icons.welcome`, ...) plus `workbench-config.json` for `configurationDefaults` and the initial color theme ([che-code README](https://github.com/che-incubator/che-code/blob/main/README.md)) | Overlay over the base product: our `OMNIGENT_PRODUCT_JSON` is the same idea for dev |

## Goals

1. One `product` schema, versioned, with a generated JSON Schema, used unchanged by the embed prop,
   `web/product.json`, the dev server's file and (later) the server.
2. One merge, lock and fail-closed rule per kind of field, the same in every section, in one table.
3. One web implementation (`IProductService`-shaped): shared parsing, budgets, sources, boot,
   last-known store and diagnostics; sections register as descriptors.
4. Close the gaps above with data-only sections: branding, links, features, extensions,
   keybindings, welcome, strings, host.
5. A check command and dev-server diagnostics, so a product author sees every effect.
6. Migrate theme, settings, layout and menus onto it with no behaviour change and 0 px.
7. A seam for Stage 6 (trusted React from products and built-ins) that needs no schema break.

## Non-goals

- App Builder or any visual product editor.
- New stock UI (Settings rows, palette rows, dialogs, an About box). An About box is not in stock
  today; a product that wants one is Stage 6.
- A message catalog or i18n.
- A production loader for non-built-in extensions (`builtInExtensions` proper): needs the
  isolated extension host first.
- User keybindings JSON (a later, separate item).
- New per-section server loaders; runner or CLI changes.
- Telemetry settings (there is no telemetry in the web to configure).

## Proposed model

### One schema

`ProductConfiguration`, camelCase everywhere in the web (the server keeps snake_case for its
existing blocks, decision 7). Every field optional; absent means stock.

```jsonc
{
  "$schema": "<path or URL of web/product.schema.json>",
  "version": 1,
  "branding": {                       // new: over the server's branding: block
    "appName": "Acme Agents",
    "heading": "What should we build?",
    "logos": { "main": "/assets/acme.svg", "loading": null, "favicon": "/assets/acme.svg" },
    "poweredBy": true,
    "lock": false                     // true: a theme's brand can't override
  },
  "links": {                          // new: host link ids to https URLs, null hides the link
    "omnigent.links.install": "https://docs.acme.example/install",
    "omnigent.links.createServer": null
  },
  "strings": {                        // new: allowlisted product strings, plain text
    "omnigent.connectHost.description": "Run acme host on your machine."
  },
  "host": {                           // new: the JSON-safe host config fields
    "connectHostCommand": "acme-cli host --background",
    "cliServerUrlSuffix": "/api/agents"
  },
  "features": { "disabled": ["canvas", "workflows"] },        // new: narrows server flags
  "extensions": {                     // new
    "disabled": ["omnigent.canvas"],  // built-in extensions
    "allowed": { "acme": true, "*": false }                    // VS Code's extensions.allowed
  },
  "keybindings": [                    // new: VS Code keybindings.json rules, built-in tier
    { "key": "ctrl+shift+n", "command": "omnigent.newSession" },
    { "key": "ctrl+k", "command": "-workbench.action.showCommands" }
  ],
  "viewsWelcome": [                   // new: product welcome blocks on host ids
    { "view": "omnigent.newSession.landing", "contents": "[Read the guide](command:acme.openGuide)" }
  ],
  "theme": { },                       // unchanged
  "settings": { "defaults": { }, "locked": { } },              // unchanged
  "layout": { },                      // unchanged
  "menus": { }                        // unchanged
}
```

| Section | VS Code / Theia name it follows | Notes |
|---|---|---|
| `branding` | `nameShort`/`nameLong`, Che `icons`; Omnigent's server `branding:` names | Same keys as the server block, camelCase |
| `links` | VS Code's product links (`documentationUrl`, `releaseNotesUrl`, ...) | Ids, not one key per link, so adding a link is additive |
| `host` | `IWorkbenchConstructionOptions` fields | Only fields that are plain JSON; functions stay props |
| `features` | none (Omnigent's server flags) | Narrow only |
| `extensions.allowed` | VS Code `extensions.allowed` | Same format: publisher or id to `true`/`false`, `*` |
| `extensions.disabled` | VS Code disabling a built-in extension | Built-ins only |
| `keybindings` | `keybindings.json` (`-command` removes) | Same format |
| `viewsWelcome` | `contributes.viewsWelcome` | Product tier: may name host commands |
| `settings.defaults` / `.locked` | `configurationDefaults` / policies | Unchanged |

`version`: absent is 1. A higher version is parsed section by section (known fields apply,
unknown fields are diagnostics), so an older web never fails a newer file (decision 2).

Reserved for Stage 6, refused with a "Stage 6" diagnostic until then: `extensions.product`
(trusted product extensions) and `workbench.slots` (React slots).

### Kinds of field and the unified rules

Every field declares one kind in its descriptor; the kind decides merge and failure. Precedence
is always embed prop > build file (`web/product.json` or the dev server's file) > server.

| Kind | Fields | Merge | Malformed or over budget |
|---|---|---|---|
| Value | `theme.default`, `branding.appName`, `branding.heading`, `branding.logos.*`, `layout.containerOrder`, `layout.breakpoints`, `host.*`, `links.*` per id, `strings.*` per id | Highest source per key | Left out with a diagnostic (open) |
| Default map | `settings.defaults` | Per key, highest | Left out (open) |
| Lock map | `settings.locked`, `theme.lockedTokens`, `lockedOptions`, `lockedVariants`, `menus.replace` | Per key, highest | The key stays locked to its default, or the item hidden (closed) |
| Lock flag | `layout.lockViewLocations`, `menus.lock`, `theme.hidePicker`, `theme.hideCustomizations`, `branding.lock` | True from any source (OR) | Locked (closed) |
| Lock value | `theme.lockMode` | Highest source | Ignored with a diagnostic (no mode can be "closed") |
| Removal list | `layout.hidden*`, `menus.hidden`, `hiddenCommands`, `deny`, `features.disabled`, `extensions.disabled` | Union | Its scope closed (menus: today's table; layout and the new lists: decision 3) |
| Allow list | `theme.allowed`, `menus.contributions.*.allow`, `extensions.allowed` | Intersection: every source that sets one narrows | Closed: nothing allowed but built-ins |
| Ordered rules | `menus.order`, `keybindings`, `viewsWelcome` | Rules of every source, higher first | A bad rule left out (open) |

Rows that change today's behaviour (I1 `hidePicker`/`hideCustomizations` as OR, I2 `allowed` as
intersection and closed, I3 layout entries closed) apply only in PC4, after the zero-change
migration, if the user accepts decision 3. Until then each section keeps today's rule, and the
descriptor says which rule it uses.

One budget model: one cost function (`productValueCost`, UTF-16, the server's twin in Python),
one budget per section (131072 each, today's), a whole-file cap (1 MiB, under the dev file's
4 MiB), the shared limits (lists 200, maps 500, invalid locks 5000, depth 8, nodes 2000) unless a
section's descriptor narrows them. Existing per-section cost functions stay as the descriptor's
cost until PC4 proves the shared one drops nothing a product file of today keeps.

### Sources and precedence

| Source | Who | Reaches the user now | Read by |
|---|---|---|---|
| Embed `product` prop | The embedding product | Yes | `OmnigentApp` per mount |
| Mount and host props (`breakpoints`, `connectHostCommand`, ...) | The embedding product | Yes | Win over the same field in `product` |
| `web/product.json` | A product build | Yes (a build of the fork) | `buildProductFile.ts` |
| `OMNIGENT_PRODUCT_JSON` | The dev server | Yes (`omni-ui` serves `dev/product.json`) | Stands in for `web/product.json`; checked at start and on every change (PC3) |
| Server `/v1/info` `product` | The operator | After upstream ships | Today's four blocks; the generic block of PC11 when present |
| Extensions | Extension authors | Yes | Never set product fields; their `configurationDefaults` sit below `settings.defaults` |

The last-known server policy becomes one store per server identity for every section
(`omnigent:ui-product-server@<identity>`), read once from the two old keys and written only when
a product block arrives (stock writes nothing, as today; the old keys stay readable for one
release so a downgrade keeps its locks). A failed probe keeps it; an answer without a block
clears it.

### Per mount

| Section | Scope | Why |
|---|---|---|
| `theme`, `branding`, `settings` | Window; mounts merge (later mount wins a value, every mount's locks hold) | One document, one title and favicon, one settings document |
| `extensions`, `keybindings` | Window; mounts merge (removals and denials union, allow lists intersect) | One extension host and one key registry per window |
| `layout`, `menus`, `features`, `links`, `strings`, `viewsWelcome`, `host.connectHostCommand` | Per mount | Read where they are drawn; each mount's prop over the build's and the server's |

### The service

`web/src/product/productService.ts`, VS Code's `IProductService` in shape:

- `registerProductSection(descriptor)`: `{ id, version, kind table, parse, merge, scope:
  "window" | "mount", apply, schema }`. Theme, settings, layout and menus become descriptors over
  their existing parsers (PC1), the new sections follow.
- One boot (`applyBootProduct`), one embed source per mount (`createEmbedProductSource`), one
  server owner per mount, one settled signal (the menus' gate reads it).
- `getProduct()` (window) and `getProductFor(scope)` (mount) return the merged, frozen config;
  `onDidChangeProduct` fires with the changed section ids.
- Diagnostics: every parse returns `{ value, diagnostics: [{ source, path, severity, effect }] }`,
  `effect` one of `ignored`, `closed`, `lockedToDefault`, `truncated`. The console shows one
  group per source and load.

### Validation and diagnostics

| Tool | What |
|---|---|
| `web/product.schema.json` | Generated from the descriptors (`npm run product:schema`); a drift test like `test_openapi_drift.py`. `settings.defaults`/`.locked` property names and values come from the built-in manifests' configuration, with unknown keys allowed (an extension's) and flagged by the check. Any editor with `$schema` gets completion and hovers; no in-app editor (decision 17) |
| `npm run product:check -- <file> [--extension-dev-path <dir>]...` | A Node script running the same pure parsers: prints each diagnostic with its effect, the budget use per section, setting keys that no built-in or given extension registers, values their schema refuses, command, view, container and menu ids that nothing registers, and stock parity ("no field set" for an empty file). Exit code 1 on `closed` or `lockedToDefault` effects |
| Dev server | `omnigentProductFileDev` runs the check on start and on each change, prints the diagnostics in the terminal, and keeps the last good file as today |
| Runtime | The console group above; `inspect()` on settings already shows the product layer |
| Parity corpus | `web/src/product/productParity.json` (menus' corpus generalized): inputs and the expected parse, run by vitest and by pytest against the server's loaders |

### Extensions and products

| Question | Rule |
|---|---|
| Can an extension set product fields? | No. The product is the operator's or embedder's. An extension's `configurationDefaults` stays below `settings.defaults` |
| Disabled built-in (`extensions.disabled`) | Not activated: no contributions, commands, views, containers, menus, settings defaults; its routes redirect home; its server feature context keys false. Not disableable: `omnigent.workbench`, `omnigent.chat`, `omnigent.conversations`, `omnigent.sessions`, `omnigent.themes` (a diagnostic) |
| Third-party filter (`extensions.allowed`) | Checked when the host loads an extension (dev paths too): a refused one isn't activated, with a diagnostic naming the rule. Built-ins are never filtered (use `disabled`) |
| `features.disabled` | ANDs with the server's flags: the web treats the flag as off (UI gates, `omnigent.serverFeature.*` keys). It never turns a flag on, and the server still enforces its own |
| `keybindings` | Product rules sit between built-in shortcuts and extension keybindings; `-command` removes a built-in's key; `hiddenCommands` still wins |
| `viewsWelcome` | Product blocks draw before extensions' on the same host id, may name host commands, pass the same sanitizer |
| Reading the product | `omnigent.env.appName` (VS Code's) from the resolved branding; nothing else is exposed |

### Stage 6 seam

- Descriptors carry `tier: "data" | "trusted"`. Stage 5 registers data sections only; Stage 6
  adds trusted ones whose values may be code, accepted only from the embed prop and from product
  extensions, never from `/v1/info` or a JSON file's inline values.
- `extensions.product` (reserved) will list product extensions: trusted, may use `builtInItem`,
  `builtInView`, `builtInSubmenu` and React slots, as built-ins do today. Third parties stay data.
- `workbench.slots` (reserved) will name React slots the trusted tier fills (the top bar's
  workspace switcher and app grid, the account hover card, an About box), using the menus
  registry's `replace` and `hidden` for placement (Theia's `registerMenuNode` and
  `unregisterMenuAction`), so no second model.
- `menus.replace` with a product extension's command is already the seam for replacing built-in
  behaviour; Stage 6 only widens who may draw React.

## Migration of the existing sections

| Step | Change | Behaviour |
|---|---|---|
| M-a | Shared primitives into `product/productData.ts` (`readBlock`, `ownEntries`, `plainValue`, `Budget`, cost functions, snake-case warnings); `productTheme.ts`, `productConfig.ts`, `productMenus.ts` import them | None; existing tests unchanged |
| M-b | Descriptors for theme, settings, layout, menus wrapping today's parse and merge functions, each with today's rules | None; a randomized test compares old and new merges on generated configs |
| M-c | One boot, one embed source and one server owner per mount; the menus' settled gate on the service's signal | None; `embed.test.tsx`, `productConfig.test.ts`, `productTheme.test.ts` unchanged |
| M-d | One last-known store per server identity, read from both old keys | Same values applied; stock writes no key (`--stock` storage check) |
| M-e | Docs: one reference page `docs/extending/product_config.md` (fields, kinds table, scope, sources), the three plan docs and `vscode_style_extensions.md` link to it | Docs only |

Every step: 0 px, tokens, `layout.json` and `menus.json` identical, `--stock` 0 px.

## DevHub's `dev/product.json` in the new model

Today it carries only `settings.defaults` (hidden views, activity bar items and menu entries). In
the new model (with decisions 5 and 18 as recommended) the product holds what is DevHub's product
choice, and the `thekauer.dev` extension keeps its features, themes and commands:

```jsonc
{
  "$schema": "../../omnigent/web/product.schema.json",
  "version": 1,
  "branding": {
    "appName": "Omnigent",
    "logos": { "favicon": "<the mark>", "main": "<the mark>" }   // moved from the three themes' brand
  },
  "theme": { "default": "thekauer.dev/console" },
  "settings": {
    "defaults": {
      // moved from the extension's configurationDefaults:
      "workbench.activityBar.location": "default",
      "omnigent.secondarySideBar.autoHideBelow": 1180,
      "omnigent.quickOpen.commandMode": true,
      "omnigent.changes.showViewMode": true,
      "omnigent.reconnect.inlineProgress": true,
      "workbench.settings.showSettingsJsonEntry": true,
      "omnigent.workbench.persistViewState": true,
      // unchanged from today:
      "workbench.view.defaultHidden": ["omnigent.files.view", "omnigent.pull-requests.view",
        "omnigent.tasks.view", "omnigent.content-search.view"],
      "workbench.activityBar.hidden": ["omnigent.automations", "omnigent.canvas"],
      "workbench.menus.customizations": { "...": "today's five menus" }
    }
  }
}
```

The brand logo needs a product asset path the web can load: `product.json` assets are served from
the build's `assets/` (or, on the dev server, from a folder beside the product file through the
same allow-list as theme assets, PC5). The look is the same 0 px; `omni-ui --no-product` would then
show the extension's features on a stock product (today it keeps the opt-ins, since they are in
the extension).

## Milestones

Each is one or more commits on a worktree of `extensible-ui`, with review fixes in the same
commit. Lighter checks: targeted tests per milestone; the full vitest suite, `--screens
--token-dump --embed --compare`, `--stock` and one quick review once per batch (B1 after PC4, B2
after PC8, B3 after PC10). "0 px" as in the earlier plans.

| # | Milestone | Verified by |
|---|---|---|
| PC0 | Harness (`my-extensions/dev/verify/product.py`, `--only-product`): a dump `product.json` per selection (the merged config and diagnostics per mount, from a dev-only hook); fixture files `verify/fixtures/product-all.json` (every section) and `product-malformed.json` | The dumps for stock (empty), DevHub and the fixture; two runs identical |
| PC1 | Migration M-a to M-c: shared primitives, the four descriptors, one boot, source and server owner | Existing product, theme, menus, embed tests unchanged; the randomized old-vs-new merge test; `--only-product` identical |
| PC2 | Migration M-d and the schema: `version`, `web/product.schema.json` generated, drift test, `productParity.json` generalized with pytest over today's server loaders | Vitest; pytest `test_server_config.py`, parity test; `--stock` storage keys identical |
| PC3 | Diagnostics: the effect list, console groups, `npm run product:check`, the dev server's check on start and change | Vitest for the check's output on the fixtures; `productFileDev.test.ts` extended |
| PC4 | Rule alignment (only the rows the user accepts in decision 3) and the shared cost function; the reference page (M-e). Then batch B1 | Vitest per changed rule (the old behaviour's test inverted, named); 0 px, `--stock`; one review |
| PC5 | `branding` (and product assets) and `links`: the host link ids for the five hard-coded URLs, `null` hides the link; the document title from `appName` | Vitest; `--only-product` (title, favicon, a link replaced and one hidden); 0 px without the section |
| PC6 | `host` (`connectHostCommand`, `cliServerUrlSuffix`), `strings` (the allowlisted ids, plain text, 200 characters), `viewsWelcome` (product tier) | Vitest; `--only-product` (connect text, landing block); a parity test that each JSON-safe host prop has a `product.host` field |
| PC7 | `features.disabled` and `extensions.disabled` (built-ins: activation skipped, routes redirect, context keys) | Vitest per disableable built-in; `--only-product` (Canvas and Workflows gone, `/canvas` redirects); 0 px without the section |
| PC8 | `extensions.allowed` at load and `keybindings` rules. Then batch B2 | Vitest; `--only-product` (a fixture extension refused with its diagnostic, a key rule, a removed key); full suite, screens, `--stock`, one review |
| PC9 | `omnigent.env.appName`, the reserved Stage 6 keys, typings vendored, `vscode_style_extensions.md` mapping rows | Typings check; vitest |
| PC10 | DevHub in `my-extensions/dev`: `product.json` v1 with `$schema`, the moves of decision 18, `product:check` in the harness. Then batch B3 | DevHub screens 0 px against today's baselines; `product:check` exit 0; `--only-layout`, `--only-menus`, `--only-themes` unchanged |
| PC11 | Upstream proposal (off the user's path): one generic server `product:` block validated against the schema and served camelCase as `/v1/info.product` (decision 7), today's four blocks kept and read as before | pytest with the parity corpus; `test_openapi_drift.py`; a design note for upstream. Not needed for DevHub |

Order: PC0 > PC1 > PC2 > PC3 > PC4; PC5 to PC8 need PC3 and are otherwise independent; PC9 after
PC5; PC10 after PC8; PC11 any time after PC2.

## Risks

| Risk | Mitigation |
|---|---|
| Unifying four hardened parsers loses a hardening fix | Descriptors wrap today's functions first (PC1); the randomized old-vs-new test; the existing attack tests stay |
| Rule alignment surprises a product whose sources conflict | Only in PC4, only accepted rows, each named in the reference page; stock and DevHub have no conflicting sources |
| Disabling a built-in leaves dangling routes, keys or menus | Per-built-in tests; a non-disableable list; routes redirect home |
| `extensions.allowed` blocking the user's own dev extensions by mistake | The dev server prints each refusal; `product:check --extension-dev-path` shows it before load |
| Schema drift between descriptors, the JSON Schema and the server | Generated schema with a drift test; one parity corpus for web and server |
| Last-known store migration lifting a lock on downgrade | Old keys stay readable for one release |
| The server proposal never lands upstream | Nothing in PC0 to PC10 depends on it; the build and dev files carry every section |
| Hard-coded link and string ids drift as upstream edits those screens | Ids live beside the strings in source; the check lists unknown ids |
| Reference-policy lint on fixtures | Reserved example domains (`acme.example`) only |

## Decisions for the user

1. **Schema shape.** (a) One sectioned camelCase object (`branding`, `links`, `theme`, `settings`,
   `layout`, `menus`, ...), with a table mapping each to its VS Code or Theia name; (b) VS Code's
   flat `product.json` keys (`nameShort`, `nameLong`, ...) at the top level. Recommend (a): it
   keeps today's four sections unchanged.
2. **Versioning.** (a) Optional `version` (absent is 1); a higher version parsed section by
   section with diagnostics; (b) required, a mismatch ignores the file. Recommend (a).
3. **Aligning the rules (I1 to I3).** (a) Migrate with zero change first, then in PC4 apply:
   theme `hidePicker`/`hideCustomizations` as OR, `allowed` lists as intersection and fail
   closed, and a malformed layout `hidden*` entry locking the user's view keys
   (`workbench.view.hidden`, `workbench.views.locations`) as `lockViewLocations` does, instead
   of being ignored;
   (b) keep each section's rules, only documented; (c) align only the theme rows (I1, I2).
   Recommend (a).
4. **Theme scope.** (a) Stay window scoped (later mount wins); (b) per mount, each embed root
   its own theme. Recommend (a): the theme service, fonts and first-paint cache are window-level,
   and no product needs two themes on one page.
5. **Branding precedence.** (a) `product.branding` over the server's `branding:`; a theme's
   `brand` fills only keys the product leaves unset, and `branding.lock: true` stops themes;
   (b) the theme's `brand` over the product's; (c) no product branding, themes only. Recommend (a).
6. **Server side now.** (a) Web only: new sections come from the embed prop, `web/product.json`
   and the dev server's file; today's four server blocks stay; the server's generic block is the
   PC11 upstream proposal; (b) add a server block per new section in the fork now. Recommend (a):
   the user's production server wouldn't serve them anyway.
7. **The server proposal's shape (PC11).** (a) One generic `product:` block, checked against the
   shared JSON schema and budgets, served camelCase as is; the web owns the semantics; (b) one
   Python loader per section, as today. Recommend (a).
8. **Diagnostics surface.** (a) `product:check`, the dev server's terminal and the console only;
   (b) also a "Developer: Show Product Configuration" palette row when a product is set.
   Recommend (a): no new stock UI.
9. **Feature flags.** (a) `features.disabled` only narrows the server's flags; (b) also lets a
   product turn web-only features on. Recommend (a): turning on what the server doesn't support
   breaks.
10. **Hiding whole features.** (a) `extensions.disabled` for built-in extensions (a fixed list
    may be disabled; routes redirect home); (b) only the existing hidden lists. Recommend (a).
11. **Third-party extension filter.** (a) VS Code's `extensions.allowed` map as is, checked at
    load, malformed fails closed; (b) `allow`/`deny` id lists like `menus.contributions`.
    Recommend (a).
12. **Preinstalled extensions.** (a) Not in Stage 5; `extensions.product` reserved for Stage 6
    with the production loader; (b) a `builtInExtensions` list now (dev paths only). Recommend
    (a).
13. **Keybindings.** (a) `keybindings` rules in VS Code's `keybindings.json` format at the
    product tier, no lock (there are no user keybindings to lock); (b) skip until user
    keybindings exist. Recommend (a).
14. **Product strings.** (a) A small allowlist of product-facing string ids (connect host text,
    landing heading and subtitle, empty states), plain text; (b) a full message catalog;
    (c) none, `viewsWelcome` and `branding.heading` only. Recommend (a).
15. **Links.** (a) `links`: host link ids to https URLs, `null` hides; no trusted-domain list
    (`env.openExternal` has no prompt to skip); (b) none. Recommend (a).
16. **Host config parity.** (a) The JSON-safe host fields (`connectHostCommand`,
    `cliServerUrlSuffix`) also in `product.host`, the prop winning; functions stay props;
    (b) props only. Recommend (a).
17. **Editing product files.** (a) The generated JSON Schema for any editor plus the check; (b)
    also the in-app settings JSON language service for product files. Recommend (a): products
    are not edited in the app.
18. **DevHub's split.** (a) Move DevHub's host opt-ins (`configurationDefaults` of host keys),
    the default theme and the brand into `dev/product.json`; the extension keeps its features,
    themes and commands; (b) only add `$schema` and `version`. Recommend (a).
19. **Stage 6 seam.** (a) Reserve `extensions.product` and `workbench.slots` now (refused with
    a diagnostic) and a `tier` on descriptors; (b) decide in Stage 6. Recommend (a).
20. **Scope of the new sections.** (a) As the "Per mount" table: branding, extensions and
    keybindings per window; features, links, strings, welcome and host text per mount;
    (b) everything per window. Recommend (a).
