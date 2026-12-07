# Trusted tier plan: React from trusted code into named slots (Stage 6)

Status: Parked (user decision 2026-12-07). Kept for reference.
Why: it adds a lot for little gain; its only drivers were DevHub's workspace switcher, app grid and account hover card, all three dropped by the user (the menus follow-up, [menus_followup_plan.md](menus_followup_plan.md), is dropped too).

Proposed, not yet reviewed. Nothing here is implemented. Stage 1 (theming) is
[theming_plan.md](theming_plan.md), Stage 2 (layout) is [layout_plan.md](layout_plan.md), Stage 3
(menus) is [menus_plan.md](menus_plan.md); Stage 5 (product config,
[product_config_plan.md](product_config_plan.md)) is skipped. The extension API is
[vscode_style_extensions.md](vscode_style_extensions.md); stable selectors are
[theme_hooks.md](theme_hooks.md).

## Stock parity

Stock Omnigent (no extension, no product file, no embed prop) looks and behaves as upstream's
merge base `8761ccdae8`, held by `verify.sh --stock`. Every slot this stage adds is empty in
stock, and an empty slot draws nothing and adds no wrapper element, listener or storage key. The
account items keep their markup until a hover card is registered for them. No Settings rows,
palette rows or dialogs are added: the grant is a dev server option or a build input, and the
placement of a slot item is the existing menus JSON.

## Status

The durable state to resume from. Update it in the same commit that lands each milestone.

| # | State | Notes |
|---|---|---|
| Plan | Parked | 2026-12-07 (user): not planned; the switcher, app grid and hover card are dropped by the user. |
| RT0 to RT9 | Not started | |

## Context

- Roadmap: platform stages done through Menus (theming, layout, menus); Stage 5 (product config, [product_config_plan.md](product_config_plan.md)) skipped; Stage 6 (the trusted React tier, [trusted_tier_plan.md](trusted_tier_plan.md)) parked; the menus follow-up ([menus_followup_plan.md](menus_followup_plan.md)) dropped (user decisions 2026-12-07). Current work is dev plugin features (chunk 2, `my-extensions/designs/dev-plugin-chunk2-plan.md`).
  This stage is the Theia-style trusted tier: trusted code (built-ins, and products, which for
  this user means the `thekauer.dev` plugin) may supply React components into named slots;
  third-party extensions stay plain data. No App Builder work.
- Driver: the DevHub design (my-extensions `designs/omnigent-session-redesign/`). Its top bar
  has a workspace switcher (mono uppercase name and a chevron) and an app grid (`grip` icon);
  its rail's avatar shows a hover card with the email and the server host in mono. Plain data
  can't draw any of them: each is a custom control with its own popover and live data.
- User rules: stock stays upstream's (`--stock`); customization is JSON or extensions, never new
  stock UI; VS Code and Theia models and names; generic (no deployment-specific names in the
  fork); lighter checks (targeted tests per milestone, the full suite and screens once per
  batch, one quick review); development cost carries little weight.
- Runtime: the user's dev server (`my-extensions/bin/omni-ui`) proxies to the production server
  and sessions run the released CLI, so only web changes take effect for the user. This
  stage is web only.
- The DevHub look has no title bar since 2026-12-01 (the user's call: only the left rail;
  my-extensions README item 6). Where the switcher and the grid go is decision 9.

## Findings: host React seams today

| Seam | Where | What it is | Who may use it |
|---|---|---|---|
| `builtInView` | `web/src/shell/builtInViews.ts`, names in `workbench/builtInViewNames.ts`, parsed in `vscodeExtensions/contributions.ts` (~577) | A view's body is a host component from a closed name list (`navigation`, `conversationList`, `inboxList`, `automationsList`, `canvasList`), registered by `registerBuiltInView`, memoized. The file's header calls it "the trusted tier's first seam" | Built-ins (`options.builtIn`); others get a warning |
| `builtInItem` | `menus/menuItems.ts` (`builtInItems`, `builtInItemKinds` per menu), `contributions.ts` (~826); drawn by `shell/TitleBar.tsx` `BuiltInItem` (a `switch` on `brand`, `commandCenter`, `layoutControls`, `account`), `ChatHeader.tsx`, `ComposerAddMenu.tsx` | A host React control as a menu or toolbar entry, ordered, hidden and `when`-gated like any entry (`builtInItem:<kind>` in `workbench.menus.customizations`) | Built-ins only |
| `builtInSubmenu` | `menus/menuItems.ts`, `menuRegistry.ts`; `SidebarServerPicker.tsx` (`servers`), `HeaderConversationMenu.tsx` | A dynamic list inside a menu (servers, projects, grids, workflows) | Built-ins only |
| Slots by hook | `data-slot` and `data-part` hooks (`theme_hooks.md`), `titlebar-left/center/right` regions | Styling targets, not mount points | Themes |
| Title bar text items | `window.createTitleBarItem` (`workbench/titleBar.ts`) | Plain text and a command | Any extension |
| Account item | `SidebarServerPicker` with `placement` `sidebar`, `activitybar` (`ActivityBar.tsx` 154) or `titlebar`; a Radix `DropdownMenu` with the `accounts/context` menu and the `servers` submenu | Host JSX, no hover card | Host |
| Error boundaries | `components/RenderErrorBoundary.tsx`, `ChunkLoadErrorBoundary.tsx`, `MarkdownErrorBoundary.tsx` | Reusable boundaries | Host |
| UI primitives | `components/ui/popover.tsx`, `hover-card.tsx`, `dropdown-menu.tsx`, `tooltip` | Radix wrappers; overlays portal to the mount's `useOverlayRoot` | Host |

Loading today:

- **Built-ins** are compiled in: `web/src/builtinExtensions/index.ts` statically imports each
  `omnigent.*` folder's `extension.ts` and `package.json`, and `extensionHost.ts` starts them in
  every build. This is already Theia's model for the host's own code.
- **Dev-path extensions** (`OMNIGENT_WEB_EXTENSION_DEV_PATHS`, set by `omni-ui
  --extension-dev-path`): `web/vite.omnigentExtensions.ts` scans the folders, serves the
  `browser` entry through `/@fs/`, and lists it in `virtual:omnigent-dev-extensions`;
  `vscodeExtensions/devLoader.ts` hands the list to `host.start`, and `host.ts` (132) does
  `import(entryUrl)` in the page realm. `GET /__omnigent/extensions` returns the scan.
- **Imports** from extension files (`resolveId`, ~734): `omnigent` resolves to a per-extension
  API module (`getExtensionApi(id)`); a bare package (so `react`), a `/@id/` id and anything
  outside the folder or in its `node_modules` are refused. `/@vite/client`, `/@vite/env` and
  `/@react-refresh` pass. Only `.js`/`.mjs`/`.json`/`.css` files are servable.
- **The page realm is not a sandbox.** The trust model already calls a dev-path extension
  "trusted local code" (like `--extensionDevelopmentPath`): it runs with the page's DOM and
  backend access. What keeps third parties "plain data" is the API (no React, store or DOM
  handles) plus the import guard, not isolation. The real boundary is the isolated host on the
  "Later" list (a Worker per extension in a sandboxed iframe).
- **Shared React.** In the dev server the app's React is Vite's prebundled
  `/node_modules/.vite/deps/react.js?v=<hash>`; any module that resolves `react` from the app's
  root gets the same instance. The embed (`vite.embed.config.ts`) leaves `react`, `react-dom`,
  `react/jsx-runtime`, `react-router(-dom)` as bare externals that the embedding app resolves to
  its own copies: one React shared with the host page already, "no MF".
- **Product files.** `vite.omnigentProductFile.ts` serves `OMNIGENT_PRODUCT_JSON` as the middle
  product source; the same shape also comes from the server's `/v1/info`, so nothing in a product
  file may grant code trust.

## Findings: how others do it

| System | Trusted UI code | Untrusted UI code | What to take |
|---|---|---|---|
| Theia | Extensions are npm packages compiled into the application (`theiaExtensions[].frontend` modules); inversify `ContainerModule`s bind `FrontendApplicationContribution`, `WidgetFactory` (creates `ReactWidget`s), `TabBarToolbarContribution` (may `render()` React), `MenuContribution`; `ApplicationShell` places widgets in `top`, `left`, `main`, `right`, `bottom` areas ([extensions](https://theia-ide.org/docs/extensions/), [services and contributions](https://theia-ide.org/docs/services_and_contributions/), [widgets](https://theia-ide.org/docs/widgets/), [composing applications](https://theia-ide.org/docs/composing_applications/)) | VS Code extensions through the plugin host, data only | Two tiers; trusted code is in the build; contributions into named areas; React only for trusted |
| VS Code | Workbench code only; no extension renders into the workbench | Webviews and custom editors: an iframe with its own document, CSP and `postMessage` ([webview](https://code.visualstudio.com/api/extension-guides/webview), [custom editors](https://code.visualstudio.com/api/extension-guides/custom-editors)); `enabledApiProposals` plus `--enable-proposed-api <id>` grants extra API per id on a dev setup ([proposed API](https://code.visualstudio.com/api/advanced-topics/using-proposed-api)) | Grant by extension id on the command line; untrusted UI is an iframe |
| JupyterLab | Prebuilt (federated) extensions loaded at runtime with webpack module federation; `jupyterlab.sharedPackages` dedupes React and `@jupyterlab/*` with the host ([extension dev](https://jupyterlab.readthedocs.io/en/stable/extension/extension_dev.html)) | None: every extension is trusted page code | A shared-singleton contract (`singleton`, version ranges) |
| Backstage | Plugins are packages compiled into the app; the new frontend system adds extensions with attachment points ([plugins](https://backstage.io/docs/plugins/), [frontend system](https://backstage.io/docs/frontend-system/)); module federation for dynamic frontend plugins is newer ([module federation](https://backstage.io/docs/frontend-system/building-apps/module-federation/)) | None | Compile in by default; runtime loading as an add-on |
| Grafana | Panel and app plugins load at runtime through SystemJS with React, `@grafana/ui`, `@grafana/runtime` shared from the host ([npm dependencies](https://grafana.com/developers/plugin-tools/key-concepts/npm-dependencies)) | A frontend sandbox (realm isolation) was offered and is now deprecated, removal planned for v13.4 ([sandbox](https://grafana.com/docs/grafana/latest/administration/plugin-management/plugin-frontend-sandbox/), [deprecation](https://grafana.com/whats-next/2026-10-27-the-plugin-frontend-sandbox-is-now-deprecated-and-will-be-removed-in-grafana-v134/)) | Shared host UI kit as part of the contract; in-page isolation of React code is hard to keep working |

Summary: everyone who lets UI code into the host tree treats it as trusted and shares one React;
the only real isolation in use is VS Code's iframe. Grafana's retreat from an in-page sandbox
argues against trying one here.

## Options for the trust grant and loading

| | (a) Dev server grant, in-tree module | (b) Compiled into the build (Theia) | (c) Sandboxed iframe or web component |
|---|---|---|---|
| How | A granted dev-path extension's `frontend` entry imports `react` and `omnigent/workbench`, resolved to the app's own modules; mounted in the host tree | A build input lists trusted extension folders; a virtual module statically imports each `frontend` entry next to the built-ins | The extension serves a document; the host frames it with `sandbox` and a typed `postMessage` API |
| Security | Same as today's dev path (local code the developer chose), plus React; the grant is local only | Strongest of the trusted options: whoever builds the bundle chose the code; nothing loads at runtime | Real isolation; fine for third parties |
| Stock parity | Nothing without a grant; the virtual list is empty | An empty list compiles to the same code paths | Nothing without use |
| Dev experience | Vite HMR and React Fast Refresh in the extension's `.jsx` (to be proven in RT1) | A rebuild per change (or (a) while developing) | Its own dev loop; no host primitives, tokens by CSS copy only |
| Fit with the embed | Not used (no dev paths in the embed) | The embedder compiles its trusted code into its own app and passes it in a prop: shared React for free | Works, but an iframe can't anchor popovers outside its box |
| DevHub pieces | All three | All three | Not the hover card or the popovers (they leave the frame); poor for a 28px avatar |

Recommendation: (a) for the dev server, which is what the user runs, and (b) for builds and the
embed, under one manifest field and one runtime registry. (c) is not this stage: it belongs with
the isolated host for third parties (decision 3).

## Goals

1. Named slots that trusted code fills with React components, as Theia's contributions fill
   `ApplicationShell` areas and toolbars.
2. One trust grant that only the person running the dev server or building the bundle can give;
   never the server, a product file or the extension itself.
3. One React instance, the host's, and a small typed API (hooks and primitives) for trusted code.
4. Errors contained per mounted component; a failing slot never breaks the shell.
5. Placement, `when`, hiding and order through the existing menus registry and
   `workbench.menus.customizations`, so no second placement model.
6. Every built-in host item stays as it is; the built-in registries (`builtInView`,
   `builtInItem`) become the trusted tier's, with built-ins as its first members.
7. DevHub's switcher, app grid and hover card built in `my-extensions/dev` on it.

## Non-goals

- Isolating third-party extensions (the isolated host, a later stage) and iframe webviews.
- Runtime loading of prebuilt trusted bundles in production builds (import maps, module
  federation, SystemJS): compile in instead (decision 4).
- Exposing the chat store, React Query, the router or arbitrary host modules.
- Replacing or wrapping host components (the composer, the transcript): slots are additive.
- New stock UI, App Builder, server or CLI changes.
- The menus plan's "not matched" items that are data, not React: the Projects filter icon, the
  right panel's "+", refresh buttons on Agents and pull requests, the Changes tab's label and
  icon, always-on Back and Forward, the Canvas icon. They need host commands or menu ids, which
  are a menus follow-up. A session search tab is a view and could use RT6, but is not in scope.

## Proposed model

### Trust grant

| Source | Grant | Notes |
|---|---|---|
| Dev server | `OMNIGENT_WEB_TRUSTED_EXTENSIONS` (ids, comma separated); `omni-ui --trust <id>` sets it | VS Code's `--enable-proposed-api <id>` model. The id must be a loaded dev-path extension; the grant binds to that folder's real path at scan time. An id that names nothing warns |
| Build | `OMNIGENT_WEB_FRONTEND_EXTENSIONS` (folders) at `vite build` and the embed build | Compiled in (Theia); the build is the grant |
| Embed | `OmnigentAppProps.frontendExtensions` (modules the embedder compiled) | The embedder's code is already the page's |
| Built-ins | Always | Today's `builtIn` flag becomes `tier: "trusted"` |
| Refused | `/v1/info`, product files, settings JSON, `configurationDefaults`, the extension's own manifest | A product file key `extensions.trusted` is refused with a diagnostic naming the grant options |

Untrusted extensions keep today's behaviour exactly. A `frontend` field in an untrusted
manifest is ignored with one warning ("needs a trust grant"); a `frontendItem` entry is
dropped with a warning, as a third party's `builtInItem` is today.

### Manifest

```jsonc
{
  "browser": "./src/extension.js",          // unchanged: plain-data API, any tier
  "frontend": "./src/frontend/index.jsx",   // new: trusted only; Theia's frontend module
  "contributes": {
    "menus": {
      "titleBar/right": [
        { "frontendItem": "thekauer.dev.workspaceSwitcher", "group": "navigation@1" }
      ]
    },
    "omnigent.slots": { "workbench.accounts.hover": "thekauer.dev.accountCard" }
  }
}
```

- `frontend` exports `activate(context: FrontendContext)`, run once per window after the
  `browser` entry activated (so both entries share the extension's commands and settings).
- Component ids are `<extension id>.<name>`; an id under another extension's id is refused.
- `frontendItem` is `builtInItem`'s counterpart: same menus, same ordering and `when`, hidden as
  `frontendItem:<id>` in `workbench.menus.customizations` and by a product's `hidden`.

### Slots

| Slot | Kind | Where | Stock |
|---|---|---|---|
| `titleBar/left`, `titleBar/center`, `titleBar/right` | Item (`frontendItem`) | `TitleBar.tsx` regions, after the built-in items | Empty |
| `activityBar/global` | Item | Above the activity bar's account item (VS Code's global activity area); a new menu id, drawn only when filled | Not drawn |
| `viewContainer/title` | Item | The side bar header row and the rail's trailing controls | Empty |
| `chat/title`, `chat/input` | Item | Where `builtInItem` already draws | Empty |
| `workbench.accounts.hover` | Single (one occupant, last trusted grant wins with a warning) | A `HoverCard` around the account item (activity bar and title bar placements), only when filled | Not drawn: the item keeps its markup |
| View body (`frontendView`) | View | A view of the extension's own container draws a trusted component, as `builtInView` | Empty |
| `workbench.about` | Single (reserved) | Reserved id, refused until a milestone uses it | |

Phones and the band: an item slot has no phone form unless its entry names a `command`, which
folds into the phone menu as today's title bar command items do. `when` and the layout width key
(`omnigent.layoutWidth`) gate the rest.

### Loading and React sharing

| Build | React | `omnigent/workbench` | Entry |
|---|---|---|---|
| Dev server | `react`, `react/jsx-runtime` from a granted extension resolve as if imported from `web/src/main.tsx`, so the optimizer's one instance | A virtual module that re-exports the curated API | `/@fs/` like `browser`; `.jsx` and `.tsx` servable for granted folders only |
| Standalone build | Bundled once with the app | Real module `web/src/frontendApi/index.ts` | Virtual `virtual:omnigent-frontend-extensions` with static imports (empty without the build input) |
| Embed | The embedder's (bare externals, as today) | Exported from the embed entry for the embedder's compiled modules | The `frontendExtensions` prop |

Contract: trusted code imports only `react`, `react/jsx-runtime`, `omnigent`, `omnigent/workbench`
and its own files (the import guard keeps refusing the rest, `react-dom` included: portals go
through the primitives). The manifest's `peerDependencies.react` must admit the host's React
major, else the `frontend` entry is not loaded and a diagnostic says why.

### API surface (`omnigent/workbench`)

| Kind | Members | Notes |
|---|---|---|
| Context | `FrontendContext`: `extension` (id, version), `registerComponent(id, Component)`, `subscriptions` | Disposables, as `ExtensionContext` |
| Hooks | `useConfiguration(key)`, `useContextKey(key)`, `useExecuteCommand()`, `useColorTheme()`, `useLayout()` (width, part visibility), `useAccount()` (signed in, display name, email, server host), `useServers()` (current, managed, recents, `switchServer(url)`, as `SidebarServerPicker` reads them) | Each reads the mount's scope, so two embeds differ correctly; values are frozen plain data |
| Primitives | `Button`, `IconButton`, `Icon` (the host's Lucide names), `Tooltip`, `Popover`, `HoverCard`, `DropdownMenu` (+ `Item`, `Label`, `Separator`), `MenuFromId(menuId, args)` (draws a registered menu with the host renderer) | Host-styled, token-driven, portal to the mount's overlay root |
| Styling | Tokens as CSS variables; `data-slot`/`data-part` hooks; the extension's own CSS through the existing stylesheet path | No Tailwind classes promised |

Versioning: the module exports `apiVersion`; additions are minor, removals major, the same rule
as `theme_hooks.md`.

### Errors and isolation

- Each mount of a trusted component is wrapped in `FrontendSlotBoundary` (an error boundary and a
  `Suspense` with a `null` fallback), keyed by slot, extension and mount.
- A throw renders nothing in that spot, logs `[omnigent-extensions] <id>: <component> in <slot>
  threw` with the stack, and records it in the extension's diagnostics
  (`/__omnigent/extensions`, the Extensions page's errors).
- Three throws of one component in one window disable it for the page's life (a reload retries);
  the built-in item it sat next to is unaffected.
- `activate` failing or timing out (the host's existing load timeout) leaves its slots empty.
- In-page code can still break the page by other means (an infinite loop, global CSS); that is
  the trust model's stated limit, not something the boundary claims to stop.

### Per mount and the embed

- Slot components render inside each mount's React tree, so hooks read that mount's workbench
  scope, product policy, overlay root and layout width (layout plan L9, L10).
- Registration is per window (one `activate`), drawing is per mount, as `builtInView` is today.
- The embed loads no dev paths; its trusted code comes from `frontendExtensions` only. Without
  the prop the embed is unchanged (the harness's embed screens hold this).

### Security

| Rule | Why |
|---|---|
| Grants come only from the dev server's environment, the build input or the embed prop | All three are already code the operator runs; the server and product files are remote or shared |
| A grant names an id and binds to the scanned folder's real path | A second folder can't claim a granted id (duplicate ids are refused today) |
| Untrusted extensions get no React, no `omnigent/workbench`, no `frontendItem`, no slots | Third parties stay plain data, ready for the isolated host |
| The import guard stays on for trusted folders, widened only by the React and API ids | No `node_modules` or outside files, as today |
| Hooks return frozen plain data; commands go through the command registry | Trusted code still doesn't get the store, so a later host refactor doesn't break it |
| The dev server logs each grant at start (`[omnigent-extensions] trusted <id> from <dir>`) | The grant is visible |

## The DevHub pieces in `my-extensions/dev`

| Piece | Slot | Built from | Data |
|---|---|---|---|
| Workspace switcher | `titleBar/right` or `viewContainer/title` (decision 9) | `DropdownMenu` with the current server's short name in the label font, uppercase per the theme's label case, and a chevron | `useServers()`; selecting runs `switchServer`. The short name is the extension's own mapping (a `thekauer.dev.workspaces` setting: host to label), so no names in the fork |
| App grid | Same region as the switcher, or `activityBar/global` | `Popover` with a 3 column grid of tiles (Lucide icon, label) | A `thekauer.dev.appGrid.apps` setting (`[{ title, icon, url }]`), opened with `env.openExternal` |
| Account hover card | `workbench.accounts.hover` | `HoverCard` content: email in the UI font, server host in mono 10.5px, faint | `useAccount()` |

Each is a feature module under `dev/src/frontend/features/`, styled with the DevHub tokens, with
node tests for the data mapping and `--only-trusted` browser checks.

## Milestones

| # | Scope | Verified by |
|---|---|---|
| RT0 | Harness: `verify/trusted.py` (`--only-trusted`) with a fixture `verify/fixtures/trusted-fixture` (a counter component using hooks, one that throws, one that suspends) and an ungranted copy; `trusted.json` dump of slot contents | Two runs identical; `--stock` 0 px |
| RT1 | Grant and loading on the dev server: `OMNIGENT_WEB_TRUSTED_EXTENSIONS`, `omni-ui --trust`, the `frontend` field, `.jsx`/`.tsx` for granted folders, `react` and `omnigent/workbench` resolution, the React version check, diagnostics | Vitest (`devPlugin.test.ts`: granted, ungranted, wrong id, refused imports, product file key refused); `--only-trusted`: the fixture's hooks work (proves one React), Fast Refresh keeps its state across an edit |
| RT2 | Runtime registry (`registerComponent`), `FrontendSlotBoundary`, disable after three throws, `tier` on extension descriptions; `builtInView` and `builtInItem` registries moved onto it for built-ins | Vitest; screens 0 px (built-ins unchanged) |
| RT3 | `omnigent/workbench` v1: hooks and primitives, typings vendored to my-extensions | Vitest per hook (mount scope, two embeds); typings check |
| RT4 | Item slots: `frontendItem` in `titleBar/*`, `viewContainer/title`, `chat/title`, `chat/input`; the new `activityBar/global` menu; customizations and product hides by `frontendItem:<id>`; phone folding by `command` | Vitest; `--only-trusted` (placement, order, `when`, hide, a throw leaves its neighbours); `--only-menus` and `--only-layout` unchanged |
| RT5 | Single slot `workbench.accounts.hover` on the activity bar and title bar account items, only when filled | `--stock` 0 px and identical accessibility snapshots on the account screens; `--only-trusted` hover and focus open the card |
| RT6 | `frontendView` view bodies for trusted extensions' own containers | Vitest; `--only-trusted` view checks |
| RT7 | Builds: `OMNIGENT_WEB_FRONTEND_EXTENSIONS` for the standalone and embed builds, `frontendExtensions` embed prop, `omnigent/workbench` exported from the embed | Both builds with and without the input; the harness's production and embed screens 0 px without it, fixture checks with it |
| RT8 | DevHub: switcher, app grid, hover card in `my-extensions/dev`; `omni-ui` grants `thekauer.dev` by default (decision 2) | `node --test`; `--only-trusted` DevHub checks; `devhub-*` baselines recaptured; side-by-sides against the design |
| RT9 | Docs: this plan's status, `vscode_style_extensions.md` (trust model, API rows), `theme_hooks.md` (new hooks), my-extensions README; one quick review | Reference policy, prettier |

Batches for the full suite, screens and `--stock`: RT0 to RT3, RT4 to RT7, RT8 to RT9.

## Risks

| Risk | Mitigation |
|---|---|
| Two React copies (an extension file resolving its own `react`) | Resolve from the app's root only; RT1's hook test fails loudly on a second copy |
| Fast Refresh not applying to `/@fs/` files outside the root | Proven in RT1; fallback is a full reload, already today's behaviour |
| The trusted API freezes host internals | A curated module with frozen plain data, versioned; no store or Query exports |
| A slot component slows every render (title bar, activity bar) | Memoized mounts, hooks on `useSyncExternalStore` with narrow selectors |
| The hover card wrapping the account item changes its markup or focus order | Wrap only when filled; `--stock` and accessibility snapshots on the account screens |
| Grant confusion with product files (they also come from `/v1/info`) | No product key grants; a refused key says where grants live |
| Scope creep into replacing host components | Slots are additive; replacing is a later decision |

## Decisions for the user

1. **Loading model.** (a) Dev server grant for the dev path plus compile-in for builds and the
   embed, one manifest field and one registry; (b) compile-in only (Theia), the dev server
   rebuilding the virtual list on change; (c) dev server grant only, builds later. Recommend
   (a): it is what the user runs today, with HMR, and builds follow the Theia pattern the
   built-ins already use.
2. **Granting `thekauer.dev`.** (a) `omni-ui` passes `--trust thekauer.dev` by default (an
   `--no-trust` to drop it); (b) the user passes `--trust` each time; (c) `omni-ui` trusts every
   `--extension-dev-path` folder. Recommend (a): explicit in the script, still one id.
3. **Third parties' UI.** (a) Stay plain data; iframe webviews wait for the isolated host;
   (b) add VS Code-style webview views for third parties now. Recommend (a).
4. **Production runtime loading.** (a) Not in this stage: builds compile trusted code in;
   (b) import maps or module federation so a prebuilt trusted bundle loads at runtime.
   Recommend (a): no deployment needs it, and it is the hard part of Grafana and JupyterLab.
5. **Grant name.** (a) `OMNIGENT_WEB_TRUSTED_EXTENSIONS` and `--trust <id>`; (b) VS Code's
   wording, `--enable-frontend-api <id>`. Recommend (a): it names what it grants.
6. **Manifest field.** (a) A separate `frontend` entry beside `browser` (Theia's frontend
   module), so the plain-data entry stays movable to a Worker; (b) one `browser` entry that may
   also register components when trusted. Recommend (a).
7. **API breadth.** (a) A curated `omnigent/workbench` (hooks plus primitives, versioned);
   (b) export host modules freely, as Theia exports `@theia/core`. Recommend (a).
8. **Slot placement model.** (a) `frontendItem` entries in the existing menus (ordering, `when`,
   customizations, product hides), plus a few single slots; (b) a separate `workbench.slots`
   map. Recommend (a): the menus plan reserved this seam, and Stage 5's `workbench.slots` is
   skipped with it.
9. **Where DevHub's switcher and app grid go.** (a) Keep the rail-only look (2026-12-01): the
   switcher in the side bar's header (`viewContainer/title`), the app grid in
   `activityBar/global` above the avatar; (b) turn the title bar back on for DevHub and put both
   at its right, as the design draws; (c) (a) by default with a `thekauer.dev` setting for (b).
   Recommend (a): it keeps the user's last layout call; the slots exist in both places, so a
   change later is settings JSON only.
10. **Workspace switcher data.** (a) The host's server list (`useServers`), labels from a
    `thekauer.dev.workspaces` setting; (b) a Node command in the dev plugin that lists the
    user's workspaces from the CLI profiles. Recommend (a), with (b) as a follow-up if the
    server list is too short.
11. **A failing component.** (a) Draw nothing, log, disable after three throws until reload;
    (b) draw a small error placeholder in place. Recommend (a): stock-like, and the diagnostic
    lists it.
12. **`frontendView`** (RT6). (a) In this stage, generalizing `builtInView`; (b) later, when a
    trusted view is needed. Recommend (a): small, and it makes the registry one model.
