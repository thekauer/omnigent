# VS Code-style web extensions (prototype)

Status: prototype. The host and its API ship in every build, where they run the
built-in extensions (the Changes tab is one); dev-path extensions load on the dev
server only. It lives next to the existing extension system
(`web/src/extensions/`, `omnigent/extensions/`, `sdks/web-extension`), which it does
not change.

## Status and queue

This section is the durable state to resume from. Update it at each checkpoint.

**Done:** the prototype host, session header items, the `thekauer.dev` session cost
feature, hardening of the host lifecycle and the dev plugin, the trust model
below, and queue item 1 (reconnect for the user's own cloud dev machines): Node
entries, commands, progress notifications and the host reconnect provider seam,
with the server wake moved onto it; and queue item 3 (Changes 2): extension views
in the classic rail, host-rendered tree views, view/title actions with `when`
clauses and context keys, built-in workspace commands, changed-files events and
a per-chat-session `workspaceState`; and queue item 4 (tab migration, M1 to
M5): built-in extensions load in every build, and the Changes, Content
search, Agents, Tasks, Files and Pull Requests tabs are the built-in
`omnigent.changes`, `omnigent.content-search`, `omnigent.agents`,
`omnigent.tasks`, `omnigent.files` and `omnigent.pull-requests` extensions
(Changes 2 retired into the first). Queue item 2's recognition part is done
too: the git host provider seam, with GitHub built in and the private host
in `thekauer.dev`. What stays in core is listed under "Left in core" below.

**Queue, in order.** Deployment-specific details (machine and host names, exact
commands, the private Git host's URL shape) are kept in the personal extensions
repository's README (`my-extensions/README.md`, "Status and queue"), because this
repository's reference policy keeps them out of here.

1. **Done: reconnect for the user's own cloud dev machines.**
   - The existing "Reconnect host" item (same label and visibility) asks the
     host reconnect providers first; the dev machine provider in `thekauer.dev`
     claims user-connected hosts named like one of the user's machines, resumes
     a stopped machine through its provider's CLI and starts the Omnigent host
     on it over SSH, non-interactively and without opening a browser.
   - The machine list comes from the provider's CLI through a Node command,
     fetched when the host menu opens (providers are asked then, to warm caches)
     and cached stale-while-revalidate (fresh for 60 seconds).
   - The server wake path is the built-in provider, registered first.
   - No `when` clause was needed: the item keeps its own visibility condition,
     and a provider decides on the click. `when` stays on the "Later" list.
   - Real test: passed against a fresh machine that was stopped, resumed by
     Reconnect, and ran the start command (exit code and output in the personal
     extensions README). The machine was stopped again and kept.
   - **Done, follow-up: inline progress.** After user feedback, Reconnect host
     shows its steps inline at the host (a small spinner and the latest step in
     place of the Reconnect item and the inline "Offline · Reconnect"), not as
     a toast, waits for the host to come online with quick liveness checks, and
     shows a failure inline ("Reconnect failed", with the detail in a tooltip).
     This adds the host progress location (scope item 11). Real test against
     the same machine: the host read online about a second after the start
     command (times in the personal extensions README).
   - **Done, review fixes.** The composer's host menu is no longer modal, so
     Escape after a failed reconnect leaves the inline retry reachable at once
     (a modal menu kept the page `aria-hidden` until its exit animation
     ended). Each badge has one always-mounted live region for the steps and
     the failure; a badge without a retry (a grid cell) only spins its dot. A
     reconnect in flight stays shown at its host when its session is left and
     opened again, a failure clears once the host is online, and the offline
     composer placeholder reads "Reconnecting..." while one runs.
   - **Out of scope, noted:** the two desktop-app-only paths of
     `useSessionReconnect` (the remote dev machine connect and this machine's
     `controlHost` start) still show loading and success toasts; they are not
     providers and keep the reconnect dialog for their failures.
2. **Private Git host PR links** in the Pull Requests tab (a GitHub
   Enterprise-style host with numbered shards, such as
   `https://N.git.example.com/<org>/<repo>/pull/<number>` with any N).
   - **Done: recognition.** The git host provider seam (scope item 33), with
     GitHub as the built-in and the private host in `thekauer.dev`: its links
     get chips in the chat and read as pull requests in the link input.
   - **Open: linking.** Linking such a pull request still fails in the
     installed host daemon, not the UI (recorded in the personal extensions
     README). If the server cannot fetch from the private host, the dev
     extension's Node part could fetch the PR on the developer's machine with
     its local `gh` credentials; that waits for the user.
3. **Done: Changes 2,** a new right-panel tab in `thekauer.dev`
   (`src/features/changes2.js`), scope items 12 to 17 below.
   - The session's changed files with VS Code's two view/title commands, "View
     as Tree" and "View as List" (shown by `when` on a context key the
     extension sets), next to Refresh; the mode is kept in `workspaceState`, so
     per chat session. Several repositories group under their roots in both
     modes, as in the Changes list.
   - Rows reuse the classic row components (extracted from `FolderTree.tsx` and
     `FlatFileList.tsx` without changing them): list rows are the Changes list's
     rows, tree rows the Files tree's. The browser verify compares their
     geometry, colors, fonts, status letters and diffstats against the classic
     tabs and saves side-by-side screenshots. Known differences: no search
     field or sort, and no file size (a tree item has no size; the tree's
     trailing column shows the diffstat instead).
   - Classic rail only; the v2 sidebar and the existing tabs are unchanged.
   - Built-in tabs and extension views now resolve through one descriptor path
     (`railTabDescriptor`), a step toward item 4.
4. **Tab migration.** Each right-panel tab becomes a built-in extension, and its
   core code is deleted once the extension passes the same tests.
   Terminals, browser, side chat and the file viewer stay in core. This
   satisfies the AGENTS.md "move a built-in onto each seam" rule.
   - **Done, M1: built-ins in production and Changes.** Scope items 18 to 22.
     `omnigent.changes` reproduces the classic tab on the API, plus "View as
     Tree / View as List" per chat session; FlatFileList, the FilesPanel
     changed-files branch and the `flat` scope are gone, and Changes 2 is
     retired from `thekauer.dev`.
   - **Done, M2: Content search and Agents.** Scope items 23 to 26.
     `omnigent.content-search` and `omnigent.agents` reproduce the classic
     tabs on the API (a search input on views, `workspace.findTextInFiles`,
     keybindings and `<view>.focus`, text-match and session rows, the session
     tree in `omnigent.sessions`, a graph presentation); ContentSearchPanel,
     SubagentsPanel, SubagentsGraphView and AgentCostTag are gone, and the
     `subagents` and `content-search` scopes route to the extension views.
   - **Done, M3: Tasks.** Scope items 27 to 29. `omnigent.tasks` reproduces
     the classic tab on the API (the session's tasks as plain data in
     `omnigent.sessions`, the `omnigent.tasks.*` commands, `showInChat`, a
     host-drawn plan view with Markdown goals, a `picker:workflow` link to the
     host's Run a workflow menu); TasksPanel is gone, its shared parts moved
     to `components/workflows/taskParts.tsx` (the workflow pages use them),
     and the `tasks` scope routes to the extension view.
   - **Done, M4: Files.** Scope items 30 to 32. `omnigent.files`
     reproduces the classic tab on the API (lazy folders through
     `workspace.fs.readDirectory`, `workspace.findFiles` with globs as filter
     fields, the location bar, `TreeView.reveal`, selection and keyboard
     navigation in the host's tree, the Open In menu as a host menu entry,
     and `omnigent.revealInFiles` for the shell); FilesPanel and FolderTree
     are gone, their rows moved to `shell/fileTreeRows.tsx` (the host's tree
     view draws them), and `revealFolderInFilesPanel` became the command.
   - **Done, M5: Pull Requests.** Scope items 33 to 36.
     `omnigent.pull-requests` reproduces the classic tab on the API (the
     session's pull requests as plain data with a watch and its focus, the
     `omnigent.pullRequests.*` commands, a host-drawn pull request view whose
     details, diff and review threads the host draws, like VS Code's diff
     editor); PullRequestPanel and `selectPullRequestInPanel` are gone, the
     details stay as `PullRequestPanelDetails` (the pull request page draws
     them too), and the `github` tab routes to the extension view.
   - **Left in core** (not tabs, or not rail tabs): terminals, the in-app
     browser, side chats, the file viewer, and the v2 sidebar's Files page
     (`FilesPageTree`), which needs views in the v2 sidebar (on the "Later"
     list). Each pull request's details stay host-drawn content.

Stop after item 4. The rest of the "Later" list waits for the user.

**Theming** (themes, tokens and variants) is tracked with its own status in
[theming_plan.md](theming_plan.md).

**Roadmap:** theming (Stage 1), layout (Stage 2) and menus everywhere (Stage 3) are done, each
with its own plan ([theming_plan.md](theming_plan.md), [layout_plan.md](layout_plan.md),
[menus_plan.md](menus_plan.md)). Stage 5 (product config, [product_config_plan.md](product_config_plan.md)) is skipped, Stage 6 (the trusted React tier, [trusted_tier_plan.md](trusted_tier_plan.md)) is parked and the menus follow-up ([menus_followup_plan.md](menus_followup_plan.md)) is dropped (user decisions 2026-12-07). Current work is dev plugin features (chunk 2, `my-extensions/designs/dev-plugin-chunk2-plan.md`).

**Constraints:**

- Commit and push at each green checkpoint. No upstream PRs or comments.
- The user's dev certificate expires 2026-11-24 20:49 UTC.
- Never use the em dash.

## Stock parity

The fork's changes only restructure code and add extension points. Stock Omnigent, with no
extension and no product configuration, looks and behaves as upstream did at the merge base
(`8761ccdae8`): the same pixels, strings, behaviour and persisted state. Anything that changes
looks or behaviour is behind an opt-in that a product (`product.settings.defaults`,
`product.layout`, an `OmnigentApp` prop) or an extension (`contributes.configurationDefaults`)
turns on. The settings below are registered by built-in extensions and are
`defaultOverridable`, so an extension's `configurationDefaults` can set them; the new ones
default to off. `breakpoints` is a mount or product option, `workbench.activityBar.location`
is the existing activity bar setting (default `"hidden"`), and `connectHostCommand` is the
embedding host's configuration.

| Opt-in | Default | What it turns on |
| --- | --- | --- |
| `breakpoints: "root"` (`OmnigentApp` prop, or `product.layout.breakpoints`) | `"window"` | An embed lays out by its root's box (the mobile layout in a narrow host box), its part sizes clamp to it and its mobile layout is contained in it. By default it reads the window, as upstream. |
| `omnigent.workbench.persistViewState` | `false` | The side bar's open state across reloads; the Files and Changes hidden-files toggle and sort order in the user's settings; each session's view filter text and Changes mode. Off: the side bar opens on every load, the sort stays under its upstream device key, and a session switch clears the filters. |
| `workbench.settings.showSettingsJsonEntry` | `false` | The Appearance row "Options, style and colors" and its search entry, and the palette rows Preferences: Open Settings (JSON) and Preferences: Select Style Variant. `workbench.action.openSettingsJson` opens the editor either way. |
| `workbench.activityBar.location` other than `"hidden"` | `"hidden"` | Besides the activity bar, the palette rows View: Reset Layout, View: Toggle Activity Bar Visibility and View: Reset View Locations. |
| `omnigent.changes.showViewMode` | `false` | The Changes tab's View as Tree / View as List toggle. |
| `omnigent.reconnect.inlineProgress` | `false` | Reconnect host's steps, wait for online, failure and retry inline at the host, a non-modal host menu and its live region. Off: a resumable sandbox is woken directly with its failures as toasts, and a reconnect provider's steps show as a toast. |
| `omnigent.window.lockOverscrollNavigation` | `false` | The touch phone layout's lock on the browser's edge-swipe back navigation (standalone only). |
| `omnigent.tree.arrowKeyNavigation` | `false` | Arrow keys, Home and End move focus between tree rows. Off: each row is a Tab stop and the arrow keys scroll. |
| `connectHostCommand` (host config) | unset | Settings > Import's no-machines line and the new chat's connect instructions show the configured command instead of upstream's text. |

Restored as upstream without an opt-in: the Appearance select's "Theme palette" label and
width, the Changes tab's dark card surface and list roles, the Agents header's height, the
em-dash product strings (Files messages, the Asleep tooltip, the pull request row's label),
Content search's Ctrl/Cmd+Shift+F outside a pending session and the mobile layout, and the
persisted state: the layout state keeps the slots upstream had keys for (panel sizes, the
conversation list's view, collapsed sections, expanded projects and families, the workspace
panel default) in those keys, in upstream's format, and writes its own document only for the
fork's own slots; the Files sort stays under its upstream key; nothing writes a settings
document. An embed without a `workbenchId` shares those keys with the standalone app, as
upstream did; one with an id keeps its own document.

The palette's groups keep the place a source first registered in, so a source that remounts
(the transcript's, once its session loads) doesn't move to the end. Upstream's order depended
on that remount's timing: Session, Conversation, Composer when the palette opened before it,
Conversation after Composer when after. The fork always lists Session, Conversation,
Composer.

The DevHub extension (`thekauer.dev`) turns on `omnigent.changes.showViewMode`,
`omnigent.reconnect.inlineProgress`, `workbench.settings.showSettingsJsonEntry`,
`omnigent.workbench.persistViewState` and the activity bar; everything else stays stock.

The browser harness holds this: `verify.sh --stock --stock-baseline <upstream checkout>`
(my-extensions `dev/verify/stock.py`) captures the stock screens, Settings pages, the palette,
the rail tabs, menus, keys and the embed on upstream and on the fork, and requires 0 px and
identical accessibility snapshots (a pixel counts when its grey-level difference is over 8, the
measure the audit used; a capture's masks.json spots are left out), and the same local
storage keys. The palette's group order is compared order-free, since upstream's depends on
timing.

## Goals

- Let a web UI feature ship as an extension that is written like a VS Code
  extension: a `package.json` manifest, an ES module with `activate(context)` and
  optional `deactivate()`, and `import * as omnigent from "omnigent"`.
- Keep the API to events and plain-data calls, so the host can later move
  extensions into an isolated Worker without changing extension code.
- One broken extension must not break the UI or other extensions.

## What the prototype proves

- Extensions load from local folders through the Vite dev server, with manifest
  validation and clear errors.
- `import * as omnigent from "omnigent"` resolves to a per-extension API instance,
  as VS Code does for `vscode`, with no build step in the extension.
- A native header slot can render extension items without the extension touching
  React, the DOM or the chat store.
- Live data (session cost) reaches an extension through events derived from the
  existing store, including the SSE `session.usage` path and session switches.
- The first real extension, `thekauer.dev` (a personal extension, kept outside
  this repository), shows the active session's cost left of the agent info button.

## Scope implemented

1. **Dev-path loading** (`web/vite.omnigentExtensions.ts`, wired in `vite.config.ts`).
   `OMNIGENT_WEB_EXTENSION_DEV_PATHS` lists extension folders separated by the
   platform path delimiter (`:` on Linux and macOS). For each folder the plugin
   reads `package.json` and validates `name` (lowercase), `publisher`, `version`
   (semver), `engines.omnigent` (a semver range; required, not yet enforced),
   `browser` (an existing `.js`/`.mjs` file whose real path is inside the folder) and
   `activationEvents` (array of strings; unknown events warn). All problems of a
   folder are reported in one message; duplicate ids are rejected. The extension
   id is `publisher.name`.
   - The list reaches the UI as `virtual:omnigent-dev-extensions`; it is empty in
     production builds.
   - `GET /__omnigent/extensions` returns the scan (extensions, errors, warnings)
     as JSON. It is not under the proxied `/v1` paths.
   - Entries are served through Vite's `/@fs/` route. What else is served and
     imported is limited as described in [Security and trust model](#security-and-trust-model).
   - Adding, editing or removing a manifest rescans, updates the allow list and
     the extension list, and reloads the page; no restart is needed. Adding,
     changing or removing a source file rebuilds the allow list.
   - When declared folders are nested, a file belongs to the deepest one.
   - The dev server prints `[omnigent-extensions] loaded <id> <version> from <dir>`
     for each extension, plus warnings and errors.
2. **In-page host** (`web/src/vscodeExtensions/host.ts`, created by
   `extensionHost.ts` from `main.tsx` in every build to run the built-ins, see
   item 18; `devLoader.ts` adds the dev-path extensions). The dev loader is
   imported dynamically under `import.meta.env.DEV`, so production builds
   contain no loader, endpoint, token or Node host code.
   - Each entry is loaded with dynamic `import()`. Its `activate(context)` is
     awaited; `deactivate()` is called on teardown when present.
   - `import * as omnigent from "omnigent"` inside an extension folder resolves to
     a generated module bound to that extension id (`getExtensionApi(id)` in
     `apiRegistry.ts`). The host registers the API before importing the entry.
   - A failed load, a missing `activate`, or `activate` throwing or rejecting is
     logged as `[omnigent-extensions] <id>: ...`; whatever the extension created
     so far is disposed, and the other extensions still activate.
   - Every entry starts loading at boot, also for `onStartupFinished`
     extensions; only `activate` waits for the activation event. The dev server
     speaks HTTP/1.1, so the browser opens about six connections per origin, and
     the app keeps three or four long-lived SSE streams open
     (`conversationRegistry.ts`, `streamSlots.ts`); module requests made after
     those streams open queue behind them and took well over 10 seconds.
   - Loading the entry and its imports gets 20 seconds (`LOAD_TIMEOUT_MS`), so a
     top-level `await` that never settles is covered. `activate` then gets 10
     seconds (`ACTIVATION_TIMEOUT_MS`, as in the V1 view host); waiting for the
     activation event counts against neither. An entry that finishes loading
     after its load timed out, or after the host was disposed, is never
     activated. A hanging one is logged as failed and
     does not block `start()` or the other extensions; if it finishes later, its
     `deactivate()` runs and everything it created is disposed. The id is not
     activated again in this page, and its API instance is inert from the
     timeout on: `createSessionHeaderItem` returns an inert, unregistered item
     and event subscriptions are no-ops, each logged.
   - Every listener an extension registers on a host event is wrapped: a throw or
     rejection is logged with the extension id and does not reach other listeners.
     A returned promise is recognized by shape (a `then` method), not with
     `instanceof Promise`: the app's telemetry (`lib/telemetry.ts`) loads
     zone.js, which replaces the global `Promise`, so its promises would be
     missed. The same holds for `EventEmitter` listeners.
   - `activationEvents`: `*` activates at boot, `onStartupFinished` after the
     window `load` event. Anything else warns; an extension with no supported
     event is not activated.
   - An id activates at most once per page. The browser caches an entry module
     (and the generated `omnigent` module) bound to the API instance of its first
     activation, so a second activation after a deactivate or a timeout could not
     get a working API. Activating it again is skipped with a warning that names
     the reason (its teardown is still pending, or it already ran in this page;
     reload the page). A rescan reloads the page, so editing an extension still
     works without a restart.
   - `dispose()` cancels activations still loading or activating: they resolve
     as skipped at once, and if one finishes later its `deactivate()` runs and
     everything it created is disposed, so it never joins the active set. After
     `dispose()`, `activate` is skipped.
   - Once an extension's API is disposed, host events already being delivered do
     not reach its listeners, and `createSessionHeaderItem` returns an inert item
     without registering anything.
3. **VS Code basics** (`base.ts`). `Disposable` (with `Disposable.from`),
   `EventEmitter<T>` and `Event<T>` with VS Code semantics: an event is a function
   taking `(listener, thisArgs?, disposables?)` and returning a `Disposable`; a
   listener that throws does not stop the others; listeners added while firing
   take effect on the next fire. `ExtensionContext` has `subscriptions` (disposed
   in order on deactivate) and `extension.{id, version}`.
4. **API** (`api.ts`, typed in `omnigent.d.ts`).
   - `omnigent.window.createSessionHeaderItem(id?, alignment?, priority?)` (with
     and without the id, like `createStatusBarItem`) returns an item with `id`,
     `alignment`, `priority`, `text`, `tooltip`, `show()`, `hide()`, `dispose()`.
     `SessionHeaderItemAlignment.Left` / `.Right`. Text is plain, single line,
     capped at 40 characters; tooltip plain, capped at 200 (host side).
     `number` (`{ value, format?, prefix?, suffix? }`) draws the item as an animated
     number (NumberFlow, digits rolling to the new value; static under
     `prefers-reduced-motion`). The host keeps a frozen copy: a finite value, only the
     allow-listed `Intl.NumberFormat` options (`style` decimal, currency or percent,
     `currency`, `currencyDisplay`, the fraction digits, `notation` standard or compact,
     `compactDisplay`, `signDisplay`, `useGrouping`) in the host's locale, prefix and
     suffix up to 8 characters each. A bad format, a non-finite value or output over 40
     characters falls back to `text`, which stays required: it is the label and what
     shows while the renderer loads.
   - `omnigent.sessions.activeSession` (`{ id } | undefined`),
     `onDidChangeActiveSession`.
   - `omnigent.sessions.onDidChangeUsage` with
     `{ sessionId, totalCostUsd: number | null, costHidden, usageByModel }` and
     `omnigent.sessions.activeSessionUsage` for late activators. Values are frozen
     copies; store updates are coalesced per microtask.
   - `omnigent.version`, `omnigent.Disposable`, `omnigent.EventEmitter`.
   - Resources an extension forgets to dispose (items, listeners) are disposed
     when it deactivates.
5. **Header slot** (`SessionHeaderItems.tsx`, rendered by `ChatHeader` immediately
   left of `AgentInfoButton`, under the same `!pending && conversationId`
   condition). Desktop only (`hidden md:inline-flex`), muted small text, tooltip
   through the shared tooltip component, `data-testid="session-header-item-<id>"`.
   Items are per window, not per session. With no visible item the slot renders
   nothing.
   - Order: left-aligned items first, then right-aligned items next to the info
     button. Within a group, higher priority sits closer to that group's edge
     (left edge for `Left`, the info button for `Right`), then by id.
   - An item with a `number` renders `AnimatedHeaderNumber.tsx`, the only importer of
     `@number-flow/react`, through `lazy()` with the text as the Suspense fallback, so
     the library is fetched only once an extension uses it; the text stays as the
     visually hidden label and NumberFlow is `aria-hidden`.
6. **Typed API**: `web/src/vscodeExtensions/omnigent.d.ts` (`declare module
"omnigent"`, modeled on `@types/vscode`). The host implementation is checked
   against it. Extensions vendor a copy until typings are published; the verify
   script fails when the copy drifts.
7. **Store seam**: the chat store's conversation state gains `sessionCostHidden`,
   following the latest cost report (set by the session snapshot, the usage read,
   reconnect and SSE `session.usage`). The snapshot and usage-read paths set it
   under the same staleness and revision guard as `sessionCostUsd`, so the flag
   and the cost always come from the same report. Nothing in the UI reads it yet besides the
   sessions API.

8. **Node entries** (`main` in `package.json`, like VS Code's `main` next to
   `browser`; `web/vite.omnigentNodeExtensions.ts`, `web/vite.omnigentNodeHost.mjs`).
   - `main` is optional and validated like `browser` (an ES module whose real
     path is inside the folder).
   - The dev plugin runs every Node entry in one child process (`fork`, IPC),
     like VS Code's extension host process: extension code never runs in, or
     blocks, the dev server. Dev server shutdown stops it. The host runs in its
     own process group, so processes it spawned die with it.
   - A manifest change, or an edit to any file of an extension with a Node
     entry, restarts the host once its running calls finish, or after a 30
     second grace that fails the calls still running (Node has no hot reload).
   - An unexpected exit fails the calls in flight and restarts the host with
     backoff: 1 second, doubling up to 30, reset after 60 seconds of uptime.
     While the host is down, the command endpoint answers 503.
   - `uncaughtException` and `unhandledRejection` are logged against the
     extension; `process.exit` from extension code is refused.
   - A call fails when its timeout passes (15 minutes by default;
     `registerCommand(id, handler, { timeoutMs })` sets it, at most 24 hours)
     or the page disconnects. There is no cancellation token yet, so the
     handler keeps running until it finishes or the host restarts. Results are
     capped at 1 MiB.
   - `import * as omnigent from "omnigent/node"` resolves, through Node module
     hooks in that process, to the extension's Node API: `version`,
     `Disposable`, `commands.registerCommand`, `window.withProgress` and
     `window.createOutputChannel` (lines go to the dev server output as
     `[omnigent-extensions] <id> (node): ...`). Loading gets 20 seconds and
     `activate` 10, as in the page.
   - The page runs a Node command through
     `POST /__omnigent/extensions/<extension id>/commands/<command id>` with
     `{"args": [...]}`. The answer is NDJSON: `{"type":"progress",...}` lines
     from the command's `withProgress` (start, report, end, per scope), then one
     `{"type":"result","value":...}` or `{"type":"error","message":...}`.
     Guards are listed in the trust model below.
   - The virtual module gives the page the endpoint, the per-boot token and
     each extension's Node command ids; it waits for the Node entries to
     activate (40 seconds at most). In builds it exports `null`, and no plugin
     server code runs.
9. **Commands** (`commands.ts`, `nodeCommands.ts`). One registry per window,
   shared by all extensions, as in VS Code. `registerCommand` returns a
   `Disposable`; a duplicate id (page or Node) throws. `executeCommand` runs a
   page command or routes to the Node command of the same id, and rejects for
   an unknown one. Arguments and results are copied as JSON. An extension's
   command ids start with its own id, and `omnigent.` is reserved for
   built-in owners (page and Node alike); the shell's bridge
   (`omnigent.revealInFiles` from the file viewer) runs only built-in
   commands.
10. **Progress and messages** (`progress.ts`, on the app's sonner toasts;
    `web/src/lib/hostProgress.ts` for the host location).
    `window.withProgress({ title }, task)` shows a loading toast with the
    latest reported message; it is dismissed when the task resolves and
    turns into an error toast with the error's message when it rejects (the
    promise rejects too). `showInformationMessage` and `showErrorMessage`
    show plain toasts. With items (`showInformationMessage(message, ...items)`,
    `showWarningMessage`, `showErrorMessage`; at most two, each a plain title of at most 80
    characters), the toast's buttons resolve the promise to the chosen title, or `undefined` when
    the toast is dismissed or times out (menus plan MN12, decision 16). Progress a Node command reports joins the calling
    extension's latest open progress, or gets its own toast when none is open.
    - Progress locations, as VS Code's `ProgressOptions.location`:
      notification (no `location`, the toast above); `{ viewId }` (scope item
      21: above a view's rows); and `{ hostId }`, VS Code's
      `ProgressLocation.Window` scoped to one host: a small spinner (the app's
      `Spinner`) and the title, then the latest message, drawn by the host in
      that host's badge: in the host menu in place of "Reconnect host", and
      beside the composer's host trigger in place of "Offline · Reconnect", in
      the same text style. The newest open progress at a host is shown. A
      failure is not shown at either location; Node progress joins a
      host-located progress like a notification's.
    - `HostProgressLocations` also keeps a host's last reconnect failure
      (short text and detail), set and cleared only by Reconnect host.
11. **Host reconnect providers** (`web/src/lib/hostReconnectProviders.ts`,
    shipped in builds; like VS Code's remote authority resolvers).
    - `hosts.registerReconnectProvider({ canReconnect(host), reconnect(host,
progress) })`, where `host` is plain data: `{ hostId, name, status,
sandboxProvider, resumable }`.
    - `useSessionReconnect.reconnect()` asks the providers in registration
      order and runs the first whose `canReconnect` is true; with none, it does
      what it did before (desktop reconnect or the reconnect dialog).
    - The built-in provider (`omnigent.serverWake`, registered by the module
      itself, so always first) claims resumable managed hosts and runs the
      existing server wake; behavior is unchanged, and it decides
      synchronously on the click as before.
    - `canReconnect` may be async. A throw, a rejection or no answer within 5
      seconds counts as `false` and is logged, so a broken provider cannot
      break the ones after it or the default behavior. Clicks while a provider
      answers are ignored; an answer that lands after the session changed is
      dropped. Answers are checked as thenables, since a page may replace the
      global `Promise`.
    - The host menu asks every provider about an offline host when it opens,
      and ignores the answers, so providers can warm caches before the click.
    - Reconnect host runs every provider, built-in or extension, the same
      way, with no toast: its progress is the host location above, starting
      with "Reconnecting...". The provider's `progress` (and a Node command's
      progress while it runs) reports the next steps, such as "Starting
      machine..." and "Starting omni...". The menu stays open on the click, so
      the steps replace the item there.
    - Clicking again while it runs does nothing new: it joins the run (the
      item and the inline button are replaced by the spinner anyway), and a
      joined run's reporters all get the progress so far and the rest.
    - When `reconnect` resolves, the host shows "Waiting for host...",
      re-polls the session's `/health` and invalidates the hosts query every
      2 seconds, and clears the progress as soon as the host reads online, so
      the badge shows the normal online state and Reconnect host disappears.
      After 90 seconds it shows "Host didn't come online" instead, with the
      provider's `{ detail }` (a summary of what ran) in the tooltip.
    - A rejection shows "Reconnect failed" inline, red, with the error (and
      any sign-in hint it carries) in a tooltip and the detail in an
      `aria-describedby` text; Reconnect host stays next to it as the retry,
      which clears the failure. With the menu closed it shows beside the
      composer trigger as "Reconnect failed · Reconnect".
    - The built-in wake reports the same steps ("Reconnecting...", the
      server's launch stage, then "Waiting for host...") and keeps its own
      end conditions (online, the health-poll count, the stage limit, a
      stopped stage); its error toasts became the same inline failures.
    - Inline state belongs to the session on screen: a session or host switch
      and an unmount end the progress and clear the failure, and a late answer
      of the old run shows nothing. An extension provider's run stays shown at
      its host (its steps, from the API's per-host run) until it settles, so
      opening the session again shows it running; what it resolves to is only
      seen by the session that started it. A stored failure clears once the
      host reads online.
    - Only a badge with a retry (the composer's, and the mobile header's)
      shows a failure; a grid cell's badge spins its dot while a reconnect
      runs and shows no step beside it. Each badge has one `aria-live`
      region, mounted from the start, that speaks the step or the failure
      (with its detail); the visible step texts are not live regions. The
      host menu is not modal, as the header's and the agent picker's, so the
      rest of the page stays reachable while it is open or closing.
    - While a reconnect runs, the offline composer placeholder reads
      "Reconnecting..." instead of asking for a reconnect.

12. **Rail view registry** (`web/src/shell/railViews.ts`, `railTabs.ts`,
    `railViewIcons.ts`, `workspacePanelTabs.ts`; shipped in builds).
    - The rail's tab ids are `BUILT_IN_RAIL_TABS` plus `ext:<view id>` for
      extension views; `isRailTab` (one function, used by the per-session store)
      accepts both, so a selected extension tab survives a reload. Unknown or
      malformed ids are still dropped on restore.
    - `railViews` holds each view as plain data: contribution (`id`,
      `extensionId`, `name`, `icon`) plus state (`title`, `description`,
      `badge`, `message`, `loading`, title `actions`, `tree` model). Views sort
      by extension id, then manifest order, and follow the built-in tabs in the
      strip, with the next ⌃N digits, in the narrow-rail picker too.
    - `railTabDescriptor(tab, views)` gives every trigger its descriptor: a
      built-in's from `WORKSPACE_PANEL_TABS` (unchanged), a view's from the
      registry (badge drawn like the Changes count). `resolveWorkspaceActiveView`
      has an `extension` scope; the content slot renders `ExtensionRailView`.
    - Extensions load after the app mounts, so `main.tsx` marks the registry as
      loading while the dev loader runs: a restored `ext:` tab shows a spinner
      until its view registers, and falls back like any unavailable tab once
      loading settled without it. Builds never load extensions, so an `ext:`
      tab from a dev session falls back at once there.
    - Icons are lucide names from an allowlist (`file-diff`, `git-compare`,
      `list-tree`, `list`, `refresh-cw`, `git-branch`, `github` and a few more), or
      an extension's own SVG icons (`contributes.icons`,
      [extension_icons.md](extension_icons.md)); anything else draws a generic icon.
13. **Tree views** (`window.createTreeView(viewId, { treeDataProvider })`;
    `treeView.ts` turns a provider into the plain `RailTreeModel` the rail
    draws, `ExtensionRailView.tsx` and `treeRows.ts` draw it).
    - `getChildren(element?)` and `getTreeItem(element)` may return promises;
      elements stay in the host, the rail sees handles (`id:<TreeItem.id>`, or
      parent plus label) and checked, capped items.
    - `TreeItem` fields: `label`, `description` (`true` uses the resource's
      folder), `tooltip`, `resourceUri` (`{ path }`), `iconPath` (`file`,
      `folder` or an allowlisted icon), `decoration` (`text`, `parts` with a
      `text` and a `tone` of added, removed or muted, and `title`),
      `gitStatus`, `collapsibleState`, `command`, `contextValue`, `id`.
    - Rows: a collapsible `folder` item is the Files tree's folder row (icon,
      chevron on hover, colored name with `/`, status dot, copy button); other
      collapsible items are the Changes list's group header (chevron, icon,
      label, description as the count); a resource leaf with a `description` is
      the Changes list's row (name, folder subtitle, diffstat, A/M/D, copy and
      download on hover); one without is the Files tree's file row (indent
      guides, colored name, A/M/D, decoration in the trailing column).
    - Windowed with the same virtualizer settings as the Files tree (rows of a
      tree without folders are spaced like the Changes list). Expand state is
      kept per view and chat session for the page's lifetime;
      `onDidChangeTreeData` reloads the roots and then each open node level by
      level, swapping them in at once.
    - Clicking a row runs its `command` (JSON arguments); a failure is logged
      against the extension. A provider that throws shows no rows and is logged.
    - `TreeView` has `title`, `description`, `message` (shown above the rows),
      `badge` (`{ value, tooltip }`, on the tab) and `dispose()`, which leaves
      the view in VS Code's "There is no data provider registered" state.
14. **Contributions** (`contributions.ts`, `viewsService.ts`; `contributes` is
    passed through by the dev plugin and checked in the page).
    - `contributes.views["<container>"]`: `{ id, name, icon, when?, visibility?,
      contextualTitle?, initialSize? }` (layout plan L3). Ids must start with the
      extension id. The container is `omnigent.rightPanel` (the classic rail, drawn as
      tabs), `omnigent.conversations` (the primary side bar's sessions) or one an
      extension contributes; views of a container no one registered are refused with
      a warning when they register. Views register before the extension activates and
      show "Loading" until it settled. `when` gates the view (a rail tab, a side bar
      pane); `visibility` `hidden` leaves it out and `collapsed` starts a stacked
      view collapsed (the user's toggle is layout state, `workbench.views`).
      `initialSize` is a stacked view's flex weight; `contextualTitle` is kept for a
      view moved out of its container (reserved until views move). Built-in extensions may name a
      host component as the body (`builtInView`: `navigation`, `conversationList`,
      ...; `shell/builtInViews.ts`), the trusted tier's first seam.
    - `contributes.viewsContainers`: `{ activitybar?, secondarySidebar?, panel? }`, each
      an array of `{ id, title, icon? }`. `activitybar` containers are the primary side
      bar's: it draws one at a time (the sessions by default), and the activity bar
      (`workbench.activityBar.location`, layout plan L4) switches between those with a
      view to show, each item carrying its views' badges summed, `secondarySidebar` (an Omnigent key) containers' views are tabs of
      the classic rail after its own, `panel` is reserved. A container id is the
      extension id or starts with it.
      The side bar stacks its container's views (a built-in view as drawn, a tree
      view as a pane whose header collapses it); the right panel draws its views as
      tabs.
    - `contributes.viewsWelcome`: `{ view, contents, when? }`: a view's empty state
      (no rows, no message, or no data provider yet). Each line of `contents` is a
      paragraph; `[text](command:id)` is a link, a line holding only a link a button.
      `view` may also be a host empty state (menus plan MN12): `omnigent.newSession.landing`
      (the new session landing, under its hero), `omnigent.chat.empty` (an empty session's
      transcript) or `omnigent.sideChat.empty` (an empty side chat). The host draws nothing
      where no extension contributes. Text is plain and capped (no images, HTML or reference
      definitions; 500 characters a text, 20 lines); a link runs only a command its extension
      declares in `contributes.commands` (or a built-in), and the product's `hiddenCommands`
      drops a button, keeping a link's text; the product's `contributions` deny for the host id
      removes the welcome.
    - `contributes.menus["viewContainer/title"]`: `{ command, when?, group }`, with the
      `viewContainer` context key set to the container's id. Group `navigation` is
      drawn in the side bar's header row (before the host's own search and collapse
      buttons) or the rail's trailing controls.
    - `contributes.commands`: `{ command, title, icon, toggled?, category?, enablement? }`;
      `toggled` is a `when` clause, and a button of such a command has `aria-pressed`;
      `enablement` (VS Code's) is a `when` clause that disables the command. Titles are plain
      text: one line, at most 80 characters, format characters, bidi controls and `$(icon)`
      syntax dropped.
    - `contributes.menus["view/title"]`: `{ command, alt?, when?, group }`, `group` as
      `name@order`. Entries in group `navigation` are buttons in the view's title bar,
      styled like the Changes tab's Refresh; other groups go to the title bar's "..." menu
      (menus plan MN2), a separator between groups, as do `viewContainer/title`'s. In a view
      or container another extension owns, a third party draws at most 2 inline buttons (the
      rest in its own group of the "..." menu, after the owner's) with its extension's name in
      the tooltip or beside the row; in the title bar at most 2 per region, past that none.
      While Alt is held an entry with `alt` shows and runs that command. A row or a tooltip
      shows the command's key: the first `contributes.keybindings` entry whose `when` holds
      and that the key would run. An entry clicked runs only while it is still in the menu and
      its command's `enablement` holds. Entries sort
      VS Code's way: by group (`navigation` first, then by name), then `@order`, then title.
      One registry holds every menu (`web/src/menus/`, menus plan MN1): one entry per command
      per menu, an entry whose `when` holds over one that doesn't, then the command's owner's
      or a built-in's; an entry draws its command's owner's title, icon and toggle, and a
      tooltip only when it is the owner's; at most 20 entries per extension per menu, 200
      per menu, 10 submenus per extension (ids under the extension's id) nested at most 3
      deep; a third party's entry whose title reads like a built-in entry's on the same
      surface is refused, as is one titled like a host-drawn control ("Open in", the title bar's
      layout toggles and command center, the account's Settings). Unknown containers, menus and
      malformed entries are warnings; an invalid `when` never holds.
    - Every command a third party declares has a Command Palette row (menus plan MN4), in
      both palettes, under "Extensions": `Category: Title`, its icon and its key. Its owner's
      `contributes.menus["commandPalette"]` entries gate it (`{ "command": ..., "when":
      "false" }` hides it); a command that needs a menu's args declares
      `"omnigent.requiresArgs": true` and gets no row; one that opens a host picker page, such as
      `workbench.action.selectTheme`, declares `"omnigent.continuesInPalette": true`, so its row
      runs with ⌘K still open and the page shows in its place (⌘K closes once the command ran
      if it showed none; it runs under the palette's focus, so it is not for a command that
      moves focus or opens its own dialog). While its `enablement` doesn't hold the
      row is greyed, and no menu entry, button, navigation row or key runs it (a key then
      reaches whatever else takes it); `commands.executeCommand` still runs it, as in VS Code.
      Built-in commands keep the palette's own rows.
    - The user hides and orders entries in the settings JSON only (menus plan MN3), with no UI
      of its own: `workbench.menus.customizations`, `{ "<menu id>": { "hidden": [<command or
      submenu id, or * pattern>], "order": { "<id>": "group@order" } } }`. Menu ids are the
      registered menus' (`view/title`, `viewContainer/title`, `sidebar/navigation`,
      `titleBar/left|center|right`) and submenus' ids; the title bar's built-in items are
      `builtInItem:<kind>` (`brand`, `commandCenter`, `layoutControls`, `account`). The settings
      JSON editor completes the menu ids and, per menu, its entries' ids, describes them on
      hover, and reports unknown menus, ids and patterns that name nothing, and malformed
      `group@order` values. An extension's `configurationDefaults` for the key hide and order
      only its own entries (a built-in's any); a product's default (`product.settings`) and then
      the user's value apply over them, a menu's `hidden` there replacing the defaults' for that
      menu; under a product lock of the key only the product's value applies. The side bar
      navigation's built-in rows can be hidden and ordered; with no customization they keep their
      manifest order, before other extensions'.
      A third party's order rule for an entry is its own (the trusted layers' rule wins over it);
      another extension's rule never applies to the entry. The all-menus key `"*"` hides in every
      menu. A product's malformed value fails closed for its menu and a malformed order rule is
      warned about and left out; the user's value overrides a product default, and a product lock
      fixes the value (`docs/extending/menus_plan.md`, "Validation 1 rules").
The product's `menus` (`product.menus`, from the embed's `product` prop, `web/product.json` or the
server's `product: menus:`) adds `hidden`, `hiddenCommands` (gone everywhere, refused), `replace`,
`order`, `contributions` (per menu `allow` and `deny` extension id patterns; `"*"` covers every
menu) and `lock` (`true`, or menu ids). Each mount has its own policy, built from its own prop over
the build's and the server's. The menus apply it per mount: a hidden entry is gone from that mount's
menus and palette, `hiddenCommands` refuse to run (`executeCommand` included), `replace` puts the
product's command in a built-in's place, `lock` leaves the user's hiding and order unread for the
menu, and a malformed `hidden` entry closes its menu (every entry hidden). The keys
and the fail-closed table are in `docs/extending/menus_plan.md`, "Product control"; the parts still
to come (the shell's own built-in shortcuts, and the window-level stores) are listed there too.
15. **`when` clauses and context keys** (`when.ts`, `contextKeys.ts`). `key`,
    `!`, `==`/`===`, `!=`/`!==`, `&&`, `||`, parentheses, `true`/`false`,
    quoted or bare values; precedence `!`, then comparisons, `&&`, `||`. Values
    compare by their string form, `true`/`false` as booleans. Context keys are
    window-wide, set by `commands.executeCommand("setContext", key, value)`
    (strings, numbers, booleans, null or short arrays; `undefined` removes); the
    view/title evaluation adds `view` (the view's id). Unlike VS Code, an extension sets only
    keys under its own id (`<publisher>.<name>.`, and not under a longer loaded extension's
    id), whether it calls `setContext` itself or a menu entry, tree item, title bar item or
    welcome link of its runs it; host keys (`config.*`, `view.*`, `omnigent.session.*`,
    `omnigent.serverFeature.*`, any key the host set) are refused with an error naming the key.
16. **Built-in commands and workspace data** (`builtinCommands.ts`,
    `workspaceService.ts`, `web/src/shell/workspaceBridge.ts`).
    - `omnigent.openFile(path)` calls the shell's `openFileViewer`;
      `omnigent.refreshChangedFiles()` invalidates the session's
      `["workspace-changed-files", id]` query. The shell (AppShell) registers
      both on the bridge and publishes the active session's changed files from
      its existing query, so SSE `session.changed_files.invalidated` and the
      end-of-turn refetch reach extensions with no new fetches.
    - `workspace.getChangedFiles()` returns a frozen camelCase snapshot
      (`path`, `name`, `repositoryRoot`, `status` added/modified/deleted,
      `bytes`, `modifiedAt`, `linesAdded`, `linesRemoved`), `undefined` while
      loading; `workspace.changedFilesError` says why they could not be
      loaded; `workspace.onDidChangeChangedFiles` fires `{ sessionId, files,
error? }`, coalesced per microtask, also on session switches.
17. **`context.workspaceState`** (`memento.ts`, stored by
    `lib/sessionWorkspaceState.ts`). Synchronous `get(key, default?)` (a copy),
    `keys()`, and `update(key, value)` (JSON; `undefined` deletes), always on
    the chat session on screen at the call. Stored as the session's
    `extensionState` bucket, so it shares the store's LRU of 100 sessions; per
    session at most 20 extensions, 50 keys of up to 128 characters and 8 KiB of
    JSON per extension. `update` rejects without a session or over a cap;
    stored buckets that break a cap are dropped on read.

18. **Built-in extensions** (`web/src/builtinExtensions/`,
    `vscodeExtensions/extensionHost.ts`, `builtinApi.ts`, `manifest.ts`).
    - Each built-in is a folder `<publisher>.<name>/` (publisher `omnigent`)
      with a `package.json` manifest of the same shape as a dev extension's
      and an entry module. `index.ts` imports them statically and checks
      their manifests with the validator the dev plugin uses
      (`manifest.ts`, pure, also run in a unit test); a manifest that fails
      is logged and left out.
    - Built-in code uses the same typed API through a static binding,
      `bindExtensionApi(id)` (getters onto the instance the host registers
      before activation). A unit test keeps the boundary: built-in sources
      import only relative files, `omnigent` types and that binding; no
      React, store or other app code.
    - `startExtensionHost()` in `main.tsx` creates the window's one host and
      its services and starts the built-ins before the first render, in
      every build. Contributions register synchronously, and a statically
      imported entry activates within microtasks, so a built-in view is
      there for the first paint. The dev loader adds dev-path extensions
      to the same host and sets the Node command route
      (`CommandRegistry.setNodeRoute`), still only under
      `import.meta.env.DEV`.
    - The embed (`OmnigentApp` in `embed.tsx`) runs the same host through
      `useWindowExtensionHost()`: it starts the host and the built-ins
      before its first render and holds it while mounted. Every
      `OmnigentApp` on the page shares the one host; after the last one
      unmounts it is disposed (deferred a task, so a StrictMode or route
      remount keeps it), unless the standalone app keeps it for the page.
      Dev-path extensions never load in the embed.
    - Built-ins have no load timeout (the module is in the bundle) and 60
      seconds to activate. When one fails, its views show an error state
      ("<name> could not be loaded") and the failure is logged; a built-in
      tab whose view never registered shows the same error, never a blank
      panel.
19. **Built-in tabs backed by extension views.** A built-in extension's
    view may name `builtInTab` (refused with a warning for other
    extensions). It then stands in for that tab: the tab keeps its id
    (`changes`, so a saved `rightRailTab: "changes"` still works), its place,
    its ⌃N digit and its visibility rule, and takes its label, icon and
    badge from the view. `resolveWorkspaceActiveView` routes such a tab to
    the `extension` scope with the view's id; the extension strip leaves
    the view out.
20. **Workspaces on screen** (`shell/workspaceBridge.ts`,
    `useWorkspaceBridgeSource.ts`). Each workspace surface registers a
    source: AppShell for the session in the route, and each grid cell; the
    most recently activated active source is the one on screen (AppShell
    while not in the grid, the selected cell in it). A source publishes the
    session's changed files, why they cannot load (`availability`:
    agent asleep, sandbox offline or starting; or an error string), whether
    the host serves an asleep agent's files, and its file settings (sort
    order, hidden files), and handles `openFile`, the refresh and settings
    changes. `workspace.activeSessionId` and `workspaceState` follow it, so
    a grid cell's Changes tab shows that cell's files and opens them in that
    cell. A view drawn for a session other than the one whose data the
    provider has waits ("Loading…") instead of showing another session's
    rows. A grid cell also drops a saved `ext:` tab whose view is gone, as
    AppShell does.
21. **API additions for workspace views.**
    - `workspace.availability`, `servedFromHost`, `activeSessionId`; the
      change event carries the first two.
    - `workspace.getConfiguration(section)` / `onDidChangeConfiguration`,
      as in VS Code, for `omnigent.files.sortOrder` and
      `omnigent.files.showHidden` (shared with the Files tab and the file
      viewer's prev/next order); each is also the context key
      `config.<name>`, so `when` and `toggled` can read it.
    - `TreeView.visible` / `onDidChangeVisibility` (VS Code), fired as a
      drawn copy mounts, unmounts, or its rail is hidden. The Changes
      extension refetches a list that failed when it comes on screen (the
      502 on a first fetch), as the classic tab's own query did on mount;
      the host has no second retry of its own.
    - `TreeView.filter` / `onDidChangeFilter` with the view contribution's
      `filter: { placeholder, ariaLabel }`: a host-drawn filter field above
      the rows, its text kept per view and chat session; the extension
      filters its own data.
    - `TreeView.message` takes `[text](command:id)` links (drawn as buttons,
      as a trusted `MarkdownString`), `messageSeverity: "error"`, `notice`
      (host-drawn states: agent asleep, sandbox offline or starting), and
      `tag` (a pill after the title, such as "Asleep").
    - `TreeItem.size` (bytes, drawn like the list's file size).
    - Menus: group `filter` of `view/title` draws next to the filter field;
      `contributes.submenus` with their own menus, drawn as a dropdown whose
      button names the toggled entry (a sort order); menu entries may set
      `tooltip` and `tone: "warning"`. While a title action's command runs,
      its button is disabled and its icon spins.
    - More allowlisted icons (sort, eye-off, moon and others).
22. **The built-in Changes tab** (`builtinExtensions/omnigent.changes/`).
    The flat list with folder subtitles, A/M/D and `+N −M`, repository
    groups, the search field ("Find changed files by name"), the Sort menu
    and hidden-files toggle (on the shared settings), Refresh, copy, download
    and reveal on rows (host row actions of resource rows), the changed-file
    badge, scroll restore (host-side for every view, per view and session),
    the agent-asleep and sandbox states, the "Asleep" tag, and the
    "N files hidden. Click to show" and "No changed files match" lines.
    Plus "View as Tree" / "View as List" (`omnigent.changes.viewMode`
    context key), kept per chat session in `workspaceState`. The mobile
    drawer draws the same view with a close button; grid cells draw it for
    their own session.
    - Hardening from the review of the previous step: all sessions'
      mementos share a 256 KiB cap (oldest dropped first) and a full
      storage quota evicts the oldest mementos and retries; a `__proto__`
      key is stored like any other; the store's parse is cached by its raw
      text; `when` clauses are capped at 1024 characters and 32 levels of
      nesting; tree handles are kept for the current and the previous root
      load only; tree reloads are coalesced per animation frame, no-op view
      updates are skipped, and AppShell subscribes to view ids only.
    - Fixes from the M1 review: on a grid route AppShell's own workspace
      source is inactive (a parent's effects run after its children's, so
      it would otherwise sit in front of the selected cell and leave its
      Changes tab loading); the built-in import boundary test reads every
      import form (static, side-effect, type-only, dynamic, re-exports) with
      the TypeScript scanner and resolves relative paths, which must stay in
      the extension's folder; a menu entry's `tooltip` may name context keys
      as `${key}` (its own `<extension id>.*` keys, `view` and the host's
      `config.*` settings only), so the hidden-files warning names the count again ("3
      files in hidden directories. Click to show."); tree rows put the
      diffstat before the A/M/D letter, as list rows do; the Sort menu is
      hidden while the list failed (`omnigent.changes.loadFailed`); and a
      failed list shows the server's `detail` (such as a `git status`
      timeout) rather than "502 Bad Gateway".
    - Host behavior built-ins rely on, part of the API: a tree item with a
      `resourceUri` and a `description` and no children is drawn as the
      Changes list's row (`ChangedFileRow`: name, folder, diffstat, A/M/D,
      size, with copy, download and reveal on hover); a collapsible item
      with `iconPath: "folder"` as the Files tree's folder row; any other
      resource leaf as the Files tree's file row. A built-in tab is looked up
      by its view's `builtInTab` (WorkspacePanel, FilesPanelDrawer and grid
      cells all resolve `changes` that way), so the view's id can change
      without touching the shell.

23. **API additions for M2** (`omnigent.d.ts`).
    - `contributes.views[...].searchInput`: `{ placeholder, ariaLabel,
submitTitle, options: [{ id, title }], fields: [{ id, label,
placeholder }], fieldsToggle: { title, ariaLabel }, fieldsHint, hint }`.
      The host draws the form in place of the view's title bar (as VS Code's
      Search view keeps its title in the container) and keeps its value per
      view and chat session. `TreeView.searchInput` (like a
      `SourceControl.inputBox`): `value` (`{ query, options, fields }`),
      `onDidChangeValue` (also on a workspace switch), `onDidAccept` (Enter or
      the button, only while `enabled` and without a `validationMessage`),
      `validationMessage` (drawn as an alert) and `enabled`.
    - `workspace.findTextInFiles(query, { include, exclude }, token?)` with
      VS Code's `TextSearchQuery` (`pattern`, `isRegExp`, `isCaseSensitive`,
      `isWordMatch`): the workspace on screen at the call, through the
      existing content-search route (the workspace API first). Resolves to
      `{ matches: [{ path, line, column, preview: { text, matches } }],
limitHit, message }`; a cancelled token aborts the request and rejects
      with an error named "Canceled". `workspace.validateTextSearchQuery`
      says why a query cannot run (`tooLong`, `unopenedGroup`, `verbose`),
      the whole-word checks the classic form made before sending.
      `include` and `exclude` must be strings of at most 4096 characters
      (otherwise a TypeError, never a silent cut), and at most 2000 matches
      come back, with `limitHit` set past that.
      `workspace.onDidChangeActiveSessionId` fires when another workspace
      comes on screen, for views that keep per-session state without
      following every changed-files update.
      `CancellationTokenSource` is exported, as in VS Code.
    - `contributes.keybindings`: `{ command, key, mac?, when? }` with keys like
      `ctrl+shift+f` (letters, digits, F1 to F12), matched on the physical key
      by one capture listener on the window, so they work from editors and
      terminals; a match runs the command and stops the event. A chord must
      hold Ctrl, Cmd or Alt or press an F-key, and one the app already owns
      (its shortcut registries, window and text-editing keys) is refused with
      a warning; built-ins override an app chord only through an allowlist
      (`appKeyChords.ts`: content search's ⌘⇧F). While a text field has
      focus (the `inputFocus` context key), only Ctrl or Cmd chords run, and
      AltGr off macOS is typing, not Ctrl+Alt.
    - Theme contributions (theming plan M6, `docs/extending/theming_plan.md`):
      `contributes.themes` `{ id, label, uiTheme, path, family? }` (`uiTheme`
      light or dark, VS Code's `vs`/`vs-dark`/`hc-*` accepted; the full id is
      `<extension id>/<id>`; a `family` pairs a light and a dark member, and a
      theme without one forces its mode), `contributes.colors`
      `{ id, description, defaults: { light, dark } }` registered as
      `--x-<encoded extension id>-<id>` (an injective encoding without `-`:
      `a`-`z` and `0`-`9` stay, `.` is `__`, any other character `_` and two hex
      digits, so `acme.theme-fixture`'s `glow` is `--x-acme__theme_2dfixture-glow`;
      a VS Code-style id `<extension id>.<camelCaseName>` is taken too, its name in
      kebab case: `thekauer.dev.costBadge` is `--x-thekauer__dev-cost-badge`),
      and `contributes.fonts` `{ family, src, weight?, style? }` (`.woff2` only),
      loaded with the FontFace API as `x-<encoded extension id>-<family>` while a theme of the
      extension is active. Problems are warnings (`theme/themeContributions.ts`).
      A theme file's `colors` (Omnigent token ids, the extension's colours and the
      curated VS Code aliases of `theme/vscodeColorAliases.ts`), `tokenColors`
      (registered as a syntax theme the `syntax-theme-*` tokens name),
      `terminal`, `brand` (`logo`, `wordmark`, `favicon`, `appName`) and
      `omnigent.tokens`/`.options`/`.variants`/`.swatch` (the picker's preview
      colours `bg`, `card`, `accent`, `border`, `text`; else resolved from the
      theme's colours and option choices) are checked by
      `theme/themeFile.ts` and `theme/validate.ts`; `theme/themeService.ts`
      applies them (`list()`, `select()`, `getActive()`, `setOption()`, and the
      built-in `omnigent.selectColorTheme` command, which commits a theme without a preview;
      `workbench.action.selectTheme` opens the picker instead). A theme entry may also give
      a `description` and, on a family's member, a `familyLabel`. The theme
      picker (⌘K, Select theme) and Settings > Appearance > Color theme show one
      list, `themeService.entries()`: the built-in themes, then each extension's
      under its `displayName`, a family as one entry, a single-mode theme marked
      "Dark only"/"Light only", a chosen theme whose extension is missing as
      "Unavailable" (the choice kept, the default shown). The picker previews the
      highlighted theme live (`preview()`), and Escape reverts it. Theme options,
      style variants and colour customizations live in one settings JSON
      document (theming plan M10b, VS Code's `settings.json`):
      `omnigent.themeOptions` (`{ "[<scope>]": { "<option>": "<choice>" } }`),
      `omnigent.style.<variant>` and `workbench.colorCustomizations` (global and
      `[<theme id>]`), stored as written (comments kept) in `omnigent:ui-settings`
      with the last values that parsed, so a text with syntax errors keeps the
      last good ones applying. Settings > Appearance keeps the mode, the terminal
      theme and the picker, and opens the document from "Options, style and
      colors" in a Monaco dialog with completions, hovers and inline problems from
      a schema built from every registered theme's options (an extension's
      included), the variants and the tokens (`theme/settingsSchema.ts`,
      `theme/settingsLanguage.ts`). The palette has "Preferences: Open Settings
      (JSON)", "Color Theme: Select Option…" and "Preferences: Select Style
      Variant…", each option or variant a page of its values (a palette command
      option may carry a `setting`, which opens that page). A `[<id>]` key applies to what is on
      screen: a family's `[<extension id>/<family>]` in both modes, then the
      member's own `[<extension id>/<member id>]` in its mode only (so
      `[acme.x/paper]` holds in light mode); a built-in palette also takes its
      palette id (`[nord]`), below `[omnigent.themes/nord]` and
      `[omnigent.themes/nord-dark]`. An id that names no theme is an error; a
      theme of an extension that isn't installed only a warning (kept, applied
      once it is). A single-mode theme locks and dims the mode control ("Set by
      theme"). The built-in palettes are the `omnigent.themes` built-in
      extension (`builtinExtensions/builtInThemes.ts` generates its themes from
      `lib/themePalette.ts`); their files name `omnigent.palette`, which only a
      built-in's theme may: the service applies that palette's precompiled CSS
      (`data-theme`) instead of a runtime stylesheet, and stores its id
      (`nord`) as before. A product's theme configuration (theming plan M10,
      `theme/productTheme.ts`: `OmnigentAppProps.product.theme` over a build's
      `web/product.json` over the server's `product.theme`, field by field and the
      locks per key, into `setProductPolicy`; content capped to
      `PRODUCT_THEME_MAX_CHARS` on both sides, kept field by field): `default` is the first run's and reset's theme;
      `allowed` limits the list, `select()`, `preview()` and
      `omnigent.selectColorTheme` (by entry or member id, or a `*` pattern; a
      stored choice outside it yields to the default); `lockMode`,
      `lockedTokens`, `lockedOptions` and `lockedVariants` are the top layer
      (the settings JSON marks those keys "Set by product", faded, and the quick
      picks grey them out; a locked token never falls to a lower layer, and the
      values that push it out of range or close a cycle with it are left out); `hidePicker` hides
      the picker command and Settings' picker row (and the built-in palette
      editor, which chooses Custom), keeping the chosen theme's options and
      settings JSON; `hideCustomizations` hides the settings JSON and its quick
      picks, and the stored values stop applying. Full-look themes also reach the
      chrome's surfaces through tokens (theming plan M11,
      `theme/surfaceTokens.test.ts`): inline code and the code block body, the dark
      shell's image, the sidebar's surface, edge, header rule, active row ring and
      app name type, the right panel's dark background and edge, the chat column
      width, code letter-spacing, and the square Share and Stop's, attached context
      strip's and square pulse's shape and type. Unset or at their defaults, each
      keeps today's look.
      A non-built-in extension under the `omnigent` publisher, or with the id of
      one already loaded, is skipped with a warning.
    - The plugin read API (theming plan M8): `window.activeColorTheme`
      (`{ id, label, kind, options, variants }`, plain data: the committed
      theme and mode, never a picker's preview; the member theme on screen,
      `omnigent.themes/<palette>-<mode>` for a built-in, the default's while the
      chosen theme's extension is missing; `kind` a `ColorThemeKind`, VS Code's
      values, Light or Dark for now), `window.onDidChangeActiveColorTheme`
      (after a committed change is applied: a theme chosen, an option, a variant
      or a colour customization, the mode; never for the picker's preview of a
      theme or a mode),
      `window.getThemeToken(id)` (the computed value on the innermost theme root,
      `""` when unset; registry ids and the caller's own colours only, else
      undefined with a warning) and `ThemeColor` (`new ThemeColor(id)`, the same
      ids; a plain `{ id }` object, as a Worker's structured clone carries one,
      too), taken by `SessionHeaderItem.color` and drawn as `var(--<token>)`;
      a colour string there must pass the theme validator (registry `var()`s
      only). Unknown colours are dropped with a warning (`theme/colorThemes.ts`). The dev plugin reads the
      theme files at scan time and inlines them into the virtual module
      (`ExtensionDescription.files`; built-ins import them statically), hands an
      edited file to the page without a reload, and serves the fonts and brand
      images it checked (see the trust model).
    - Every contributed view gets VS Code's `<view id>.focus` command. It asks
      the workspace rail of the session on screen (`useWorkspaceRail`,
      registered by WorkspacePanel) to select the view's tab, reveal the rail
      and focus the view's input once it shows. The host sets
      `view.<view id>.available` while that rail can show the view (its tab is
      in the strip, the session is not pending, not on a phone).
    - `window.withProgress({ title, location: { viewId } }, task)`: a spinner
      and the title above the view's rows (marked busy), while the chat
      session it started in is on screen; no toast.
    - Tree items: `label` may be a `TreeItemLabel` with `highlights`; `line`
      (a text match: the line number, then the label in monospace with its
      highlights marked); `accessibilityInformation.label`; `resourceUri`
      with `scheme: "session"` (a session row, a link to the session);
      `iconPath` as `{ agent, harness }` (the agent's harness logo, as the
      composer draws it); `status: { state, label, detail? }` (the agent
      status tile; done and idle rows are dimmed unless on screen); and a
      decoration part's `tooltip`. A collapsible `iconPath: "file"` resource
      row is the results list's file heading.
    - `TreeView.presentation = "graph"`: the host draws the tree as a graph of
      cards (every node loaded), as the Agents graph did. `ViewBadge` gains
      `label` (text instead of the value, such as "2/5") and `tone`
      (`success` or `muted`). Title actions of a `toggled` command are the
      compact pressed-or-not buttons of a segmented control.
    - `omnigent.sessions`: `activeSessionTreeRoot` and
      `onDidChangeActiveSessionTree` (the tree of the workspace on screen, as
      AppShell or the grid cell resolves its root); `getChildSessions(id)`
      returns `{ sessions, loading, error }` with each sub-agent's `label`,
      `title`, `tool`, `agent`, `status`, `busy`, `preview`, `routedModel`
      (`{ id, label }`) and `cost` (`{ usd, estimated }`, the active tree's,
      while the server reports costs); `getSession(id)` the root's `label`,
      `agent`, `kind`, `preview`, `status` and `cost`;
      `onDidChangeChildSessions({ sessionIds })`, coalesced per microtask.
      They read the cache entries the app's hooks use (`QueryObserver`s on the
      workspace's query client, same keys and fetch options), so the SSE
      watch-set keeps them live; at most 100 lists and 100 sessions are
      observed, the least recently asked for released first.
    - Commands: `omnigent.openSession(id)`, `omnigent.openSubagent(id)` (a
      tab beside the chat with the user's setting, else navigation; the
      workspace decides with `openSessionFromView`), and
      `omnigent.openFile(path, { line, column })`.
    - Context-key `${key}` references in menu tooltips (from the M1 review).
24. **The built-in Content search tab** (`builtinExtensions/omnigent.content-search/`).
    The form (query, Filter files with Include and Exclude, Search, Match
    case, Whole word, Regular expression, the notes), its alerts for a query
    that cannot match whole words, "Searching…", the error, "No matches" and
    "N matching lines in M files", the truncation or searcher warning, the
    results grouped by file with the match marked, and a match opening its
    file at its line and column (on a phone, a match from the drawer returns
    to it when the file closes). Each chat session keeps its form, its latest
    results and a search still running when another session comes on screen.
    ⌘⇧F / Ctrl+Shift+F is its `contributes.keybindings` on
    `omnigent.content-search.view.focus`; the tab keeps its id, place, label,
    ⌃N digit and the ⌘⇧F in its tooltip. The input cache no longer has a
    `useQuery` without a `queryFn` (the "No queryFn" console errors are gone).
25. **The built-in Agents tab** (`builtinExtensions/omnigent.agents/`). The
    main row (harness avatar, agent or product name, cost, latest message),
    sub-agents to three levels with the dashed root guide, circle-dot and
    corner connectors, collapse toggles, status tiles, role or harness icons,
    labels, routed model, cost and preview, the row on screen highlighted and
    settled rows dimmed, Loading and "Failed to load agents.", List view /
    Graph view, and the tab's badge (all agents, working/total in the success
    tone). A row is a link (cmd/middle-click opens a tab, session-scoped
    params dropped, global ones kept); a plain click runs
    `omnigent.openSubagent`. Grid cells and the phone drawer draw the same
    view for their own session.
26. **Shell wiring.** `content-search` and `subagents` join `changes` as
    built-in tabs whose page is the extension view (`resolveWorkspaceActiveView`),
    still only where their old rule allowed (content search on, an agent tree);
    WorkspacePanel, the v2 sidebar's Agents and Search pages and the phone
    drawers draw `ExtensionRailView`; the workspace source publishes the tree
    root, whether costs are reported, a session opener and its query client.

27. **API additions for M3** (`omnigent.d.ts`).
    - `omnigent.sessions.activeSessionTasks` (`SessionTasks`: `loading`,
      `error`, `plan` with its name, workflow, workflow name and whether it is
      complete, `tasks`, `paused`, `working`, `stopping`, the composer's
      `actions` and `workflowsLinked`), `onDidChangeActiveSessionTasks`
      (coalesced per microtask) and `watchActiveSessionTasks()`, a
      `Disposable` that keeps the journal loading while held. Each
      `SessionTask` carries its id, name, Markdown goal, `dependsOn`, state,
      newest status, `startedAt`, `native`, `activeForm`, its `history` (each
      status with `restart` marking a new attempt), `chatMarker`, the
      `question` its agent waits on and `blockedBy` (failed upstream tasks).
      Frozen copies, for the workspace on screen (the shell's session or the
      selected grid cell); the surface publishes them from the hooks the
      classic panel used (`shell/useWorkspaceTasksSource.ts`), only while
      watched, keeping the last snapshot while the view is hidden.
    - Commands, each for the workspace on screen and refusing another
      session: `omnigent.tasks.runTaskAction(sessionId, action, taskName)`,
      `.stop(sessionId)`, `.continuePlan(sessionId, planName)`,
      `.saveAsWorkflow(sessionId, planName)`, `.startWorkflow(sessionId, {
description?, workflowId? })` and `.reload(sessionId)`; plus
      `omnigent.showInChat(sessionId, markerId)` (closes the phone's drawer,
      keeps the route's other params) and `omnigent.openWorkflow(id)`.
    - `window.createPlanView(viewId)`: a `PlanView` with `content`,
      `visible`, `onDidChangeVisibility` and `dispose()`. `PlanViewContent`
      is plain data the host checks (`planContent.ts`) and draws
      (`shell/extensionViews/ViewPlan.tsx`): `loading`, `error` with a retry
      command, `empty` with a message whose `[text](picker:workflow)` link
      opens the host's Run a workflow menu (the composer's menu, unchanged),
      or `plan`: heading, workflow chip, "Updated" time, summary, counts,
      paused label, run control (Stop, Stopping…, Continue, the composer's
      `PlanRunButton`), the graph, the plan's ⋯ menu, the tasks with their
      ⋯ action and row command, whether they say what they wait on, and the
      workflow whose runs follow the list. Goals render as Markdown (and
      mermaid) through the host, as a trusted `MarkdownString` would. Times
      tick in the host.
    - The `workflow` icon on the allowlist.
28. **The built-in Tasks tab** (`builtinExtensions/omnigent.tasks/`). The
    loading skeleton, the journal error with Retry, "No tasks yet" with "run
    a workflow" (saved workflows or a new one; a pending check opens nothing
    in the next session), the sticky header with the plan's name, the
    Workflow chip (linked with the Workflows page on), "Updated …", Stop,
    Stopping… and Continue, the graph button and Save as workflow… (disabled
    once saved), the summary with its counts and paused label, the progress
    strip with its cards, ⋯ menus and dependency arcs, the rows with their
    glyphs, details, elapsed and end times, Can't start, the history with
    "After", the whole goal and restarts, a row's click scrolling the chat to
    its marker, a chat marker scrolling to and highlighting its row, the
    question override on Continue, the graph overlay with its ⋯ actions, and
    the workflow runs below a workflow's run. The tab keeps its id, place,
    label, icon and ⌃N digit; it has no badge, as before.
29. **Shell wiring.** `tasks` joins the built-in tabs whose page is the
    extension view (`resolveWorkspaceActiveView`), still only where its old
    rule allowed (workflows with session journals, or the agent's own task
    list); WorkspacePanel, grid cells, the v2 sidebar's Tasks page and the
    phone drawer draw `ExtensionRailView`; AppShell and each grid cell mount a
    `WorkspaceTasksPublisher` on their workspace source.

30. **API additions for M4** (`omnigent.d.ts`).
    - `workspace.rootPath` (the workspace root's absolute path, also on the
      changed-files event), `workspace.fs.readDirectory(path)` and
      `workspace.findFiles({ pattern, include, exclude, location }, token?)`,
      for the workspace on screen at the call. A path is `""` for the root,
      workspace-relative inside it, or absolute on the host outside it;
      entries (`path`, `name`, `type`, `bytes`, `modifiedAt`) come back in
      the same form. Listings go through the query cache the Files views
      shared (`["workspace-all-files", session, location]`, 30 seconds
      fresh), so the server's invalidation reaches them. A listing rejects
      with an error named `FileSystemError` whose `code` is `Unavailable`,
      `RunnerOffline`, `NoPermissions` (with `reachableRoots`) or `Unknown`;
      a relative path with `..` is refused. A cancelled search settles at
      once with "Canceled". `workspace.onDidChangeFiles` fires when the
      session's listings were invalidated (a turn ended, a refresh, the
      server said so), and `omnigent.refreshFiles` marks them stale and
      reloads the changed files.
    - `TreeDataProvider.getChildren` is called as a folder opens, so a lazy
      folder answers from its cache or with a placeholder item and fires
      `onDidChangeTreeData` when its listing lands; an item with neither a
      command nor a `resourceUri` is drawn as a muted placeholder line.
    - `TreeView.reveal(element, { select, focus, expand })` with
      `getParent` (VS Code's): the host opens the ancestors (loading lazy
      ones level by level), scrolls the row to the middle, flashes it and
      selects or focuses it, once; a reveal for a view not drawn waits for
      its session's next draw. `selection` and `onDidChangeSelection`; the
      host tree moves between rows with the arrow keys, Home and End, and
      Right and Left open, close or go to the parent.
    - `TreeView.location` (`{ path, root, error }`, absolute) with a view
      contribution's `location: true`: the host draws its location bar (the
      folder's name, Back one folder, Back to working folder, the folder
      picker where the session may browse its host, the error line) in
      place of the title, the copy-folder-path button before the title
      actions, and `onDidChangeLocation` fires with the picked folder.
    - `filter.fields` on a view contribution (`{ id, label, placeholder }`),
      `TreeView.filterFields` per chat session, and `TreeView.setFilter`
      (the extension clears the search after revealing a result); two host
      menu entries: `omnigent.toggleFilterFields` (the fields toggle, with
      its dot while fields hold text) and the `omnigent.openIn` submenu (the
      Open In menu for the view's location), placed by the manifest.
      `location: true` and these two entries are for built-in extensions;
      a dev extension's are ignored with a warning.
    - A collapsible folder row runs its command on a double click; a
      non-collapsible folder resource is the search results' folder row;
      a file label with a `/` is drawn as a path, truncated at its start; a
      file row shows its `size`. Folder rows animate their children in and
      out (180 ms), as the classic tree did.
    - Fixes from the M2 review: non-error view messages have
      `role="status"`; text-match lines and path labels keep up to 2000
      characters, so a match past column 200 keeps its mark.
31. **The built-in Files tab** (`builtinExtensions/omnigent.files/`). The
    location bar with copy, Refresh (spinning until the folder reloaded) and
    Open In; the search field ("Find files by name"), Sort, the include and
    exclude fields with their toggle, and the hidden-files toggle (on the
    shared settings, its warning tone and count as in Changes); folders
    first, then files in the shared order (equal to core's, tested);
    folders listed lazily as they open, with "Loading…", "Failed to load
    this folder." and the all-hidden line under them; the session's changed
    files laid over the listing (created and deleted files the listing
    lacks, the A/M/D letters, the folders' strongest-status dots and
    colors), also after browsing into a subfolder; sizes and the download
    and copy buttons; the search after a 300 ms pause, folders first, with
    "Searching…", the failure, "No files match", the hidden-matches line
    with its link and the stopped-early notes, a folder result revealing
    the folder in the tree; browsing a double-clicked folder, the parent,
    the working folder or a picked one, per chat session, with a refused
    folder's reason in the bar; files outside the workspace opening by
    their absolute path; the agent-asleep and sandbox states, the "Asleep"
    tag; the open folders kept per view, chat session and browsed folder
    (their ids name the location). `omnigent.revealInFiles(path, {
sessionId, kind })` browses a folder (`kind: "folder"`, the default) or
    shows a file in the tree, its folders opened and the row selected, live
    or on the session's next draw.
32. **Shell wiring.** The `files` scope draws the Files view (kept mounted,
    hidden, behind an open file, as before); the phone drawer and grid
    cells draw it for their session; a chat link to a folder and the file
    viewer's new "Reveal in Files" (its View settings menu) run
    `omnigent.revealInFiles` through the workspace bridge
    (`shell/revealInFiles.ts`, `WorkspaceBridge.executeCommand`), which the
    extension runtime connects to its command registry. The surface
    publishes the root and a listings revision, and serves listings and
    searches. The v2 sidebar's Files page (`FilesPageTree` with its own
    vendored tree, selection and drag model) stays out of scope: it is not
    a rail tab, its tree is a different component, and moving it needs
    views in the v2 sidebar (on the "Later" list).

33. **Git host providers** (`web/src/lib/gitHostProviders.ts`, shipped in
    builds; like a VS Code `DocumentLinkProvider` per host).
    - `git.registerHostProvider({ id, matchUrl(url) })`, where `matchUrl`
      answers plain data, `{ host, owner, repo, number }`, or `undefined`.
      Providers are asked in registration order after the built-in GitHub
      one (`github`, github.com links: https, no port or credentials, the
      pull request's own path); the first match wins. A throw, a malformed
      answer or a promise counts as no match and is logged.
      `git.matchPullRequestUrl(url)` returns the match with `providerId`.
    - The GitHub-shaped path parsing the built-in provider owns serves the
      link input (`pullRequestReference`: a provider's own link reads as its
      pull request, typed link kept), code host links (`codeHosts`, github.com
      through the provider, GitHub Enterprise hosts from evidence as before),
      the chat's pull request chips (`ChatMarkdown`: any provider's link gets
      the `repo#N` chip, redrawn when a provider registers late) and the tab
      sub-page folding (`pullRequestSubpage`). No change for GitHub links.
34. **API additions for M5** (`omnigent.d.ts`).
    - `pullRequests.activeSessionPullRequests` (`SessionPullRequests`: the
      status of the pull request in focus and of the list, the provider's
      label and link placeholder, whether the host tracks links, host
      offline, whether linking needs the host, the sandbox state, not
      synced, whether the viewer may edit, the pull requests in display
      order, the branch's own one, the host's choice, whether the server
      lists them, whether the focused one was read, the host's warnings and
      a review comment asking to open its pull request). Each
      `SessionPullRequest` carries its identity, provider, stored state and
      its live read (`loading`, `error`, `offline` with the hint, `details`
      with checks and their runs, reviewers, labels, merge readiness and the
      comment count, `cached`, `canMerge`). Frozen, coalesced per microtask.
    - `pullRequests.watchActiveSessionPullRequests()` returns a
      `PullRequestsWatch` whose `focus` (`{ sessionId, url, details }`) says
      which pull request to read first and whether its details are on
      screen, which sets the poll as the classic tab did (the details' pace,
      or the list's, each listed one read while the list shows). The host
      adds a passive watch for a drawn but hidden view (reads, no polling,
      the content's `selectedUrl` first) and a list watch for a page that
      lists them.
    - Commands, each for the workspace on screen (while its pull requests
      are watched) and refusing another session:
      `omnigent.pullRequests.link(sessionId, url)` (resolves to the host's
      `selectedUrl`), `.unlink(sessionId, url)` (to the `remaining` urls),
      `.refresh(sessionId)`, `.merge(sessionId, url, { method, expectedHead,
account? })`, `.updateLabels(sessionId, url, { add, remove })`,
      `.updateReviewers(sessionId, url, { add, remove })` and
      `.postComment(sessionId, url, body)`; they run the same mutations as
      the host-drawn controls.
    - `window.createPullRequestView(viewId)`: a `PullRequestView` with
      `content`, `visible`, `onDidChangeVisibility` and `dispose()`.
      `PullRequestViewContent` is plain data the host checks
      (`pullRequestContent.ts`) and draws (`shell/extensionViews/ViewPullRequests.tsx`):
      the bar's `actions` (icon buttons; a phone draws them in its drawer's
      header), `back`, the `bar` (the toolbar with the heading, or the
      heading and a Refresh button), the `linkForm` (its submit gets the
      typed link appended), the `alert` and `note` lines, and a `body`: a
      list of rows (identity, title, status, the host's compact merge
      control, unlink, open on the provider, copy) or one pull request's
      details (url, section and the command a picked section runs, the
      stored copy offline, not synced, the empty state's link, note or open
      link). `page` is the same for a page that opens each pull request on
      its own. Content is kept per session for grid cells.
    - The `plus` and `trash-2` icons on the allowlist.
35. **The built-in Pull Requests tab** (`builtinExtensions/omnigent.pull-requests/`).
    The bar with Refresh (spinning), Link a PR (disabled with "needs the
    host online" while the server keeps the list and the host is away) and
    Unlink PR, the heading shown or only read out, "All pull requests (N)"
    back to the list; the link form with Escape, its pending and failed
    states and the cached list seeded from the answer; the rows with their
    state icon, label, title, status (offline with the hint, Loading,
    Status unavailable, the state pill, checks and Incomplete checks, Draft,
    No checks with the merge hint), the compact merge control and the ⋯
    menu (Unlink PR, Open in the provider, Copy PR link); the unlink alert
    and the host's warnings; the details of the one selected (opening a
    lone one, keeping a just-linked one while the list catches up, falling
    back when it is unlinked), Summary, Comments and Changes per chat
    session; every empty state with the link button, the "To link a PR"
    lines or "Open the PR on GitHub"; the stored copy and "not synced yet"
    offline; a review comment opening its pull request on Changes. The tab
    keeps its id (`github`), place, label, icon, ⌃N digit, visibility
    rule and its "Unable to display pull requests." boundary; it has no
    badge, as before.
36. **Shell wiring.** `github` joins the built-in tabs whose page is the
    extension view (`resolveWorkspaceActiveView`), still only where its old
    rule allowed; WorkspacePanel, grid cells, the phone drawer and the v2
    sidebar's pull request list (`pulls` place, drawing `page` and opening
    each one in its own tab) draw `ExtensionRailView`; the `pull` place
    draws the host's details as before. AppShell and each grid cell mount a
    `WorkspacePullRequestsPublisher` on their workspace source; the
    composer's and grid's pull request links run
    `omnigent.pull-requests.reveal` through the workspace bridge
    (`shell/revealPullRequest.ts`).
37. **More allowlisted icons.** `paperclip`, `ticket`, `flag` and `rocket`
    (`shell/railViewIcons.ts`), for an extension's views and items.
38. **`env.openExternal(uri)`** (`vscodeExtensions/envApi.ts`), as
    `vscode.env.openExternal`: opens an http or https link outside the app and
    resolves whether something opened. It refuses (resolving `false` with a console
    warning) any other scheme, a relative link, user info, spaces or control
    characters and links over 2048 characters, and any call outside a user gesture:
    the page's transient activation (`navigator.userActivation.isActive`) must hold,
    so a command run from a click, a menu pick or a key opens, a timer or a load
    does not. It opens as the host opens a chat link: the in-app browser when the user
    opted in (desktop app), else the shell's window-open policy there; on the web a new
    tab whose opener is cleared, navigated with `rel="noopener noreferrer"`. Unlike a
    link click it never falls back to navigating the app itself when the popup is
    refused; it resolves `false`. No built-in calls it; nothing draws.
39. **Markdown views** (`window.createMarkdownView(viewId)`,
    `vscodeExtensions/markdownViewContent.ts`, `shell/extensionViews/ExtensionMarkdownView.tsx`),
    a host-drawn view kind like the plan and pull request views: `content` is
    `loading` (an optional label) or `markdown` with a title, description, back link,
    a message line with an optional button (such as Reload), the document, entries
    (author, author kind, time, badge, Markdown; such as comments) and an input box
    whose submit runs one of the extension's own commands (its id starts with the
    extension id) with the typed text appended. The host keeps the draft per view and
    session, clears it when the command resolves, and keeps it when it fails or
    resolves `false`. Content is kept per session for grid cells. The view's code is
    a lazy chunk, loaded only when an extension's Markdown view draws.
    - Content check: one-line plain texts (format characters and bidi controls
      dropped), NUL dropped from Markdown, the document cut at a block boundary at
      256 KiB, entries at 16 KiB each, 2 MiB together and 500 in all, the input at
      8000 characters, commands as JSON (8 arguments, 8 KiB); at most 4 Markdown views
      per extension. Content that cannot be read shows as loading, logged against the
      extension.
    - Rendering is stricter than a file preview (`extensionMarkdown.tsx`): GFM through
      `react-markdown` with raw HTML skipped (no `rehype-raw`), then images replaced by
      their alt text (nothing is fetched), then `rehype-sanitize` with a schema of only
      the tags Markdown produces, no `id`, `name`, `class` (but GFM's task list and
      code language classes) or `src`, and `href` only with http, https or mailto. No
      heading anchors, math, mermaid or highlighting. An http(s) link opens like a chat
      link (a new tab without opener or referrer, or the in-app browser); a mailto link
      is a plain link; any other link (relative, `#`, a stripped scheme) is plain text.
    - `@` tags (opt-in, `MarkdownViewInput.mentions`): with `sessions` and/or `files`, the
      input box has the composer's `@` menu (sessions and subagents, title search, and workspace
      files where the session's agent supports them). A tag is its token in the text (`@Fix CI`,
      shown as plain text, not a link); on submit the host appends the tags after the typed
      text, as `{ kind, id, title, token, subagent }` or `{ kind: "file", path, isDir, token }`,
      only for tags whose token is still in the text. An entry's `mentionTokens` draw those
      tokens as mentions (outside code). The menu is its own component: a box without
      `mentions` renders as before. Nothing sends a message to a tagged session; the extension
      decides what a tag means.
    - No built-in moves onto it: the built-in views draw richer host content (plans,
      pull requests) through their own view kinds. It is the reverse of the pull
      request view kind, which only a built-in uses.
40. **Composer items** (`window.createComposerItem(id?, alignment?, priority?)`,
    `vscodeExtensions/composerItems.ts`, `components/composer/ComposerItemsSlot.tsx` and the
    lazy `ComposerExtensionItems.tsx`), as `vscode.window.createStatusBarItem`: short items in
    the composer's workspace bar. `ComposerItemAlignment.Left` items sit after the host's
    chips (higher priority further left), `.Right` ones before the task indicators and the
    context ring. `.BeforeModelPicker` items sit in the composer's action row, just before the
    harness, model and effort picker (desktop only: a phone keeps the picker in its header).
    They are not planned against the bar's room, so they clip in a narrow row rather than
    collapse into a group. An item has `text` (one line, 32 characters, control and bidi
    characters dropped), `icon` (an allowed view icon), `tooltip` (plain text of 200
    characters, or a list `{ title?, rows: [{ icon?, label, description?, command? }] }` of 20
    rows of 120 characters, drawn as a hover list), `tone` (`default`, `warning`, `error`; no
    destructive tone), `color`, `number`, `command`, `group` and `accessibilityInformation`.
    - Number: `number` is a header item's `SessionHeaderNumber` (`value`, `format`, `prefix`,
      `suffix`, the same checks and fallbacks, the same animated digits and reduced-motion
      behaviour). The item draws the number with `text` as its accessible label and as what
      shows while the number's renderer loads, or where the number is refused. The bar's
      room planning measures the text, not the digits as they animate.
    - Built-in commands: an item (or row) may run one, as the extension could itself.
    - Groups: `contributes.composerItemGroups: [{ id, label, icon? }]`, ids under the
      extension's id, at most 3 per extension. When the items don't fit (a `ResizeObserver`
      on the slots, the items' natural widths from off-screen copies), the host collapses
      whole groups into a summary (the group's icon and item count), lowest top priority
      first; items without a group hide by priority; then the summaries keep their icon only.
      Hovering or clicking a summary (or an item with a list tooltip) opens a list: each
      item as a heading row with its rows under it; the arrow keys move between rows; Escape
      and an outside click close it (`composerItemsLayout.ts`).
    - Phones: the workspace bar isn't drawn there, so the items fold into the chat header's
      phone menu, one row per group ("Artifacts (2)", the group's icon), then each item
      without a group; a row opens the list in a dialog (a lone item with a command and no
      list runs it), as title bar items fold (layout plan L9).
    - Drawn only in the composer of the session on screen (`workspace.activeSessionId`), to
      its owner; never on a landing, pending or side chat composer.
    - Security: at most 10 items per extension; a text that reads like a host chip (`#12`,
      `!3`, `3 PRs`, `PR unavailable`, a percentage, after NFKC, case folding and a
      confusables fold) is refused, and one matching the workspace folder, branch or
      worktree drawn now is left out (other scripts' digits fold to digits; the accessible label is
      checked too); the host chips' icons (`git-branch`, `git-pull-request`, `git-compare`,
      `folder`, `folder-tree`) are refused; groups are kept per extension, so another
      extension can't take a group's id; every tooltip and list
      shows the extension's name; commands (the item's and its rows') must be the
      extension's own or built in, arguments are frozen JSON copies, and they run in the
      mount that drew the item.
    - Built-in entry (the workspace rule): the built-in `omnigent.pull-requests` extension
      declares the pull request chip in `contributes.composerItems` (built-ins only,
      `builtInItem: "pullRequests"`, priority 1000), so left items with a higher priority
      sit before the chip and the others after it. The chip keeps its own drawing, hover
      card and behavior, and never collapses.
    - Stock parity: with no item, the bar has the same elements in the same order; the slots
      (and their observers) are drawn only while an item shows, and their code is a lazy
      chunk.

41. **Per-session view root** (`workspace.viewRoot`, `workspace.onDidChangeViewRoot`,
    `workspace.setViewRoot(path)`; `lib/workspaceViewRoot.ts`, `workspaceService.ts`,
    `lib/sessionWorkspaceState.ts`). A workspace-relative folder that the built-in Files and
    Changes views start at and stay inside. It is kept per chat session in the host's session
    state (the `viewRoot` field of the session's entry, not an extension's bucket) and read for
    the session on screen (`workspace.activeSessionId`).
    - `setViewRoot` resolves `true` once stored; `""` or `undefined` clears it. It resolves
      `false`, logged against the extension, when the viewer does not own the session on screen
      (the shell publishes `owner` on the workspace bridge from the session's permission level,
      and an unknown owner refuses), no session is on screen, the path is not workspace-relative
      (no leading `/`, no backslash, no empty, `.` or `..` segment, no escaped `.` or separator
      such as `%2e%2e` or `%2f`, no control or format characters), or it is longer than 1024
      characters. A trailing slash is dropped. It does not check that the folder exists.
    - Multi-repository paths carry their repository, so a root is written `universe/apps`; a
      view keeps the files whose full path starts with `<root>/`. A stored value that is not
      valid is dropped when read.
    - Files starts at the root when nothing is browsed. "Back one folder" stops at the root: the
      location bar gets a `floor` (`ViewLocation.floor`), which keeps it from roaming past the
      root and turns the folder picker off there. "Back to working folder" returns to the root,
      and a change of root starts the tree there.
    - Changes lists, counts and badges only the files under the root, shown relative to it (the
      repository group stays in multi-repository mode, and the tree's folders keep their full
      paths). An empty root reads "No changed files in <root>".
    - With no root set, both views run their previous code path: the Changes model is
      deep-equal to the unset-root model in every mode (`changesModel.test.ts`), and the existing
      Files and Changes view tests pass unchanged.
42. **`window.showQuickPick(items, options?)`** (`vscodeExtensions/quickPick.ts`,
    `shell/ExtensionQuickPick.tsx`, mounted lazily by `AppShellOverlays.tsx`), as VS Code's
    `window.showQuickPick`. Items are plain data: `label` (required, 200 characters),
    `description` and `detail` (300 each), `iconPath` (an allowlisted rail icon name from
    `railViewIcons.ts`, else no icon), and separators (`kind: -1`, as `QuickPickItemKind.Separator`
    in VS Code, whose label heads the items after it and which are never returned; the constant
    is not a runtime export yet). At most 1000 items, and `items` may be a promise of them.
    `options` are `title` and `placeHolder` (200 characters each), and `matchOnDescription` and
    `matchOnDetail`, both off by default.
    - The pick is drawn by the quick pick dialog (`components/ui/quick-pick`), headed by the
      extension's display name. One pick is open per window. A second call, a call outside a user
      gesture, or a rejected item promise resolves `undefined` (the last with a logged error).
      Escape, a click outside and a route change close the pick and resolve `undefined`; a pick
      resolves the item object the extension passed, by reference.
    - Gesture rule: the page's transient user activation (`navigator.userActivation.isActive`,
      the rule `env.openExternal` uses, in `envApi.ts`). A pick opens when the user has just
      clicked, picked from a menu or pressed a key, and not from a timer or a load. Chrome keeps
      that activation for a few seconds, so an extension that waits longer before calling is
      refused and must ask again from the user's action. After a pick closes without a choice,
      new picks are refused for 3 s (no re-open loop on dismissal); a pick no mounted picker draws
      within 10 s closes, and an unmounted picker closes its open pick, so one stuck pick never
      blocks later ones.
    - Matching: the query matches labels always, descriptions only with `matchOnDescription`
      (the shared quick pick item gains an optional `matchDescription`, undefined as before), and
      details only with `matchOnDetail`.
    - Stock parity: the picker's chunk is fetched and mounted only once an extension has called
      (`useExtensionQuickPickRequested`), so no stock UI changes.
    - No built-in moves onto it. The built-in pickers (⌘K, the theme picker, the session
      switcher) need their own pages, live previews, recents and session-aware sources, which
      a plain item list does not model. Moving them would widen the API for no second user.
43. **`window.showOpenDialog(options?)`** (`vscodeExtensions/fileDialog.ts`,
    `shell/ExtensionPrompts.tsx`, mounted lazily by `AppShellOverlays.tsx`), as VS Code's
    `window.showOpenDialog` for one file. `options` are `sessionId` (the session whose workspace
    is browsed; the session on screen when unset), `filters: { extensions: string[] }` (file
    endings without the dot, lower-cased; other files are not listed, folders always are) and
    `title` (200 characters). It resolves the absolute path of the file the user picks, or
    `undefined`. A filter that names no file ending refuses the dialog.
    - The dialog lists the workspace the `@` menu lists (the same listing hooks, the workspace
      sidebar's files), in a text field: a path browses its folder, and the rest filters it. Enter
      or a click opens a folder or chooses a file. It is not `FileMentionMenu`, which is the
      composer's popover with attach actions and session rows.
    - The runner of the session must be online to list its files. When it is offline, or the
      session has no workspace, the dialog says so and lists nothing.
    - One dialog is open per window, under the same rules as the quick pick: a second call or a
      call outside a user gesture resolves `undefined`, a dismissal refuses the next call for 3 s,
      and an undrawn dialog closes after 10 s.
44. **`window.showInputBox(options?)`** (`vscodeExtensions/inputBox.ts`, the same drawer module),
    a one-line text box headed by the extension's name. `options` are `title`, `prompt`, `value`
    (selected on open) and `placeHolder`, at most 200 characters each. It resolves the trimmed
    text accepted, or `undefined` on a dismissal. It needs a user gesture, or a recent file pick, so an extension can
    open it after a file pick from `showOpenDialog` by the same extension (within 30 s), since
    the user's activation has lapsed by then; otherwise it needs a user gesture like the other
    pickers. It shares the one-open and dismissal rules of item 43.
    - Both use one registry (`vscodeExtensions/extensionPrompts.ts`), and their drawers mount only
      once an extension has called, so no stock UI changes.

### Security and trust model

A dev-path extension is trusted local code, like a folder passed to VS Code's
`--extensionDevelopmentPath`: whoever sets `OMNIGENT_WEB_EXTENSION_DEV_PATHS`
chooses to run it in the page, with the page's access to the backend. Path-level
sandboxing inside Vite's dev server cannot be made complete, so the plugin does
not try. Its guards are cheap and robust, and they stop accidents (a stray
symlink, a dependency import that would drag in `node_modules`) and plain HTTP
requests for files outside an extension's sources:

- The `browser` entry must have a real path inside the folder.
- `server.fs.allow` gets only the extension's own `.js`/`.mjs`/`.json`/`.css`
  files, by real path; `node_modules`, `.git`, symlinked directories and symlinks
  that leave the folder are left out. Vite's default entry, the workspace root of
  the checkout, stays in the list, so this narrowing only matters for extension
  folders outside the checkout: a folder inside it is fully servable over plain
  HTTP.
- A middleware answers 403 to any request for a file in an extension folder whose
  real path is outside it.
- Imports from extension files: a bare package other than `omnigent` and a
  `/@id/` id are refused before they are resolved, so they never reach Vite's
  dependency optimizer. Everything else, including `/@fs/` URLs and any `/@...`
  specifier, is resolved and refused when its real path is outside the folder or
  in its `node_modules` or `.git`. Only an exact list of Vite's own client ids
  (`/@vite/client`, `/@vite/env`, `/@react-refresh`) passes unchecked, and Vite's
  client and env modules are allowed as `/@fs/` targets because Vite injects them
  (into workers, for example). Workers built from the extension's own files, with
  `?worker` or `new Worker(new URL("./w.js", import.meta.url), { type: "module" })`,
  work.
- The dependency optimizer refuses to bundle any file in an extension folder, so
  nothing is served through `/node_modules/.vite/deps`.
- Theme assets are served by exact allow-list from
  `/__omnigent/extension-assets/<extension id>/<content hash>/<path>`: only the
  `.woff2` files `contributes.fonts` names (the `wOF2` signature, at most 2 MiB)
  and the brand images a theme file names (SVG, PNG or WebP by signature, at most
  512 KiB), each by real path inside the folder. An SVG is rebuilt from an
  allow-list of elements and attributes (no script, foreignObject, styles, event
  handlers, external references, `javascript:` or `data:` URLs) and served with
  `nosniff` and `default-src 'none'; style-src 'none'; sandbox`, so even opened as a
  document it loads, styles and runs nothing; the host shows brand images as
  `<img>` only. Theme files themselves are read (at most 64 KiB) and inlined, not
  served. The page takes asset URLs only from this origin, under exactly
  `/__omnigent/extension-assets/` or the bundle's own `BASE_URL` + `assets/` (a
  relative production base is the directory the bundle's chunks are in; never another
  `assets/` path such as a backend route, never protocol-relative, never with `.`/`..`
  segments), also when they come back from the first-paint cache in
  `localStorage`, which settings export leaves out. A theme reads `var()` of registry
  tokens and its own extension's colours only. Brand SVGs lose `style` attributes, CSS
  image functions (`image-set()`, `cross-fade()`, ...) and backslashes (CSS escapes)
  in any attribute, `xml:base` and `requiredExtensions`, every namespace but SVG's
  (default) and XLink's (as `xmlns:xlink`), and any attribute prefix but `xlink:` and
  `xml:`, so `xmlns:foo` with `foo:href` can't name an external reference. A
  `calc()` (with `min()`, `max()` and `clamp()`) is evaluated as an interval, each
  `var()` at its token's range: a literal one must stay in the token's range, one that
  reads tokens within that range widened by its width, never past 10000px; it divides
  only by a number range without zero, and `infinity` is for the pill radius only.
  Colour channels and gradient stops are capped too (at most 32 stops).
- Contributed icons (`contributes.icons`) are served the same way: `.svg` only, at most
  16 KiB before and after the same SVG rebuild, at most 32 per extension, ids
  `<extension id>.<name>` (so never a host icon name). The host draws one as an empty
  `<svg>` with the asset as a CSS mask over `currentColor`, so its own colours never show
  and the composer's host chip icon refusal is unchanged.
- A cross-origin logo from the server's branding (`/v1/info`) loads as an `<img>` with
  `crossorigin="anonymous"` and no referrer: its server must answer with CORS headers
  (`Access-Control-Allow-Origin`), or the default logo shows. Host paths keep loading
  through the host's authenticated fetch.

What the guards do not protect against, by design:

- CSS `@import` is resolved by Vite's CSS pipeline, not through `resolveId`, so an
  extension stylesheet can pull in other files. There is no CSS sandbox.
- `?raw` (and similar queries) of any file inside the folder returns its text,
  including files that are not `.js`/`.mjs`/`.json`/`.css`. Once imported that
  way, Vite also serves the file to plain GET requests.
- Hardlinks to files outside the folder look like the extension's own files.
- Crafted transforms or other ways of steering Vite's plugins.

The real boundary is the isolated host on the "Later" list. Until it exists, do
not load an extension you would not run as local code.

**Node entries** are trusted local code with the developer's full access, like a
VS Code extension's `main`; nothing sandboxes them, and they may import any
Node module. Their command endpoint is what needs guarding, because a command
can run local programs:

- A random token generated at each dev server start, given to the page by the
  virtual module, is required in the `x-omnigent-extension-token` header
  (compared in constant time). Remote sites cannot read it. A page on another
  local port can: Vite's default CORS reflects any `localhost:*` or
  `127.0.0.1:*` Origin, so such a page can load the virtual module.
- `Host` must be a loopback name, `localhost`, `127.0.0.1` or `[::1]`, exactly
  as browsers send it (lower case, no trailing dot), with any port; that stops
  DNS rebinding, whose `Host` is the attacker's name. `Origin` must then be
  exactly `http://<Host>`: the page calling is the one served at the address
  the browser used, so a page on another local port (whose `Origin` differs
  from the `Host` it sends to) is refused, and so is a request without an
  `Origin`. The port is not pinned to the one the dev server listens on, so a
  browser reaching it through a forwarded port (an SSH tunnel from a laptop to
  `localhost:<another port>`) works. This check, not the token, is what keeps
  other pages in the browser out.
- Neither protects against local processes: anything that can reach the port
  can read the token and send any headers. On a machine shared with other OS
  users, they are not kept out.
- Only `POST` with `application/json`; the body is capped at 64 KiB and must be
  `{"args": [...]}`.
- Only commands the extension named in the path registered run; anything else
  is a 404.
- Builds contain none of it: the virtual module exports `null`, the plugin's
  server hooks do not run, and the page code that calls the endpoint is in the
  dev-only loader chunk.

### Extension layout (the `dev` extension)

```
dev/
  package.json            publisher thekauer, name dev, engines.omnigent ^0.24.0,
                          activationEvents ["onStartupFinished"], browser ./src/extension.js,
                          main ./src/node/extension.js
  src/extension.js        activate(): activates each feature, pushes its Disposable
  src/features/index.js   list of features
  src/features/sessionCost.js
  src/features/<reconnect>.js  the dev machine reconnect provider
  src/node/extension.js   Node entry: registers the Node commands
  testing/                test helpers: a fake omnigent API, and a fake machine CLI
                          (testing/fake-<cli>/) the tests put first on PATH
  types/omnigent.d.ts     vendored copy of the API typings
  test/*.test.js          node:test unit tests (`node --test` runs them all)
  verify/verify.sh        browser verify loop (see below)
```

Plain ESM with `// @ts-check`; no build step.

## Menus reference

Every menu, toolbar and action strip of the app is one menu of one registry (`web/src/menus/`,
[menus plan](menus_plan.md)). This section is the extension author's reference; the plan has the
decisions, the milestones and the open items. The typings name the ids and args: `MenuId` and
`MenuArgs` in `omnigent.d.ts`.

### Menu ids

A `contributes.menus` key that isn't one of these warns and is left out. "Kind" is how the menu
draws: a `toolbar` draws its `navigation` group inline and the rest in a "..." overflow, a `list`
is a dropdown or right-click menu. "Built-in entries from" is the built-in extension whose
manifest holds the stock items; a menu with none is drawn only when a third party contributes
(stock shows nothing new). Every menu has the window's context keys too (`config.*`, the
extensions' own keys).

| Menu id | Kind | Built-in entries from | Context keys | Args | Host icons refused |
|---|---|---|---|---|---|
| `view/title` | toolbar, submenus | omnigent.files, omnigent.changes, omnigent.agents | `view` | none | none |
| `viewContainer/title` | toolbar | (none) | `viewContainer` | none | none |
| `commandPalette` | list | omnigent.workbench, omnigent.projects (gates only) | none | none | none |
| `sidebar/navigation` | list | omnigent.conversations | none | none | none |
| `session/context` | list, submenus | omnigent.sessions | `omnigent.sessionMenu`, `omnigent.session.archived`, `omnigent.session.pinned`, `omnigent.session.owner`, `omnigent.session.running` | `{ sessionId }` | none |
| `project/context` | list, submenus | omnigent.projects | `omnigent.project.custom` | `{ projectId }` | none |
| `conversations/section/title` | toolbar, submenus | omnigent.projects | `omnigent.conversationSection`, `omnigent.projects.*` (menu, canSort, canExpandAll, canCollapseAll, canSelect) | none | none |
| `session/new` | list, submenus | (none) | none | `{ projectId? }` | none |
| `chat/message/title` | toolbar | omnigent.chat | `chatMessageRole`, `chatMessagePending` | `{ sessionId, messageId, role }` | `check` |
| `chat/codeBlock/title` | toolbar | omnigent.chat | `chatCodeBlockLanguage`, `omnigent.chat.canRunInShell`, `omnigent.chat.codeWrap` | `{ sessionId, messageId, language, code }` | none |
| `chat/selection` | toolbar | omnigent.chat | `omnigent.chat.canAskInSideChat` | `{ sessionId, text }` | `messages-square` |
| `chat/input` | toolbar | omnigent.chat (`builtInItem` `addMenu`) | `omnigent.chatInput.*` (attachShown, attachAvailable, sideChatShown, sideChatAvailable, goalShown, goalAvailable, planShown, planAvailable, planActive, goalActive, workflow, workflowList, projects, disabled) | `{ sessionId? }` | `plus` |
| `chat/input/add` | list | omnigent.chat | `omnigent.chatInput.*` (attachShown, attachAvailable, sideChatShown, sideChatAvailable, goalShown, goalAvailable, planShown, planAvailable, planActive, goalActive, workflow, workflowList, projects, disabled) | `{ sessionId? }` | none |
| `chat/title` | toolbar | omnigent.sessions (host controls as `builtInItem`s) | `omnigent.sessionMenu`, `omnigent.session.owner`, `omnigent.session.archived`, `omnigent.session.canShare`, `omnigent.session.canFork`, `omnigent.layoutWidth` | `{ sessionId }` | `messages-square` |
| `explorer/context` | list, submenus | omnigent.files | `explorerResourceIsFolder`, `resourceFilename`, `resourceExtname`, `resourcePath`, `omnigent.files.can*` (OpenInNewTab, OpenAsRoot, CopyPath, CopyRelativePath, CopyLink, Reveal, OpenInVSCode, OpenInCursor) | `{ path, isDirectory, relativePath }` | none |
| `editor/title` | toolbar | (none) | `resourceFilename`, `resourceExtname` | `{ path }` | `eye`, `eye-off`, `code`, `list`, `file-diff`, `search`, `folder-tree` |
| `editor/context` | list, submenus | (none) | `resourceFilename`, `resourceExtname` | `{ path }` | none |
| `editor/title/context` | list | omnigent.workspace | `omnigent.tabPinned`, `omnigent.tab.can*` (Close, CloseOthers, TogglePin, MoveLeft, MoveRight, Reopen) | `{ tabId }` | none |
| `view/item/context` | list, submenus | (none) | `view`, `viewItem` | `{ view, item: { id, label, contextValue, resourceUri } }` | none |
| `workspace/newTab` | list, submenus | (none) | none | none | none |
| `scm/resourceState/context` | list, submenus | omnigent.changes | `omnigent.diffSource`, `omnigent.scm.can*` (ViewFile, OpenInNewTab, ToggleRich, OpenOnCodeHost, CopyPath, CopyRelativePath, CopyPreviousPath, CopyLink, Reveal, OpenInVSCode, OpenInCursor) | `{ path, previousPath?, change }` | none |
| `scm/resourceFolder/context` | list, submenus | omnigent.changes | `omnigent.diffSource`, `omnigent.scm.can*` (ToggleFolder, CopyPath, CopyRelativePath) | `{ path }` | none |
| `scm/title` | toolbar, submenus | (none) | `omnigent.diffSource` | none | `list-tree`, `search`, `filter`, `arrow-down-wide-narrow`, `file-diff` |
| `terminal/context` | list, submenus | (none) | `terminalFocus` | `{ terminalId }` | none |
| `terminal/title/context` | list, submenus | (none; the strip draws its own items) | `omnigent.pane.primary`, `omnigent.pane.zoomed` | `{ paneId }` | none |
| `titleBar/left` | toolbar | omnigent.workbench | none | none | none |
| `titleBar/center` | toolbar | omnigent.workbench | none | none | none |
| `titleBar/right` | toolbar | omnigent.workbench | none | none | none |
| `accounts/context` | list | omnigent.accounts (servers as `builtInSubmenu` `servers`) | `omnigent.signedIn`, `omnigent.accounts.native` | none | none |
| `automation/context` | list | omnigent.automations | `omnigent.automation.*` (triggerMode, readOnly, shareShown, shareBlocked, cloneShown, paused) | `{ automationId }` | none |
| `workflow/context` | list | omnigent.workflows | `omnigent.workflow.*` (draft, cloning, canCreateAutomation, canDelete) | `{ workflowId }` | none |
| `grid/context` | list | omnigent.grid | none | `{ gridId }` | none |
| `inbox/item/context` | list | omnigent.inbox | none | `{ itemId }` | none |

Reserved, not registered: `chat/message/context` (no message right-click exists), `scm/change/title`
(hunk actions), `menuBar/*` (the desktop app's menu). They warn as unknown ids.

Context key families (each set by the surface from its own model, for that surface's evaluation
only, never written to the window's store):

- `omnigent.session.*`: the session the menu is for: `owner`, `archived`, `pinned`, `running`,
  `pending`, `can<Action>` (whether the menu offers the action now: `canPin`, `canShare`,
  `canFork`, `canDelete`, ...), `shareBlocked` and `forkBlocked` (shown, disabled), `hasPrevious`
  and `hasNext` (custom order), `hasTasks`, `hasWorkspace`, and the phone menu's folded views
  (`viewItems`, `workspaceItems`).
- `omnigent.sessionMenu`: the place: `sidebar`, `header` or `kanban`.
- `omnigent.project.custom` (a first-class project, with an id) and `omnigent.projects.*` (the
  Projects header: `menu`, `canSort`, `canExpandAll`, `canCollapseAll`, `canSelect`);
  `omnigent.conversationSection` (`projects`; `sessions` is reserved).
- `chatMessageRole` (`user`, `assistant`, `error`), `chatMessagePending`, `chatCodeBlockLanguage`,
  `omnigent.chat.can*` and `omnigent.chat.codeWrap`; `omnigent.chatInput.*` (each "+" action
  `<action>Shown` and `<action>Available`, `planActive`, `goalActive`, `workflow`, `workflowList`,
  `projects`, `disabled`).
- `explorerResourceIsFolder`, `resourceFilename`, `resourceExtname`, `resourcePath` (VS Code's),
  `omnigent.files.can*`; `omnigent.diffSource` (`changes`; `pullRequest` reserved) and
  `omnigent.scm.can*`; `omnigent.tabPinned` and `omnigent.tab.can*`; `omnigent.pane.primary`,
  `omnigent.pane.zoomed`; `terminalFocus`.
- `omnigent.signedIn`, `omnigent.accounts.native`; `omnigent.automation.*`,
  `omnigent.workflow.*` (each row's state); `omnigent.layoutWidth`.

### Entries

`contributes.menus["<menu id>"]` is a list of entries (VS Code's shape):

| Field | Meaning |
|---|---|
| `command` | The command; its title, icon, `toggled` and `enablement` come from the command's owner |
| `submenu` | Instead of `command`: a `contributes.submenus` id, in a menu that takes submenus |
| `alt` | The command shown and run while Alt is held; a third party's must be its own command |
| `when` | Shown while it holds, under the menu's context keys (1024 characters, depth 32) |
| `group` | `name@order`: groups sort by name, `navigation` first; `inline` draws on a row (`view/item/context`) |
| `tooltip` | Plain text; drawn only on the command owner's entry |

- Sorting: by group, then `@order`, then title, then registration. A third party's entries in a
  host menu draw after the built-in groups, in groups of their own (a product's `order` may place
  them); a third party's `navigation` entry joins its own group, never the built-ins'.
- One entry per command per menu: an entry whose `when` holds, then the owner's or a built-in's.
- Caps: 20 entries per extension per menu, 200 per menu, 10 submenus per extension (ids under the
  extension's id), nested 3 deep; 2 inline buttons per third party per toolbar (and per title bar
  region).
- `tone` (`destructive`) and `builtInItem` / `builtInSubmenu` are for built-in extensions only.
- A click resolves the entry again under the drawing surface's keys and its mount's product
  policy: an entry gone, disabled or without its `alt` runs nothing. The command gets the menu's
  args (the table) as its first argument, a frozen plain-JSON copy; a menu without args passes
  none. A row shows the command's key: the app's shortcut for a built-in, else the first
  `contributes.keybindings` entry whose `when` holds and that the key would run.
- A third party's entry shows its extension's name: secondary text in a menu, the tooltip on a
  toolbar.

`contributes.submenus`: `{ id, label, icon? }`, `id` under the extension's id; drawn as a nested
menu (a dropdown naming the toggled entry in a title bar).

### Commands and the Command Palette

`contributes.commands`: `{ command, title, icon?, toggled?, category?, enablement? }`. `title` is
plain text, one line, at most 80 characters (format and bidi characters and `$(icon)` dropped);
`icon` a name from the icon allowlist; `toggled` a `when` (the button gets `aria-pressed`);
`category` prefixes the palette row (`Category: Title`); `enablement` a `when` that disables the
command in every menu, button, navigation row, palette row and keybinding (a disabled command's
key passes on). `commands.executeCommand` still runs a disabled command, as in VS Code.

Every command a third party declares has a row in both palettes, under "Extensions", with its icon,
its key and its extension's name, unless:

- its owner's `contributes.menus["commandPalette"]` entry's `when` doesn't hold (`"false"` hides
  it), or the settings hide it (`workbench.menus.customizations` under `commandPalette`), or the
  product hides it (`hiddenCommands`);
- it declares `"omnigent.requiresArgs": true` (it needs a menu's args).

The row is greyed ("Not available now") while `enablement` doesn't hold, and is re-checked when
accepted. Built-in commands keep the palette's own rows; a product's `hiddenCommands` and
`replace` apply to them too.

Built-in commands take the same args from every caller (a menu, the palette, an extension's
`executeCommand`) and validate them. The families, each listed in the mapping rows above:
`omnigent.session.*` and `omnigent.project.*` (`{ sessionId }`, `{ projectId }`),
`omnigent.chat.*` (the message, code block, selection and composer args), `omnigent.files.*`
(`{ path, isDirectory? }`), `omnigent.scm.*` (`{ path }`), `omnigent.workspace.*` (`{ tabId }`),
`omnigent.automation.*`, `omnigent.workflow.*`, `omnigent.grid.*`, `omnigent.inbox.dismiss.*`
(the row's id), the account commands and `omnigent.toast.*`. What a caller may run:

| Commands | An extension's call (or its menu entry, item or link) |
|---|---|
| Session `stop`, `delete`, `leave`; project `delete` | Open the host's confirmation, as for every caller |
| Automation `runNow`, `clone`, `pauseToggle`, `delete`; workflow `run`, `clone`; grid `delete`; every inbox dismiss reason | Open the host's confirmation in the mount first (the row's label, the extension's id); refused when cancelled (and the extension's next requests for 5 seconds), when another confirmation is open, or when the row stops offering the action or changes what was confirmed. The host's own runs (the row's menu, the palette) don't ask, as before |
| Automation `edit`, `share`; workflow `createAutomation`, `delete`; grid `rename` | Open the host's own dialog or inline editor, as a click does |
| `omnigent.signOut`, `omnigent.switchServer`, `omnigent.addServer` | Refused: the host's account menu only |
| `omnigent.toast.*` | Refused: the host's own toasts only |
| Surface-only commands (session `rename`, `showAgentInfo`, `moveUp`, `moveDown`; `omnigent.files.openInNewTab`, `.openAsRoot`; `omnigent.workspace.*`; row commands) | Run only while the surface that offers them is on screen in the mount, else refused |
| `omnigent.files.*`, `omnigent.scm.*` | A plain workspace path (no `..` segment, also with trailing dots or spaces; no control characters) that a surface of the mount shows; refused when two sessions' surfaces show it |

Built-in extensions' callers (the `omnigent` and `workbench` publishers) count as the host, except
for the account and toast commands, which refuse any caller.

### Hiding and order: `workbench.menus.customizations`

Settings JSON only, no UI: `{ "<menu id or submenu id>": { "hidden": [<command or submenu id,
or * pattern>], "order": { "<id>": "group@order" } } }`; `"*"` as the menu id hides in every
menu. The title bar's built-in items are `builtInItem:<kind>`, the side bar navigation's built-in
rows are their command ids. Layers, lowest first: the manifests, then every
`configurationDefaults` (an extension's naming only its own entries; a built-in's any), then the
product's default (`product.settings`), then the user's value; a menu's `hidden` in a higher
layer replaces the lower layers' for that menu. Under a product lock of the key (or of the menu,
`product.menus.lock`) the user's value isn't read. The settings JSON editor completes the menu
ids and each menu's ids, and reports unknown menus, ids or patterns that name nothing, and
malformed `group@order` values. Removing the key resets.

### Product control: `product.menus`

From the embed's `product` prop, `web/product.json` and the server's `product: menus:` on
`/v1/info` (snake_case there), merged per key and per mount:

| Key | Effect |
|---|---|
| `hidden` | `"<menu id>:<id or pattern>"`: removed from that menu |
| `hiddenCommands` | Ids or patterns (case-insensitive): gone from every menu, both palettes and keybindings, and refused to run, `executeCommand` included |
| `replace` | `{ "<built-in command>": "<command>" }`: in place everywhere (menus, palette rows, keys, `executeCommand`); a chain or an unregistered target hides the item |
| `order` | `{ "<menu id>": { "<id>": "group@order" } }`: a trusted rule, so it places third-party entries too |
| `contributions` | `{ "<menu id or *>": { allow?, deny? } }`: extension id patterns for third-party entries (also the host welcome ids) |
| `lock` | `true` or menu ids: the user's hiding and order are not read there |

The product's `hidden`, `hiddenCommands`, `replace` and `lock` apply over the user's setting.
Malformed input fails closed (a menu hides every entry, or closes to third-party
entries); the full table is in the plan's "Product control". While a product's policy is pending
(the server hasn't answered `/v1/info`), a third party's command run waits for it, at most 10
seconds, then is refused; a host run waits at most 1.5 seconds and only where a product source
holds a menus block, so stock never waits.

### Empty states and toasts

- `contributes.viewsWelcome` on the host ids `omnigent.newSession.landing`,
  `omnigent.chat.empty` and `omnigent.sideChat.empty` (`contributes.viewsWelcome` above): plain text with command
  links, at most 3 blocks per extension per host id; the product's `contributions` keyed by the
  host id and its `hiddenCommands` apply.
- `window.showInformationMessage`, `showWarningMessage`, `showErrorMessage`: up to two item
  titles (plain, at most 80 characters, not reading like the host's toast buttons "Undo",
  "View archived", "Open" or "Retry"); at most 5 of an extension's toasts (messages and
  `withProgress` notifications) shown at once, past that a message is not shown and resolves to
  `undefined`, and a progress task runs with no notification.

### Security rules

The plan's table ("Security rules") in short: a command's title, icon, tooltip, `enablement` and
`toggled` are its owner's (the longest loaded extension id it starts with); one entry per command
per menu, never the first registered; third-party entries after the built-ins, with provenance;
plain one-line titles, refused when they read like a host label of the same surface (case-folded,
confusables skeleton, mixed scripts) or use a host toolbar's icon (the "Host icons refused" column);
`tone: "destructive"` and host toolbars' `navigation` for built-ins only; the caps above; menu ids
host-registered, submenu ids under the extension's id; an extension's `setContext` writes only keys
under its own id; args are frozen JSON copies and built-in commands validate them, destructive ones
confirming in host UI whoever calls; welcome contents and toast text plain; product locks never fail
open.

The view root and the quick pick (items 41 and 42) follow the same lines: the view root is
workspace-relative, checked on set and on read, kept in the host's session state, and only the
session's owner may set it; a pick's items and options are plain text within their caps, its
heading is the extension's name, and it opens only after a user gesture.

### Per mount

The registry and the extension host are one per window; each mounted app (an embed, the standalone
app) evaluates its menus under its own context keys and its own `product.menus`. A menu, palette row,
title bar button or navigation row runs its command in the mount that drew it (that mount activates
first); a built-in command acts only on the surfaces of the mount it runs in, and its dialogs open
there. Menus portal into the mount's overlay root. The user's `workbench.menus.customizations` is
the window's (settings are per window).

## VS Code to Omnigent mapping

| VS Code                                                              | Omnigent prototype                                            | Notes                                               |
| -------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------- |
| `import * as vscode from "vscode"`                                   | `import * as omnigent from "omnigent"`                        | Per-extension instance, resolved by the dev plugin  |
| `package.json` `publisher.name` id                                   | same                                                          |                                                     |
| `engines.vscode`                                                     | `engines.omnigent`                                            | Validated as a range, not enforced yet              |
| `main` / `browser`                                                   | same                                                          | ES modules; `main` runs in a dev server child       |
| `activationEvents` `*`, `onStartupFinished`                          | same                                                          | Other events warn                                   |
| `activate(context)` / `deactivate()`                                 | same                                                          | Async supported                                     |
| `ExtensionContext.subscriptions`, `.extension.id`                    | same, plus `.extension.version`                               | No storage, URIs or secrets yet                     |
| `Disposable`, `Disposable.from`                                      | same                                                          |                                                     |
| `Event<T>`, `EventEmitter<T>`                                        | same                                                          | Errors reported against the extension               |
| `window.createStatusBarItem(id?, alignment?, priority?)`             | `window.createSessionHeaderItem(id?, alignment?, priority?)`  | Header slot left of the agent info button           |
| `window.createStatusBarItem` (text, tooltip, command, color)          | `window.createTitleBarItem(id?, region?, priority?)` (layout plan L7) | A text item in the title bar's `left`, `center` or `right` region (`right` by default); higher priority further left |
| `window.createStatusBarItem`, `StatusBarAlignment`, `StatusBarItem.tooltip` (`MarkdownString`) | `window.createComposerItem(id?, alignment?, priority?)`, `ComposerItemAlignment`, a plain or list tooltip | Composer workspace bar items; groups collapse into summaries; see item 40 |
| Title bar: `window.commandCenter`, `workbench.layoutControl.enabled` | same, plus `window.titleBar.visible` (off by default; VS Code's custom title bar is always there) and `contributes.menus["titleBar/left" \| "titleBar/center" \| "titleBar/right"]` (command buttons with `when`) | Brand, command center, layout controls and account are the built-in `omnigent.workbench` extension's entries; never on phones |
| `StatusBarAlignment`                                                 | `SessionHeaderItemAlignment`                                  | `Right` sits next to the anchor                     |
| `StatusBarItem.text`, `.tooltip`, `.show()`, `.hide()`, `.dispose()` | same                                                          | Plain text; no `$(icon)`, no `command`, no colors   |
| `window.activeTextEditor`, `onDidChangeActiveTextEditor`             | `sessions.activeSession`, `onDidChangeActiveSession`          |                                                     |
| (none)                                                               | `sessions.onDidChangeUsage`, `sessions.activeSessionUsage`    | Plain-data usage of the active session              |
| `commands.registerCommand`, `commands.executeCommand`                | same                                                          | JSON args and results; page or Node                 |
| `window.withProgress`                                                | same                                                          | Notification by default; `{ title }`                |
| `ProgressLocation.Window`                                            | `withProgress({ location: { hostId } })`                      | Inline at one host's badge and menu                 |
| `window.showInformationMessage`, `showWarningMessage`, `showErrorMessage` | same                                                 | Toasts; up to two item titles, resolving to the chosen one or `undefined`; at most 5 shown per extension; host toast labels refused |
| `window.createOutputChannel(name, { log: true })`                    | `window.createOutputChannel(name)` (Node only)                | Lines go to the dev server output                   |
| `workspace.registerRemoteAuthorityResolver`                          | `hosts.registerReconnectProvider`                             | For "Reconnect host"; plain host data               |
| `import * as vscode from "vscode"` in `main`                         | `import * as omnigent from "omnigent/node"`                   | A smaller API than the page's                       |
| `contributes.views` (view containers)                                | same, keyed by `omnigent.rightPanel`, `omnigent.conversations` or a contributed container; `when`, `visibility`, `contextualTitle`, `initialSize` (layout plan L3) | Rail views are tabs; side bar views stack. No `type: "webview"` |
| `contributes.viewsContainers` (`activitybar`, `panel`)               | same, plus `secondarySidebar` (layout plan L3)                | VS Code moves views to the secondary side bar instead |
| `contributes.viewsWelcome`                                           | same; host ids `omnigent.newSession.landing`, `omnigent.chat.empty`, `omnigent.sideChat.empty` | `[text](command:id)` links; no other markdown; in host empty states only when contributed, at most 3 blocks per extension per host id |
| `contributes.menus["viewContainer/title"]`                           | same, group `navigation`                                      | `viewContainer` context key                         |
| Activity bar, `workbench.activityBar.location` (`default`, `top`, `bottom`, `hidden`) | same (layout plan L4); `hidden` by default | `workbench.activityBar.order` and `.hidden` in the settings JSON (no drag or menu); Accounts and Manage at the bottom at `default` |
| `workbench.view.<container>`, `workbench.action.toggleActivityBarVisibility`, `focusActivityBar`; `activeViewlet`, `activityBarVisible` | same (layout plan L4) | View: Reset Layout is `workbench.action.resetLayout` |
| `workbench.sideBar.location` (`left`, `right`), `workbench.secondarySideBar.defaultVisibility` | same (layout plan L5) | The secondary side bar takes the other side |
| (none)                                                               | `omnigent.secondarySideBar.autoHideBelow`, layout tokens `ui-sidebar-width`, `-min-width`, `-max-width`, `ui-auxiliarybar-*`, `ui-activitybar-width` | Widths are theme tokens, not settings (decision 5) |
| `workbench.action.toggleMaximizedAuxiliaryBar`                       | same (layout plan L5)                                         | The rail's Full screen; no default `viewContainer/title` entry |
| (none)                                                               | `contributes.menus["sidebar/navigation"]`                     | The side bar's navigation rows: commands with `when`; `workbench.menus.customizations` (`sidebar/navigation`) hides and orders them |
| (none)                                                               | `contributes.menus["session/context"]`: the session row's right-click and "..." (`omnigent.sessionMenu` `sidebar`), the chat header's session menu (`header`), the kanban card (`kanban`); args `{ sessionId }`. The built-in items are the `omnigent.sessions` extension's entries (`group@order`), naming `omnigent.session.*` commands; `builtInSubmenu` `openInGrid` and `moveToProject`; `builtInItem` `viewModes` and `workspace` (the mobile header). Keys: `omnigent.session.archived`, `.pinned`, `.owner`, `.running` (the stop gate), and `.canAddAgent`, `.canOpenInGrid`, `.canPin`, `.pinBlocked`, `.canShare`, `.shareBlocked`, `.canFork`, `.forkBlocked`, `.canExport`, `.canShowAgentInfo`, `.canMute`, `.canFlagUnread`, `.canMarkUnread`, `.canMarkRead`, `.canCreateAutomation`, `.canReorder`, `.hasPrevious`, `.hasNext`, `.canMoveToProject`, `.canDelete`, `.viewItems`, `.workspaceItems` (each place sets them already gated for its rules) | Third-party entries come after the built-in items. `workbench.menus.customizations` hides and orders built-in entries by their command ids. Destructive commands confirm in the host |
| (none)                                                               | `contributes.menus["project/context"]`: the project row's right-click and "..." (args `{ projectId }`; a label-only folder has no id and gets no args). The built-in items are the `omnigent.projects` extension's entries (`group@order`): `omnigent.project.newSession`, `.rename` (surface-only: a cached project refuses it), `.openSettings`, `.delete` (host confirmation whoever calls), and the dynamic Move submenu as `builtInSubmenu` `projectMove` (up, down, top, bottom). Key: `omnigent.project.custom` (`true` for a first-class project, with an id; `false` for a label-only folder, which has no id and gets no args; the Shared automation folder is one, and is not rendered in the MN5 tests). Third-party entries come after the built-in items and run with `{ projectId }`; `workbench.menus.customizations` hides built-in entries by command id | Third-party entries come after the built-in items. Destructive commands confirm in the host |
| (none)                                                               | `contributes.menus["conversations/section/title"]` (key `omnigent.conversationSection`: `projects` on the Projects header; the Sessions header draws no entries from it yet): the Projects header's "..." menu, args none. Built-in entries of `omnigent.projects`: `omnigent.project.sortBy` (the Sort submenu, a radio: alphabetical or manual; enabled while the order has loaded; its command takes `{ order }`), `.expandAll` and `.collapseAll` (each shown only when it would change something), `.selectSessions` (shown while a project holds sessions), and `.newProject` in `navigation`, drawn as the header's New project button (not in "..."). Keys: `omnigent.projects.menu` (the "..." is shown), `.canSort`, `.canExpandAll`, `.canCollapseAll`, `.canSelect`. Commands run only while the header is mounted and refuse the rest; `commandPalette` `when: false` gives them no rows. Third-party entries go in "..." after the built-in items (none inline, so the toolbar's two-inline rule holds); a third party's `navigation` entries also draw in "..." | Third-party entries come after the built-in items. Destructive commands confirm in the host |
| (none)                                                               | `contributes.menus["session/new"]` (args `{ projectId? }`): the Sessions "+". `resolveSessionNewMenu` in `shell/sessionNewMenu.ts` resolves the entries. No built-in entries, so the "+" stays the plain New session link. Held back: a contributed entry would draw a split button, which is new UI for the user to decide on; until then the plain link is drawn whatever is contributed | Held back: the split button |
| (none)                                                               | `contributes.menus["chat/message/title"]`: the message hover toolbar and the error notice's actions (role `error`). Context keys `chatMessageRole` (`user`, `assistant`, `error`), `chatMessagePending`, and `omnigent.chat.canCopy`, `.canEdit`, `.canFork`, `.canRetry` (each surface sets them). Args `{ sessionId, messageId, role }` (a frozen copy). The built-in items are the `omnigent.chat` extension's entries, naming `omnigent.chat.copyMessage`, `.editAndResend`, `.copyMessageLink`, `.forkFromHere`, `.retry` (the commands take the same args and run the action the drawn message offers; no palette rows). Third-party entries draw two inline at most, the rest in a "..." menu (only when one contributes); `navigation` is the built-ins' group. A third party's `check` icon (the copy control's) is refused here, and so is a title reading like the message toolbar's or the error notice's labels (`CHAT_MESSAGE_LABELS`, such as "Dismiss error message" or "Resume session"). A product's `replace` draws in the built-in's place. Fork in the error notice stays in its body (held back). | Hides and orders built-in entries by their command ids in `workbench.menus.customizations` |
| (none)                                                               | `contributes.menus["chat/codeBlock/title"]`: a code block's strip in a message (Wrap, Open in a new shell, Copy). Context keys `chatCodeBlockLanguage`, `omnigent.chat.canRunInShell` (a shell fence the surface can run), `omnigent.chat.codeWrap` (the wrap toggle's state). Args `{ sessionId, messageId, language, code }` (a frozen copy; `code` is the content, decision 6). The built-in items are the `omnigent.chat` extension's entries, naming `omnigent.chat.toggleCodeWrap` (toggled), `.runCodeInShell`, `.copyCode`; the commands take the same args and act on the open block with that code (no palette rows). Third-party entries draw only inside a message, two inline at most, the rest in a "..." menu (only when one contributes). A title reading like the strip's labels (`CODE_BLOCK_LABELS`: "Enable word wrap", "Disable word wrap", "Open in a new shell", "Copy Code") is refused. Download stays Streamdown's own header button (held back: moving it changes the header's markup). | Hides and orders built-in entries by their command ids in `workbench.menus.customizations` |
| (none)                                                               | `contributes.menus["chat/selection"]`: the popup over selected message text (Reply, Ask in side chat). Context key `omnigent.chat.canAskInSideChat` (the harness supports a side chat). Args `{ sessionId, text }` (a frozen copy; `text` is the content, decision 6). The built-in items are the `omnigent.chat` extension's entries, naming `omnigent.chat.reply` and `.askInSideChat`; the commands run on the text of the popup shown for that session (no palette rows). Third-party entries draw two inline at most, the rest in a "..." menu (only when one contributes). A third party's `messages-square` icon (Ask in side chat's) is refused here, and so is a title reading like the popup's labels (`SELECTION_LABELS`). A built-in action clears the selection and the popup, as a command does too. | Hides and orders built-in entries by their command ids in `workbench.menus.customizations` |
| (none)                                                               | `contributes.menus["chat/title"]`: the chat header's actions: the desktop cluster (session header items, Agent info, the terminal split, the Chat / Terminal switch, Fork for a session that is not owner-managed, Share) and the phone menu's fold. Context keys `omnigent.sessionMenu` (`header`), `omnigent.session.owner`, `.archived`, `.canShare`, `.canFork`, and the host's `omnigent.layoutWidth`. Args `{ sessionId }` (a frozen copy). The built-in items are the `omnigent.sessions` extension's entries: the host controls as `builtInItem` (`sessionHeaderItems`, `agentInfo`, `terminalSplit`, `viewModes`), and the commands `omnigent.session.fork` and `omnigent.session.share` (the header keeps its markup; the commands run from the session menu). Third-party entries draw inline on the desktop, two at most, the rest in a "More session actions" menu; on a phone they fold into the session menu after its own items and the title bar's. A third party's `messages-square` icon (the Chat view's) is refused, and so is a title reading like the header's own controls (`CHAT_TITLE_LABELS`: "Add to project", "Collapse right panel" or "Expand right panel", "Share session", "Session actions"). Nothing draws for a pending session or the landing. The project tag stays in the breadcrumb (not an action), and the phone keeps its session menu as before (held back: a header command for the Agent info popover). | Hides built-in items by `builtInItem:<kind>` or command id, and third-party entries by command id, in `workbench.menus.customizations`; a built-in item keeps its place, so `order` does not move it. Under a product lock the product's hides apply to the built-in items, as on the other menus; a lock the product can't read hides every built-in item. |
| (none)                                                               | `contributes.menus["chat/input"]`: the composer toolbar, beside the "+" control (a built-in `builtInItem` `addMenu`, the "+" button and its menu). Args `{ sessionId? }` (absent for a new chat, so no `sessionId` key). Keys: `omnigent.chatInput.planActive`, `.goalActive`, `.workflow`, `.workflowList`, `.projects`, `.disabled` (the composer is disabled: its third-party buttons here are disabled too, as a `when` can read it), and for each of `attach`, `sideChat`, `goal`, `plan` the pair `omnigent.chatInput.<name>Shown` and `.<name>Available` (from the same availability the ⌘K rows read). Third-party entries draw two inline at most, the rest in a "More composer actions" menu (only when one contributes). A third party's `plus` icon (the "+" control's) is refused, and a product's `replace` of a built-in "+" entry draws in the built-in's place in the "+" menu. | Hides the "+" control by its `builtInItem:addMenu` and third-party entries by command id, in `workbench.menus.customizations`; the composer's `omnigent.chat.*` commands it offers can be run by extensions (see the `chat/input/add` row) and hidden by `hiddenCommands` |
| (none)                                                               | `contributes.menus["chat/input/add"]`: the composer "+" menu. Args `{ sessionId? }`. Built-in entries of `omnigent.chat`, in two sections (Add, Session): `omnigent.chat.attach` (Files and images; enabled by `omnigent.chatInput.attachAvailable`), `.newSideChat` (`omnigent.chatInput.sideChatShown`), `.runWorkflow` (a `builtInSubmenu` `runWorkflow` while `omnigent.chatInput.workflowList` holds, the saved workflows; the command otherwise), `.setGoal` (Goal, enabled by `omnigent.chatInput.goalAvailable`), `.togglePlanMode` (Plan, toggled by `omnigent.chatInput.planActive`, enabled by `omnigent.chatInput.planAvailable`), `.workInProject` (shown by `omnigent.chatInput.projects`). Each command runs the action the mounted composer offers for its session (a new chat offers under no session); none has a Command Palette row. Third-party entries come after the built-in sections, except a product's `replace` of a built-in entry, which draws in that entry's place (its section). Extensions may run these commands through `commands.executeCommand`, as they run the session commands (VS Code style): each runs the action the composer offers for its session, from the mount that is active, and refuses while the "+" control is disabled or the action unavailable (with its reason). Products can hide them with `hiddenCommands` (product config, menus plan MN6). The product's `hidden`, `replace`, `lock` and `contributions` apply to this menu and to `chat/input` per mount; the ⌘K rows of these actions drop a command the product hides and run the rest through the command registry. | Hides and orders built-in entries by their command ids in `workbench.menus.customizations` |
| (none)  | `contributes.menus["explorer/context"]`: a Files row's right-click menu (the Files tree, also under `workspace_sidebar_v2`). Context keys `explorerResourceIsFolder`, `resourceFilename`, `resourceExtname`, `resourcePath` and `omnigent.files.canOpenInNewTab`, `.canOpenAsRoot`, `.canCopyPath`, `.canCopyRelativePath`, `.canCopyLink`, `.canReveal`, `.canOpenInVSCode`, `.canOpenInCursor` (the file model's availability). Args `{ path, isDirectory, relativePath }`. The built-in items are the `omnigent.files` extension's entries, in today's order: `omnigent.files.openInNewTab`, `.openAsRoot`, `.copyPath`, `.copyRelativePath`, `.copyLink`, `.reveal`, `.openInVSCode`, `.openInCursor`. | |
| (none)  | `contributes.menus["editor/title"]`: the file viewer's toolbar. Context keys `resourceFilename`, `resourceExtname`. Args `{ path }`. No built-in entries yet: the viewer's Open in split button is drawn by its toolbar (held back, see the menus plan MN9); third-party entries draw inline (two at most) and in "More file actions". | |
| (none)  | `contributes.menus["editor/context"]`: the file viewer's right-click menu. No stock menu: it opens only when a third party contributes an entry (no built-in entries). Context keys `resourceFilename`, `resourceExtname`. Args `{ path }`. | |
| (none)  | `contributes.menus["view/item/context"]`: an extension tree view's row right-click menu, keyed by the row's `contextValue` (`viewItem`, with `view` the view id). A row with no third-party entry draws as before. Group `inline` draws on the row (on hover or focus, two at most); the rest open at the right click. Args `{ view, item: { id, label, contextValue, resourceUri } }` (`resourceUri` is the row's workspace path or null). No built-in entries. | |
| (none)                                                                 | `contributes.menus["scm/resourceState/context"]`: a diff review file's menu, the file header's "..." and a changed-files tree row. Context keys `omnigent.diffSource` (`changes`; `pullRequest` is reserved) and `omnigent.scm.canToggleRich`, `.canViewFile`, `.canOpenInNewTab`, `.canOpenOnCodeHost`, `.canCopyPath`, `.canCopyRelativePath`, `.canCopyPreviousPath`, `.canCopyLink`, `.canReveal`, `.canOpenInVSCode`, `.canOpenInCursor` (whether the review lists the action for the file now). Args `{ path, previousPath?, change }`. The built-in items are the `omnigent.changes` extension's entries, in one group and today's order: `omnigent.scm.toggleRich` (Show rich diff, for a Markdown file), `.openInNewTab`, `.viewFile`, `.openOnCodeHost`, `.copyPath`, `.copyRelativePath`, `.copyPreviousPath`, `.copyLink`, `.reveal`, `.openInVSCode`, `.openInCursor`. | |
| (none)                                                                 | `contributes.menus["scm/resourceFolder/context"]`: a diff review folder row's menu. Context keys `omnigent.diffSource` and `omnigent.scm.canToggleFolder`, `.canCopyPath`, `.canCopyRelativePath`. Args `{ path }` (the folder's path, no trailing slash). Built-in entries: `omnigent.scm.toggleFolder` (Collapse or Expand folder, first), then the two copy commands. | |
| (none)                                                                 | `contributes.menus["scm/title"]`: the diff review toolbar. No built-in entries (the toolbar's own controls stay in its markup, held back); third-party entries draw inline (two at most) and in "More review actions". Context key `omnigent.diffSource`. No args. | |
| (none)                                                                 | Built-in commands `omnigent.scm.toggleRich`, `.openInNewTab`, `.viewFile`, `.openOnCodeHost`, `.copyPath`, `.copyRelativePath`, `.copyPreviousPath`, `.copyLink`, `.reveal`, `.openInVSCode`, `.openInCursor`, `.toggleFolder`. Take `{ path }` and are surface-only: they run the action the review offers for that path while its menu is open (a disabled action is refused, and a path no open review offers is refused). | |
| (none)                                                                 | `contributes.menus["workspace/newTab"]`: the "+" new tab control's right-click menu. No stock menu (the New tab page's rows are its own page, held back): it opens only when a third party contributes. No context keys. No args. | |
| (none)                                                                 | `contributes.menus["terminal/context"]`: a terminal's right-click menu. No stock menu and no built-in entries (Copy, Paste and Clear are held back as new UI): the browser's right-click stays unless a third party contributes. Context key `terminalFocus`. Args `{ terminalId }`. | |
| (none)                                                                 | `contributes.menus["terminal/title/context"]`: a pane strip's right-click menu. The strip's own items (Split right and down, Maximize, Move Pane, Swap, Close) stay in its markup (held back: their Move and Swap lists are dynamic); third-party entries follow them after a separator. Context keys `omnigent.pane.primary` and `omnigent.pane.zoomed`. Args `{ paneId }`. | |
| (none)  | `contributes.menus["accounts/context"]`: the account menu of the side bar footer and the title bar. Context keys `omnigent.signedIn` (Sign out) and `omnigent.accounts.native` (the native server picker, which lists the servers and offers Connect). No args. Built-in entries of `omnigent.accounts`: `omnigent.openSettings` (Settings), the built-in submenu `servers` (managed and recent servers, or the current origin), `omnigent.addServer` (Connect to new server) and `omnigent.signOut`. The command `omnigent.switchServer` takes `{ url }` and switches only to a server an open account menu lists. | |
| (none)  | `contributes.menus["automation/context"]`: an automation row's right-click and "..." menu. Context keys `omnigent.automation.triggerMode`, `.readOnly` (shared with the viewer), `.shareShown`, `.shareBlocked`, `.cloneShown` and `.paused`. Args `{ automationId }`. Built-in entries of `omnigent.automations`: `omnigent.automation.runNow`, `.edit`, `.share`, `.clone`, `.pauseToggle` and `.delete`; each runs the action the row offers while it is on screen, and refuses otherwise. | |
| (none)  | `contributes.menus["workflow/context"]`: a saved workflow row's right-click and "..." menu. Context keys `omnigent.workflow.draft`, `.cloning`, `.canCreateAutomation` and `.canDelete`. Args `{ workflowId }`. Built-in entries of `omnigent.workflows`: `omnigent.workflow.run`, `.createAutomation`, `.clone` and `.delete`, surface-only as the automation ones. | |
| (none)  | `contributes.menus["grid/context"]`: a saved grid row's right-click and "..." menu. Args `{ gridId }`. Built-in entries of `omnigent.grid`: `omnigent.grid.rename` and `omnigent.grid.delete`, surface-only. The open grid's ⌘K rows stand for them (`builtIn`), so a product hide or replacement applies to both. | |
| (none)  | `contributes.menus["inbox/item/context"]`: an inbox suggestion's Dismiss menu. Args `{ itemId }`. Built-in entries of `omnigent.inbox`: `omnigent.inbox.dismiss.alreadyDone`, `.useful`, `.notRelevant`, `.incorrect` and `.notNow` (each records its resolution); surface-only, offered while the card is on screen. | |
| (none)  | `settings/sections`: the Settings sidebar's sections, a built-in data list and not a menu (decision 15). No third-party sections, no user hides. A product hides a section with `hidden` (`settings/sections:<id>`, or a pattern, or closed by a malformed entry): it leaves the nav and the search targets, and its route falls back to General, which is never hidden. | |
| (none)  | `contributes.menus["editor/title/context"]`: a workspace tab's right-click menu. Context keys `omnigent.tabPinned` and `omnigent.tab.canClose`, `.canCloseOthers`, `.canTogglePin`, `.canMoveLeft`, `.canMoveRight`, `.canReopen` (whether the row is in the tab's menu now). Args `{ tabId }`. The built-in items are the `omnigent.workspace` extension's entries: `omnigent.workspace.close`, `.closeOthers`, `.togglePin`, `.moveLeft`, `.moveRight`, `.reopen`. | |
| (none)  | Built-in commands `omnigent.files.openInNewTab` and `.openAsRoot` (surface-only: they run on the Files tree that shows the path, and refuse elsewhere), `omnigent.files.copyPath`, `.copyRelativePath`, `.copyLink`, `.reveal`, `.openInVSCode`, `.openInCursor` (hosted: the file action host re-checks them against the file). Take `{ path, isDirectory? }`, the path workspace-relative (or absolute); a path no surface shows refuses. `omnigent.workspace.close`, `.closeOthers`, `.togglePin`, `.moveLeft`, `.moveRight`, `.reopen` (surface-only, while the tab's menu is open) take `{ tabId }`. | |
| (none)                                                               | Built-in commands `omnigent.session.pin`, `.mute`, `.markUnread`, `.markRead`, `.rename`, `.share`, `.fork`, `.createAutomation`, `.archive`, `.stop`, `.delete`, `.leave`, `.addNestedAgent`, `.export`, `.showAgentInfo`, `.moveUp`, `.moveDown` | Take `{ sessionId }`. A mounted row or header runs the action when it offers it; an action it doesn't offer goes to the app shell's host, which runs it for a cached session. The host refuses the actions that need a surface (`.rename`, `.showAgentInfo`, `.moveUp` and `.moveDown`). `.fork` refuses while the session's details load. `.pin` refuses past the sidebar's pin cap. `.addNestedAgent` follows the row's rule and route; `.export` downloads the transcript. `.stop`, `.delete` and `.leave` open the host's confirmation, whoever calls. No Command Palette rows |
| Moving views: "Move View...", drag and drop, Hide; `workbench.action.resetViewLocations` | settings JSON keys `workbench.views.locations`, `workbench.view.hidden`; `workbench.action.resetViewLocations` | No Move View picker, drag and drop or Hide menus (decided 2026-11-30: layout is customized through the settings JSON); a generated container gives a view a side bar entry of its own; product `lockViewLocations` |
| `window.createTreeView(id, { treeDataProvider })`                    | same                                                          | Host-drawn rows; no DnD or multi-select             |
| `TreeDataProvider`, `TreeItem`, `TreeItemCollapsibleState`           | same, plain data                                              | Plus `decoration` and `gitStatus` on items          |
| `TreeView.title`, `.description`, `.message`, `.badge`               | same                                                          |                                                     |
| `contributes.commands` (`title`, `icon`, `toggled`, `category`, `enablement`) | same                                                 | Lucide icon names from an allowlist                 |
| Command Palette rows of extension commands, `contributes.menus["commandPalette"]` | same (menus plan MN4)                          | Plus `"omnigent.requiresArgs": true` for no row     |
| Quick Access prefixes: `>` commands; `workbench.action.quickOpen(prefix?)`, `workbench.action.showCommands` | `>` only, behind `omnigent.quickOpen.commandMode` (off by default; VS Code has no such setting since `>` is always on there); the same two commands | Host-only prefixes (no `?`, `@` or extension providers); `showCommands` opens without `>` while the setting is off; no default key (an extension may bind Cmd+Shift+P) |
| `contributes.menus["view/title"]`, groups, `alt`                     | same                                                          | Other groups in the "..." menu; a third party's inline buttons capped at 2 |
| `when` clauses, `setContext`                                         | same, a subset                                                | No `=~`, `in`, `<`/`>` or `not in` yet              |
| `ExtensionContext.workspaceState` (`Memento`)                        | same                                                          | Per chat session, not per workspace                 |
| `vscode.open` and SCM resource states                                | `omnigent.openFile`, `workspace.getChangedFiles`              | Plain paths, the session's changed files            |
| Built-in extensions (`extensions/` in the VS Code repo)              | `web/src/builtinExtensions/<publisher.name>/`                 | Bundled, activated at startup in every build        |
| `TreeView.visible`, `onDidChangeVisibility`                          | same                                                          | Visible while a drawn copy is on screen             |
| `workspace.getConfiguration`, `onDidChangeConfiguration`             | same, plus `inspect`; every registered setting                | `config.*` context keys as in VS Code               |
| `contributes.configuration`, `contributes.configurationDefaults`     | same (layout plan L1), keys under the extension's id          | Values in the settings JSON; no language overrides  |
| `workbench.action.toggleSidebarVisibility`, `toggleAuxiliaryBar`, `closeSidebar`, `closeAuxiliaryBar`; `sideBarVisible`, `auxiliaryBarVisible` | same (layout plan L2) | Through `commands.executeCommand`; no default keys of their own |
| (none)                                                               | `window.layout`: `isPartVisible(part)`, `getPartSize(part)`, `sideBarLocation`, `activeViewContainer`, `width`; `onDidChangePartVisibility`, `onDidChangeActiveViewContainer`, `onDidChangeLayout` (layout plan L10) | Plain data and change events, no setters; `part` is a `workbench.parts.*` id; follows the active app |
| `auxiliaryBarMaximized`, `sideBarFocus`, `auxiliaryBarFocus`, `focusedView` context keys | same (layout plan L10) | Focus inside the part's or the view's element of the active app |
| (none)                                                               | `titleBarVisible` and `omnigent.layoutWidth` (`phone`, `band`, `desktop`) context keys | The title bar part on screen; the width class `window.layout.width` reads (layout plan L10) |
| `contributes.submenus` and submenu menus                             | same, in the menus that take submenus ([Menus reference](#menus-reference)) | Drawn as a nested menu, or a dropdown naming the toggled entry in a title bar |
| `TreeView.message` as a `MarkdownString` with command links          | `[text](command:id)` in a plain string                        | No other markdown                                   |
| `SourceControl.inputBox`                                             | `TreeView.searchInput` with `contributes.views[].searchInput` | Query, toggles and fields; per chat session         |
| `workspace.findTextInFiles`, `TextSearchQuery`                       | same, plus `validateTextSearchQuery`                          | One result list, not a match callback               |
| `CancellationTokenSource`                                            | same                                                          |                                                     |
| `contributes.keybindings`                                            | same, a subset                                                | One chord; letters, digits, F-keys                  |
| `contributes.icons`, `$(id)` / `ThemeIcon(id)`                       | same ids, named plainly; `default` is an `.svg` file, not `{ fontPath, fontCharacter }` | Sanitized SVG drawn as a mask in currentColor; [extension_icons.md](extension_icons.md) |
| `contributes.themes`, `contributes.colors`                           | same, plus `family` and `brand`; colours as `--x-*` variables  | Tokens, not workbench colours; VS Code ids aliased  |
| `window.activeColorTheme`, `onDidChangeActiveColorTheme`, `ColorThemeKind` | same, plus `id`, `label`, `options` and `variants`         | Committed theme only; not fired for previews        |
| `workbench.action.selectTheme` ("Preferences: Color Theme")          | same                                                          | Turns ⌘K into the host's theme list in place (live preview, Escape reverts and closes, Enter keeps, Backspace in the empty query goes back), or opens ⌘K on it, in the active app; no palette row or key of its own; refused under the product's `hidePicker` (context key `omnigent.themePicker.hidden`), ignored while a theme picker is open |
| `ThemeColor`, `StatusBarItem.color`                                  | `ThemeColor`, `SessionHeaderItem.color`                       | Registry tokens and the extension's own colours     |
| (none; webviews read `--vscode-*`)                                   | `window.getThemeToken(id)`                                    | A computed value as a string                        |
| (none; product icon and font themes are separate in VS Code)         | `contributes.fonts`                                           | `.woff2` only, namespaced families                  |
| `<view>.focus` and `view.<id>.visible` context keys                  | same, plus `view.<id>.available`                              | Available: the tab is in the strip; visible: drawn on screen |
| `withProgress({ location: { viewId } })`                             | same                                                          | Per chat session                                    |
| `TreeItemLabel.highlights`, `AccessibilityInformation`               | same                                                          | Plus `TreeItem.line` for text matches               |
| `WebviewView` (closest), `MarkdownString`                            | `window.createPlanView`, Markdown goals drawn by the host     | Plain data, host-drawn; see deviations              |
| (none)                                                               | `sessions.activeSessionTasks`, `watchActiveSessionTasks`      | The tasks of the workspace on screen                |
| `workspace.fs.readDirectory`, `FileSystemError.code`                 | same, plain entries and a named error                         | Paths, not `Uri`s; cached by the host               |
| `workspace.findFiles`                                                | same, with a name pattern, globs and a folder                 | One result list, at most 500                        |
| (none)                                                               | `workspace.fs.readFile(sessionId, path)`                      | Read only, any session the user can open, text up to 1 MiB; `RunnerOffline` or `Unavailable` when the host cannot serve it (the Files tab's route) |
| `workspace.rootPath`, `FileSystemWatcher`                            | `rootPath`, `workspace.onDidChangeFiles`                      | One event for "listings may be stale"               |
| `TreeView.reveal`, `selection`, `onDidChangeSelection`               | same                                                          | Needs `getParent` and item ids                      |
| (none)                                                               | `TreeView.location`, `onDidChangeLocation`                    | The host's location bar                             |
| `languages.registerDocumentLinkProvider` (closest)                   | `git.registerHostProvider`, `git.matchPullRequestUrl`         | Plain `{ host, owner, repo, number }`; GitHub first |
| `vscode.diff` (the diff editor opened by command)                    | `window.createPullRequestView`, host-drawn details and diff   | Plain data; see deviations                          |
| `env.openExternal`                                                   | same                                                          | http(s) only, during a user gesture                 |
| `window.showQuickPick`                                                | `window.showQuickPick(items, options?)`                       | Plain items in the quick pick dialog, headed by the extension's name; see item 42 |
| (none)                                                               | `window.showOpenDialog(options?)`                             | The workspace browser of a session, picks one file; see item 43 |
| (none)                                                               | `window.showInputBox(options?)`                               | A one-line text box, no gesture needed; see item 44 |
| (none)                                                               | `workspace.viewRoot`, `workspace.setViewRoot`, `onDidChangeViewRoot` | Per chat session; the Files and Changes views start there; see item 41 |
| `WebviewView` with Markdown (closest)                                | `window.createMarkdownView`, host-drawn document and entries  | Plain data, strict Markdown; see item 39            |
| (none)                                                               | `pullRequests.activeSessionPullRequests`, watch with a focus  | The pull requests of the workspace on screen        |

Deviations and why:

- `$(icon)` syntax is not supported: the header has no codicon font, so text is
  rendered verbatim.
- Items with empty text are not rendered, so a shown but empty item adds no DOM.
- Session events are coalesced per microtask; the store writes in bursts during a
  bind, and an out-of-process host would see batched events anyway.
- `SessionHeaderItem.id` is `<extension id>.<id>` (VS Code keeps the bare id).
  Duplicates within an extension get a `#2` suffix and a warning.
- The `omnigent` module exists only for files inside a registered extension
  folder; app code cannot import it.
- The Node API has its own specifier, `omnigent/node`, because it is a different
  and smaller API than the page's; one module would type Node code against
  page-only calls.
- `withProgress` has no cancellation, and its locations are a notification,
  a view (`{ viewId }`) or a host (`{ hostId }`); VS Code's window location is
  one status bar for the whole window, so here it is scoped to a host, the
  only place a host's progress makes sense. The notification shows a rejected
  task's error, which VS Code leaves to the extension.
- Reconnect host shows a provider's progress, its wait for the host and its
  failure inline at the host, not as notifications; VS Code's remote
  resolvers report through a notification.
- A Node command's progress is shown in the page: it joins the calling
  extension's latest open progress (for example a reconnect's), or gets its
  own notification. VS Code has no such bridge.
- Reconnect providers are ordered by registration, built-ins first, not by an
  authority prefix: hosts have no URI scheme to key on.
- View ids must start with the extension id, so views of different extensions
  cannot collide; VS Code only requires them to be unique.
- `resourceUri` is a plain `{ path }` and `iconPath` a name, not `Uri` or
  `ThemeIcon` objects, to keep the API plain data. `decoration` and
  `gitStatus` stand in for `FileDecorationProvider` and SCM resource
  decorations, which would need a separate provider round trip per row.
- `onDidChangeTreeData` always reloads what is shown, even when fired with an
  element; handles keep expand state across the reload.
- `workspaceState` follows the chat session on screen, because the UI has no
  workspace folder; it lives in the browser's storage, not on the server.
- Context keys live in the page only; the Node side cannot set or read them.
- A built-in extension's view can stand in for a built-in tab (`builtInTab`);
  VS Code has no such thing, but it keeps saved tab ids, digits and positions.
- `contributes.viewsContainers.secondarySidebar` has no VS Code equivalent (VS Code
  only lets the user move views there). The built-in rail tabs' availability is their
  views' `when` clauses (the manifests), on the shell's keys
  `omnigent.session.hasWorkspace`, `omnigent.session.hasTasks` and
  `omnigent.serverFeature.<flag>`, which extensions' clauses read too.
- The activity bar's Accounts and Manage items stand in for the side bar's footer only
  beside the side bar (`default`); at `top` and `bottom` the footer stays, as the bar has
  no end of its own there. Its order and hidden items are the user's settings JSON keys
  `workbench.activityBar.order` and `workbench.activityBar.hidden` (container ids; the bar keeps
  one item, a hidden container's `workbench.view.<id>` still shows it, and hiding the one on
  screen shows the first left); the active container is layout state
  (`workbench.sideBar.activeViewContainer`). View: Reset Layout (`workbench.action.resetLayout`,
  also in the ⌘K palette) clears the layout state; the settings JSON's keys are the user's and
  stay. The side bar's open state and active container are each
  mounted app's own (layout plan L8).
- The side bars' widths are layout tokens (`theme/tokens/layout.ts`) a theme sets and a
  product locks (`lockedTokens`), measured on the theme root (`px`, `rem`, `em`, `vw`,
  `vh`); a drag's width is layout state (the secondary side bar's stays per session, as the
  plan keeps it, so View: Reset Layout leaves it), and double-clicking the edge returns to the
  token. A locked width token is the default a drag starts from, not a fixed width: the user
  can still drag within the min and max, which a product locks to bound it (a locked min equal
  to the max fixes it). Whatever the tokens say, the side bar leaves the chat at least 360px
  and its floor never passes its ceiling; the width tokens stay within 0..4000px (`vw` taken
  at a 4000px window). View: Reset Layout clears the layout state only (the parts' open
  state, sizes, the active container, collapsed views), with no undo; the settings JSON's
  layout keys and the conversation list's own preferences (its view, order and folded
  sections) stay. `workbench.secondarySideBar.defaultVisibility` is the intent (Appearance's Workspace
  panel row writes it; the old `omnigent:default-workspace-panel` "open" carries into it);
  collapsing or expanding the rail is layout state (`workbench.auxiliaryBar.lastVisibility`)
  and carries into the next session, as before, until the intent changes.
  `omnigent.secondarySideBar.autoHideBelow` closes the rail for the window when it narrows past
  the width and reopens what it closed when it widens. The secondary side bar's Close and
  Maximize are built-in commands with icons that an extension or product puts in
  `viewContainer/title`; the rail keeps its own Full screen button, so today's look stays.
- The side bar's navigation is the `sidebar/navigation` menu (VS Code has no such menu): the
  sessions container's own entries (`omnigent.newSession`, `omnigent.openAutomations`,
  `omnigent.openWorkflows`, `omnigent.openInbox`, `omnigent.openCanvas`,
  `omnigent.showExtensionPages`, `omnigent.openUsage`) are the host's rows, gated by `when`;
  run as commands, New session and Canvas do what their rows do while the side bar is mounted
  (the list back on My sessions, the canvas the address names), and open their pages otherwise;
  other extensions' entries follow them as command rows (a built-in entry's id is refused).
  Navigation entries are hidden and ordered only through `workbench.menus.customizations`
  under `sidebar/navigation` (navigation: menus key only, 2026-12-01): `hidden` lists command
  ids or `*` patterns (the built-in rows too), `order` gives an entry a `group@order` (its `@order`
  places it; built-in rows keep their manifest order, and with no customization the order is the
  one drawn before). `workbench.view.hidden` is for views only. A navigation id still in
  `workbench.view.hidden` (or the old layout slot) hides until the migration moves it into the
  menus key in one edit; if that edit is refused, the id stays hidden and the old value stays.
  Right-clicking the navigation opens the browser's own menu.
- `workbench.view.defaultHidden` (layout plan L11, decision 11) is a list of view ids or `*`
  patterns that start hidden: `omnigent.files.view` hides the Files tab. (Navigation rows are
  hidden through `workbench.menus.customizations`, so DevHub's New session hide is that key's
  product default.) The built-in `omnigent.workbench` extension
  registers it with `mergeDefaultOverrides`: every extension's `configurationDefaults` value
  applies, merged (not the last one, VS Code's rule for other settings), but another extension's
  patterns match only its own views and navigation entries, so a `*` from one extension can't
  hide the host's or another's. Built-ins may name any. A product's `settings.defaults` replaces
  them all, and the user's settings JSON replaces that; under the product's `lockViewLocations`
  only the product's value (or a built-in's) applies, as the user can't show a view again there.
  The settings JSON hover names the extensions that set the default and the product's default.
  The user's own choice wins: `workbench.view.hidden` lists view ids to hide, and `!id` to show
  one the defaults (or its `visibility`) hide; for an id listed twice the last entry wins. It is the user's to edit (completions offer the registered
  ids, `!id` for the default-hidden ones), and View: Reset Layout leaves it. A product's
  `hiddenViews` still removes what it names, whatever the user chose. Under the product's
  `lockViewLocations` the defaults still apply to views and navigation entries alike, and
  `workbench.view.hidden` is locked ("Set by product"). The last-shown rule is the side bar's:
  neither the defaults nor the user's list hide a side bar container's last view (where the
  defaults would hide all of a container's views they don't apply to it; where the user's list
  would, its first view shows). The rail has no such rule: its tabs can all be hidden, and
  `!id` shows one again.
  `workbench.secondarySideBar.defaultVisibility` `visible` and `visibleInWorkspace` act the
  same: the secondary side bar shows in a session only. At `workbench.sideBar.location: right`
  the phone drawer's edge swipes and the macOS desktop app's title strip still assume the
  left (layout plan L9).
- Where views are (layout plan L6, JSON-only since 2026-11-30): the user's settings JSON key
  `workbench.views.locations` (`{ "<view id>": "<container id>" }`) puts a view in another side
  bar container, the secondary side bar (`omnigent.rightPanel`) or a side bar entry of its own
  (`workbench.view.generated.<view id>`, which exists while a view is in it and takes its
  first view's name and icon). There is no Move View picker, drag and drop, or Hide and Reset
  Location menu: Omnigent's layout is customized through the settings JSON (with completions
  of the registered view and container ids, checks and hovers), product config and extensions'
  `configurationDefaults`. "View: Reset View Locations" (`workbench.action.resetViewLocations`,
  in the ⌘K palette) removes the key. An entry naming a container that isn't there, can't draw
  the view or the product removed is ignored. Differences from VS Code: a `builtInView` view (a
  host component) goes between side bar containers only, a built-in rail tab's view
  (`builtInTab`) doesn't move, and the secondary side bar is one container (the rail draws its
  containers' views as one strip). A product's `lockViewLocations` keeps every view where its
  extension put it: `workbench.views.locations` and `workbench.view.hidden` are locked to empty
  ("Set by product"; the settings are the window's, so any mount's lock holds for the window),
  and the user's values don't apply while it holds. The layout state's moves, hidden views,
  navigation choices and activity bar items of earlier builds are migrated once into these keys
  (after the user's own entries, for ids they don't name); each old slot stays, and still
  applies, until its keys are written, so a settings JSON that doesn't parse or a locked key
  loses nothing; two embeds' old choices for one id: the first migrated wins.
- A product's settings and layout (layout plan L8, decision 9; `product/productConfig.ts`):
  `OmnigentAppProps.product.settings` and `.layout` over a build's `web/product.json` over the
  server's `product: settings:` and `product: layout:` (snake_case there, as `/v1/info` serves
  them). A dev server can serve another file in place of `web/product.json`:
  `OMNIGENT_PRODUCT_JSON=/path/product.json` (`web/vite.omnigentProductFile.ts`; the theme, settings
  and layout from it, a bad file failing startup, an edit reloading the page). `settings.defaults` and `settings.locked` map any registered setting key to a value:
  the configuration service's product defaults (a first run and a reset) and locks (applied
  last, refused on write, "Set by product" in the settings JSON); each value is checked
  against the setting's schema as the user's are. The maps merge per key across the sources
  (the highest source wins a key). `layout.hiddenParts` (part ids; the main part can't be
  hidden), `hiddenContainers` and `hiddenViews` (ids or `*` patterns; navigation entries'
  command ids too, so `omnigent.newSession` hides the New session row) remove what they name:
  not drawn, not offered in the menus, their `workbench.view.<id>` and `<view>.focus` commands
  do nothing; a built-in navigation entry's command doesn't run either (another extension's
  entry only goes from the side bar: its command is the extension's). `containerOrder` is the activity bar's order before the user's moves;
  `lockViewLocations` keeps views where their extensions put them. What a product removes adds
  up: the `hidden*` lists are the union of every source's and any source's `lockViewLocations:
  true` locks; `containerOrder` comes from the highest source that sets it. Each key fails open (a malformed one is left out with
  a warning; the server warns about camelCase keys, the web about snake_case ones); a locked
  value that can't be read (a lone surrogate, too deep, too large a structure, a getter, past
  the budget, or past the map's 500 entries) still locks its key, to its default (`locked_invalid` from the server); budgets
  (`PRODUCT_SETTINGS_MAX_CHARS`, `PRODUCT_LAYOUT_MAX_CHARS`, the per-value depth and node
  limits) agree between the server and the web, counted in UTF-16 units (a number counts a
  fixed 24, as the two languages print numbers differently). A failed `/v1/info` probe keeps
  the server's last-known settings and layout, kept per server under
  `omnigent:ui-product-config-server@<server identity>` (the host's `serverIdentity`, the origin
  in the standalone app; with no identity, nothing is kept), so a server change never reads
  another server's policy. The unkeyed entry of earlier builds is never read and goes once a
  server answers, so the first load after an upgrade has no last-known policy until the probe
  answers.
- Each mounted app has its own workbench (layout plan L8): an embed's `OmnigentApp` makes its
  own layout service, layout state and product layout policy
  (`workbench/workbenchScope.ts`), and its React tree reads and registers only into them (the
  standalone app's tree into its own), so two embeds on a page, or an embed beside the
  standalone app, don't share the side bar's open state, the active container, the activity
  bar's active item or the views a product hides (the user's settings JSON, view locations and
  hidden views included, is the window's). An embed's layout state is
  keyed `omnigent:layout-state@embed:<basename>`. The optional `workbenchId` prop is a stable id
  for the mount: it keys the state `omnigent:layout-state@embed:<basename>#<id>`, so embeds that
  share a basename, or have none, keep their layouts apart across reloads. A mount whose key a
  live mount already holds keeps its layout in memory for the page view only, with a console
  warning that it needs its own `workbenchId`; it never reads or overwrites the other mount's
  document. The product layout of each mount is its own: its `product.layout` over the build's
  `product.json` and the server's block (the standalone app's is the build's and the server's),
  so a mount's hidden parts, views and `lockViewLocations` apply to its own workbench only. The
  window's commands and keybindings, and the preferences read and written from events (panel
  widths, the list's view), reach the app last mounted or used (pointer, keys or focus inside
  it), and so do the window's product layout reads. Part sizes clamp to the embed's
  root (decision 14): the layout tokens are measured on the active mount's root, their `vw` and
  `vh` read as the root's width and height, and `autoHideBelow` reads the root's width. Still
  one per window: the primary side bar's dragged width (one module state), the product's
  settings (the configuration service keeps one settings document per origin, so the mounts'
  `product.settings` merge per key, the later mount's winning a key, and the build's and the
  server's sit below them), the extension host and its registries, and the phone/desktop
  breakpoint, which follows the window as the stylesheet's `md` does (layout plan L9). A product
  lock or default for a key no extension registers yet applies once it registers (its schema
  checks it then).
- The title bar (layout plan L7) is a part above the workbench (`[data-part="titlebar"]`,
  height `ui-titlebar-height`), off unless `window.titleBar.visible` (an Omnigent key: VS Code's
  custom title bar is always on), never on phones, and not yet in the macOS desktop app, whose
  own title strip holds the traffic lights (layout plan L9). Its regions `left`, `center` and
  `right` each draw the built-in items, then other extensions' `titleBar/*` menu entries
  (command buttons with the command's icon, or its title without one, gated by `when`, ordered
  by `group` as VS Code's menus are: `navigation` first, then `@order`; one per command and
  region: an entry whose `when` holds, then the command's own extension's; another extension's
  entry for a command never shows its own tooltip, and a command's owner is the longest loaded
  extension id it starts with, so `acme.tools` doesn't title or tooltip `acme.tools.admin.run`), then `window.createTitleBarItem` text items
  (their `priority` orders them among themselves only; ids are `<extension id>:<id>`, unique
  across the regions). An extension has at most 20 entries and 20 text items; each region clips
  and long titles truncate. The bar is a labeled region (not a `banner`, which a host page
  embedding the app has), each of its regions a labeled group. The built-in items are the built-in
  `omnigent.workbench` extension's `titleBar/*` entries, which name a host-drawn item
  (`builtInItem`, built-ins only, as `builtInView`): the brand (the theme's logo and app
  name) on the left, the command center (it opens ⌘K; `window.commandCenter`) in the middle,
  the layout controls (`workbench.layoutControl.enabled`) and the account (profile and Settings)
  on the right. With the floating sheet the main area's top gap under the bar is the
  `ui-sheet-gap-top-titlebar` token. A product's own items that need React (a workspace
  switcher) wait for the trusted tier's slots on the same region ids; on phones the bar's items
  are to fold into the chat header's menu (layout plan L9).
- The layout's read side (layout plan L10) is `window.layout`: `isPartVisible` and `getPartSize`
  take a `workbench.parts.*` id (the reserved panel and status bar are never on screen), and
  `sideBarLocation`, `activeViewContainer` (undefined while the side bar is hidden) and `width`
  (`phone` below the medium breakpoint, `band` in the side-by-side band, `desktop` above) are
  plain values. `onDidChangePartVisibility`, `onDidChangeActiveViewContainer` and
  `onDidChangeLayout` fire where their values differ; a drag reports at most once per 100 ms.
  There are no setters: an extension changes the layout through the layout commands. The
  reads and events follow the app the window's commands reach, as its context keys do, so an
  activation switch reports the values that differ. `sideBarLocation` is
  `workbench.sideBar.location` (a change of it is a layout change).
- `builtInView` has no VS Code equivalent: the sessions container's views are host
  React components (VS Code's own views are workbench code). The side bar's header
  row keeps its host-drawn search and collapse buttons; `viewContainer/title` entries
  are drawn before them.
- `TreeView.filter`, `notice`, `tag`, `messageSeverity`, `TreeItem.size` and
  the `filter` menu group, menu `tooltip` and `tone` have no VS Code
  equivalent: the classic Changes tab had a search field in its toolbar, a
  sort menu and hidden toggle beside it, a red error line, the asleep hints
  and the Asleep pill, which VS Code's tree view cannot express. VS Code's own
  tree filter is host-side; here the extension filters, so it can say "No
  changed files match".
- A submenu's button shows the toggled entry's title ("Sort: Filename"),
  where VS Code shows only an icon.
- `workspace.activeSessionId` and `workspaceState` follow the workspace on
  screen (a selected grid cell), which can differ from
  `sessions.activeSession`; VS Code has one workspace per window.
- The hidden-files toggle's warning tooltip no longer names the count ("3
  files in hidden directories"); command titles and tooltips are static, as
  in VS Code. The count is in the "N files hidden" line above the rows.
- `searchInput`, `TreeItem.line`, session resources, agent icons and
  statuses, `presentation: "graph"`, the badge's `label` and `tone`, and the
  sessions tree API have no VS Code equivalent: VS Code's Search view and its
  timeline-like views are built into the workbench, not drawn from an API.
  `findTextInFiles` returns one list instead of calling back per match (the
  route answers at once); `view.<id>.available` means the tab can be shown,
  and `view.<id>.visible`, as in VS Code, that it is on screen.
- The built-in extension is `omnigent.content-search` (manifest names are
  lowercase, as in VS Code), not `omnigent.contentSearch`.
- The Agents graph's cards show the routed model next to the cost, as the
  rows do; the classic graph showed only the cost. Its node labels are the
  rows' labels (the classic graph skipped the task part of a `tool:task`
  title). List or graph is kept for the window, where the classic panel
  reset to the list each time it mounted; collapsed rows stay collapsed per
  chat session for the page.
- Content search's "No matches" line uses the results list's small print only
  when there are rows; with none it is drawn at the message size. Its page is
  drawn while its tab is selected (the classic panel stayed mounted, hidden);
  the form's value and the results live in the host and the extension, so
  nothing is lost.
- The "Asleep" tag's tooltip is reworded ("Agent is asleep. Files are shown
  live from the host; send a message to wake it."), because the original
  used a dash this repository's text style avoids.
- The Tasks tab is a plan view, a host-drawn content kind VS Code has no
  equivalent for (its closest, a webview view, would not be plain data). The
  extension decides the words, the controls and the command of every
  action; the host draws them with the parts the workflow pages share
  (glyphs, strip, cards, graph), so the two never drift. The workflow runs
  below a plan stay a host-drawn list (`SessionDescendantRuns`, shared with
  the Workflow page, with its own paging and nesting), named by
  `runsOfWorkflow`, not a tree of the extension's.
- Its availability stays the core `shown` rule (workflows with journals, or
  the agent's own list), not a view `when` clause: AppShell's tab fallback,
  the phone's menu and the grid all read that rule.
- A hidden Tasks view keeps the last tasks it had and stops loading the
  journal; the classic panel stayed mounted with its query paused. On a
  workspace switch the extension's content waits ("Loading tasks") until
  the session on screen's tasks arrive.
- The phone drawer closes before any task's click scrolls the chat or a
  workflow starts (one `onLeave` for the surface), where the classic panel
  had one callback for each.

- The Files tab's location bar, its filter fields and their toggle, and
  the Open In menu are host-drawn (`location: true`, `filter.fields`,
  `omnigent.toggleFilterFields`, `omnigent.openIn`): VS Code's Explorer
  has no breadcrumb picker or name search over a remote host, and these
  controls need host data (the session's host, the viewer's permission,
  the session's reach, the local editors) an extension should not get.
- `findFiles` takes a name pattern and a folder, where VS Code's takes an
  include glob; `onDidChangeFiles` says only that listings may be stale,
  instead of a watcher's per-file events (the server sends no more).
  `readDirectory` returns entries with sizes and times instead of
  `[name, FileType]` pairs, so a tree needs no `stat` per row.
- Rows of the Files tab now name their workspace path (`src/app.ts` while
  browsing `src`, `/etc/hosts` outside the workspace), so their copy and
  download buttons act on the right file; the classic tree named them
  relative to the browsed folder. The file opened is the same.
- Expand state follows the host's per-view rule: a folder of changed
  files that appears later starts open (the classic tree opened only those
  present at the first load). A cleared search returns to the tree at
  once, not after the 300 ms pause.
- The search's "stopped early" note is drawn above the results (view
  messages are), where the classic list put it below.
- Messages that used a dash are reworded, as this repository's text style
  avoids it: "All files are hidden. Click the eye icon to reveal them.",
  "No files match "x". The search stopped early, so results may be
  incomplete." and "Search stopped early, so results may be incomplete."
- New: "Reveal in Files" in the file viewer's View settings menu, and the
  host tree's keyboard navigation and selection (`aria-selected`).

- The Pull Requests tab is a pull request view, a host-drawn content kind
  with no VS Code equivalent. The extension decides the bar, the link
  form, the list or the pull request shown, the words and every command;
  the host draws each pull request's details (its header, checks,
  reviewers, labels, merge dialog, description and comments with their
  composer, the diff with its review threads), as VS Code draws its diff
  editor when an extension opens one by command. The details are shared
  with the pull request page, which stays core, so the two never drift.
- The data API reports facts (statuses, live reads, stored copies) the
  host derives from its queries; a few strings come from the host because
  they need its formatting or provider copy: the offline hint with its
  absolute "Last sync time", the provider's label and link placeholder.
- The pull requests are read only while watched: a drawn view watches
  them (passively while hidden), so with the tab never opened nothing is
  read, as before. The commands act through the surface reading them, so
  they need the pull requests watched. A grid cell not in front draws its
  session's last content and does not poll, as for Tasks; the classic
  panel in such a cell polled on its own.
- The v2 sidebar's pull request list draws the view's `page` layout and
  opens rows itself (as `openSessionFromView` lets the workspace decide),
  instead of a second view.
- A just-linked pull request stays selected for two reads of the data
  while the list catches up; the classic panel got the same from React
  batching its cache writes with the selection.
- A provider's `matchUrl` must answer synchronously (the chat draws links
  as it renders); a promise counts as no match and is logged. The chat
  chip for github.com no longer matches a link with credentials in it.

## Later

- `item.command` on header items.
- Menus other than `view/title` (item context menus) and a settings UI (settings are the settings JSON, layout plan L1).
- The rest of the `when` grammar (`=~`, `in`, comparisons), multi-select and
  drag and drop in trees, and views in the v2 workspace sidebar (then the v2
  Files page could move onto the Files extension).
- An isolated host: one Worker per extension inside a sandboxed iframe, with the
  API proxied over `postMessage`. The plain-data API is designed for this. This
  is the real security boundary: the dev plugin's path guards only stop
  accidents, so untrusted extensions must wait for it (see
  [Security and trust model](#security-and-trust-model)).
- Host-enforced permissions per API namespace.
- Loading server-installed extensions in production builds (built-ins load
  there now; dev paths still do not).
- `engines.omnigent` enforcement against the running version.
- More activation events (`onView`, `onCommand`, `onSession...`).
- A cancellation token for Node commands, and crash-loop detection that
  disables an extension after a number of Node host crashes.
- Published typings (`@omnigent/types` or similar) instead of vendored copies.
- Migrating the V1 extension pages and navigation onto this system, and moving a
  built-in header item onto the header item registry to prove the seam.
- A design doc and staged upstream PRs.

## Running the tests

From `web/` (use `corepack pnpm exec` or `node_modules/.bin`):

```bash
# Unit and RTL tests for the host, API, header slot, dev plugin, Node entries,
# commands, progress, reconnect providers and store seam
corepack pnpm exec vitest run src/vscodeExtensions src/shell/ChatHeader.test.tsx \
  src/store/chatStore.test.ts src/lib/hostReconnectProviders.test.ts src/lib/hostProgress.test.ts \
  src/hooks/useSessionReconnect.test.ts src/components/HostBadge.test.tsx \
  src/viteDevProxyToken.test.ts src/shell/railViews.test.ts \
  src/lib/sessionWorkspaceState.test.ts src/shell/WorkspacePanel.test.tsx \
  src/shell/RevealInFileManager.test.tsx src/builtinExtensions \
  src/shell/useWorkspaceBridgeSource.test.tsx src/grid/GridSessionPane.test.tsx \
  src/shell/agentSessionGraph.test.ts src/shell/subagentPanelOpener.test.tsx \
  src/shell/AppShell.subagent-nav.test.tsx src/shell/workspaceTabs/WorkspaceTabsPanel.test.tsx
# Broader regression set
corepack pnpm exec vitest run src/shell src/grid src/components/AgentInfo src/vscodeExtensions \
  src/builtinExtensions src/lib src/index.css.test.ts
# Static checks
corepack pnpm exec prettier --check vite.config.ts vite.omnigentExtensions.ts \
  vite.omnigentNodeExtensions.ts vite.omnigentNodeHost.mjs vite.devProxyToken.ts \
  src/vscodeExtensions src/lib/hostReconnectProviders.ts src/lib/hostProgress.ts \
  src/hooks/useSessionReconnect.ts \
  src/components/HostBadge.tsx src/pages/ChatPage.tsx src/shell/ChatHeader.tsx src/main.tsx \
  src/store/chatStore.ts src/store/conversationState.ts
corepack pnpm exec oxlint --deny-warnings --report-unused-disable-directives .
# A production build carries the host, the API and the built-ins, and no dev
# loader, Node host, endpoint or token code
corepack pnpm exec vite build --outDir /tmp/omnigent-build-check && \
  ! grep -rlE "x-omnigent-extension-token|__omnigent/extensions|omnigent/node|virtual:omnigent-dev-extensions|dev-path extension" /tmp/omnigent-build-check && \
  for s in "There is no data provider registered" "omnigent.refreshChangedFiles" \
    "invalid when clause" "omnigent.changes.view" "omnigent.content-search.view" \
    "omnigent.agents.view" "omnigent.openSubagent" "omnigent.tasks.view" \
    "omnigent.tasks.runTaskAction" "picker:workflow" "omnigent.files.view" \
    "omnigent.revealInFiles" "omnigent.toggleFilterFields" "omnigent.pull-requests.view" \
    "omnigent.pullRequests.link" "omnigent.pull-requests.reveal"; do grep -rlqF "$s" /tmp/omnigent-build-check || exit 1; done
corepack pnpm exec tsc -b   # app and node (vite config) projects
```

What the suites cover:

- `base.test.ts`: `Disposable`, `Disposable.from`, `EventEmitter` (thisArgs,
  disposables array, throwing and rejecting listeners, changes while firing,
  dispose).
- `sessionHeaderItems.test.ts`: item lifecycle, text and tooltip updates, length
  bounds, ordering by alignment and priority, generated and duplicate ids.
- `host.test.ts`: activation and deactivation, subscriptions disposed, API
  registered before import, activation error isolation, separate load and
  `activate` timeouts (a slow load within its budget still activates), no second activation of an id while its timed-out
  activation or its deactivate is pending nor afterwards in the same page,
  `dispose()` cancelling a pending activation and cleaning up its late finish, an
  inert API after a late cleanup (fake timers), no listener call once disposed
  mid-delivery, no header item registered once disposed, activation events,
  listener error isolation, cleanup of undisposed resources, API export names in
  sync with the dev plugin.
- `sessionsService.test.ts`: active session and usage events from the real chat
  store, including the SSE `session_usage` handler, hidden cost, coalescing and
  session switches.
- `devPlugin.test.ts`: manifest validation (missing fields, bad engines, missing
  or escaping entry, a symlinked entry, bad JSON, duplicates, unknown activation
  events) and a real Vite dev server: the narrowed `fs.allow`, refusal of a
  symlinked file and of an import through it, `node_modules` not served, a real
  `node_modules` package re-exporting an outside file not pre-bundled into
  `/.vite/deps`, relative imports into `node_modules` refused, `/@fs/` and
  `/@id/` imports checked, a root-relative `/@x/../...?raw` import refused,
  Vite's client ids allowed, workers built with `?worker` and
  `new Worker(new URL(...))` served with Vite's env module, the optimizer guard, allow-list refresh on change, the JSON
  endpoint, the virtual module, the per-extension `omnigent` module, rescans on
  manifest add, change and unlink, and nested folders.
- `devPluginNode.test.ts`: `main` validation; a real dev server with Node
  entries in the child process: Node command ids and the token in the virtual
  module, a failing entry not affecting others, JSON arguments and results,
  NDJSON progress then result, error propagation, only the named extension's
  commands, refusal of a missing or wrong token, other Origins (site, port,
  scheme), no Origin, other Hosts, other methods, content types, bad JSON and
  bodies over the cap; calls failing when the host process stops, and a
  restart; and a production build with no token, endpoint or Node command ids.
- `commands.test.ts`, `nodeCommands.test.ts`: register, dispose, duplicates
  (page and Node), JSON copies, routing to Node, unknown commands, handler
  errors; the NDJSON client with chunk-split lines, progress, results, errors,
  refused requests and a stream without a result.
- `progress.test.ts`, `api.test.ts`, `hostProgress.test.ts`: `withProgress`
  success and failure, messages, the sonner toasts; the host location (inline
  steps, no notification, a failure ending it, a bad host id); the API's
  commands, Node progress joining the open progress or getting its own,
  reconnect providers (plain frozen host, steps to the host's progress, Node
  steps joining, a rejection passed on without a toast, a second click joining
  with the progress so far, unregistering); the location store (newest open
  progress, failure owners, stable snapshots).
- `hostReconnectProviders.test.ts`, `useSessionReconnect.test.ts`,
  `HostBadge.test.tsx`: provider order, sync and async answers, throwing,
  rejecting, slow and non-Promise thenable answers, warm-up; the built-in wake
  first and unchanged (the existing wake tests pass as they were), fallback to
  the dialog and to the desktop reconnect, ignored repeat clicks, a late
  answer after a session switch, a failing `reconnect`; the menu warming
  providers for an offline host only, the item label unchanged. Inline
  progress: steps in the menu and beside the trigger, the menu kept open,
  step updates, a joined second click, a rejection shown inline with its hint
  in a tooltip and retried, "Waiting for host..." with 2-second polls until
  online (then nothing inline and no Reconnect host), the 90-second "Host
  didn't come online", cleanup on a session switch or unmount, the wake's
  steps inline, and no toast. The inline retry reachable by role right after
  Escape closes the menu (with the menu still mounted for its exit
  animation), one live region announcing steps and the failure, a grid
  cell's badge with no failure and only its dot spinning, a failure cleared
  once the host is online, the API showing a running reconnect at its host
  until it settles, and the "Reconnecting..." placeholder.
- `viteDevProxyToken.test.ts`: the async token cache of the dev proxy.
- `railViews.test.ts`: tab ids (`ext:` accepted, malformed dropped), registry
  order, updates, duplicates, loading state; built-in descriptors unchanged,
  an extension view's label, icon, digit and badge; the `extension` scope.
- `sessionWorkspaceState.test.ts`: an `ext:` tab restored; mementos per
  session and extension, the caps, dropping malformed stored buckets.
- `WorkspacePanel.test.tsx`: extension tabs after the built-ins in registry
  order with the next digits, selection, the page and badge, a restored tab
  waiting for its view, built-in tabs unchanged without views.
- `when.test.ts`: the `when` grammar and precedence, refused clauses, context
  keys, and `contributes` parsing with its warnings.
- `treeViews.test.tsx`: view/title actions by `when` and context keys, toggles
  with `aria-pressed`, a failing action's error; the tree host rendering
  provider rows as the Changes list and as the Files tree, decorations, a click
  running the row's command, expand state per session, reloads on
  `onDidChangeTreeData`, message, title, badge, the no-provider state,
  ownership checks, a failing provider, and item sanitizing.
- `workspaceApi.test.ts`: `workspaceState` per session, caps and rejections,
  passed to `activate`; changed-files snapshots and events, through the API
  and after deactivation; the built-in commands; contributed views registered
  before activation and the tree view through the host.
- `builtinExtensions.test.ts`: one registry entry per folder, valid manifests
  and contributions without warnings, the API boundary of built-in sources, a
  bad manifest left out and logged, views registered synchronously before
  activation settles, a failed built-in's error state and log.
- `omnigent.changes/changesModel.test.ts`: the pure logic: sort orders equal
  to core's (`changedFilesOrder.ts`, used by the file viewer's prev/next),
  repository groups, the folder tree, filtering, hidden files, diffstats,
  tree items and every message of the classic list.
- `omnigent.changes/changesView.test.tsx` and `changesView.virtual.test.tsx`:
  the tab through the real host and rail view: chrome, close button, badge,
  Refresh (spinning while it runs), loading, agent asleep, never started,
  errors, sandbox states, the Asleep tag, the retry when a failed list comes
  on screen, size, status and actions, diffstats, copy, open (deleted
  files too), repository groups, search per session, sort, hidden files,
  list and tree per session, no stale rows from another session, scroll
  restore, and windowing with the real virtualizer.
- `omnigent.content-search/contentSearchView.test.tsx` (the classic
  ContentSearchPanel tests, ported) and `searchModel.test.ts`: submit only,
  the filter fields, options sent as typed, highlights, opening a match at
  its position, per-session forms and results, an in-flight search across
  switches, errors hidden while retrying, runner warnings, invalid answers,
  whole words, the length and boundary refusals, grouping by file; the
  messages and items of the model.
- `omnigent.agents/agentsView.test.tsx`, `agentsGraph.test.tsx` and
  `agentsModel.test.ts` (the classic SubagentsPanel and SubagentsGraphView
  tests, ported): costs, the main row's name, product name, preview and
  kind, loading and failure, rows and links, opening through the workspace,
  modified clicks, labels for every kind of sub-agent, harness and role
  icons, no polling, highlights, every status tile, dimming, search params,
  nesting, connectors, guides, collapsing, the depth cap, routed models, the
  badge, live lists and the workspace on screen; List / Graph view, graph
  cards and clicks; icons, cost formats equal to core's, items and badge.
- `agentSessionGraph.test.ts`: the status and label a child session gets
  through the API, the shared dot palette, the root status, and the graph
  layout (`computeSubtreeWidths`, `layoutTree`, `treeFromRows`).
- `omnigent.tasks/tasksView.test.tsx` (the classic TasksPanel tests, all
  ported) and `tasksModel.test.ts`: the empty state and Run a workflow, the
  agent's own list and the plan, steps and states, ready tasks and arcs, the
  workflow chip, the runs below, cards, Can't start, ⋯ menus on rows, cards
  and the graph, jumping and highlighting, showing in the chat on a route
  or the grid, Save as workflow, Run, Continue, Retry and Stop, the
  question override, Stop, Stopping… and Continue, complete plans, the
  heading, the graph overlay, elapsed and end times, background work,
  waiting for you, prompts, paused labels, workers and side chats,
  restarts, history, Markdown goals; the content, controls and commands
  of the model. `tasksApi.test.ts`: the tasks snapshot (frozen, coalesced,
  following the surface in front), watching, the task commands and their
  refusals, plan views (ownership, checked content, visibility, commands
  with arguments, teardown) and the content checks.
- `omnigent.files/filesView.test.tsx` (the classic FilesPanel and FolderTree
  tests, ported) and `filesModel.test.ts`: the header (folder name, copy,
  Refresh, Close, the Asleep tag), the toolbar order and its toggles, sort,
  the include and exclude fields, Refresh reloading open folders, loading,
  environment failures, empty and all-hidden, runner offline (asleep or
  not started), no files, other failures, sandbox states and a cached
  listing, folder order by name, time, size and type, hidden files, lazy
  folders with Loading, errors and all-hidden lines, a restored deep
  expansion, sizes and download, the shared status column and trailing
  slot, folder affordances, label tokens, the collapse animation,
  indentation, opening files, expand state per session, scroll restore,
  keyboard navigation, the change overlay (created, deleted, folder
  colors, in a browsed subfolder, reload on a files change), search (the
  pause, flat results, Searching, no stale results, no match, stopped
  early, hidden matches, failures, clearing, globs, revealing a folder
  result, per session), and browsing (plain label, unconfined picker,
  collaborators, up and back, absolute files and copy, double-click,
  search in the folder, per session across remounts, `revealInFiles` for
  folders and files, a refused folder); the model's order (equal to
  core's), locations, tree, overlay, statuses, results and items.
  `filesApi.test.ts`: `rootPath`, listings and their path forms, refused
  paths, error codes, `findFiles` and its cancellation, `onDidChangeFiles`,
  `omnigent.refreshFiles`, the bridge's command runner, `reveal` (requests
  per session, listeners, `getParent` and ids required), selection, the
  location and its picks, filter fields per session, `setFilter`, the host
  menu entries, malformed fields, and long labels.
  `RevealInFileManager.test.tsx` checks the Files rows' "Show in Finder"
  with workspace paths.
- `keybindings.test.ts`, `searchViewsApi.test.ts`, `sessionTreeApi.test.ts`,
  `treeItemKinds.test.ts`: chords and the keybinding service; search inputs
  per session, accepting, validation, presentation, badges, view progress,
  `findTextInFiles` (requests, whole words, refusals, cancellation),
  `CancellationTokenSource`, `<view>.focus` and `view.<id>.available`, the
  session commands; the session tree (root, lists, details, loading,
  failures, costs, shared cache observers); the new tree item fields.
- `subagentPanelOpener.test.tsx`: `openSessionFromView`, the decision the
  classic rows made (setting, phone, opener refusal).
- `useWorkspaceBridgeSource.test.tsx`: what a workspace surface publishes
  (loading before the environment, its failure, offline vs never started,
  sandbox states and a cached list, served from host, disabled), and actions
  going to the surface in front.
- `GridSessionPane.test.tsx`: the selected cell's workspace in front, and a
  saved `ext:` tab without its view falling back.
- `omnigent.pull-requests/pullRequestsView.test.tsx` (the classic
  PullRequestPanel tests, all ported, run through the real host with the
  surface's publisher; three settle a mocked mutation or the publisher's
  coalescing explicitly, one asserts the Comments tab instead of the
  removed view cache key) and `pullRequestsModel.test.ts`: the selection
  following the data, a just-linked one, review comments, labels, every
  row status, merging, unlinking and opening, and the content of each
  state. The changes tab, details, labels, merge, reviewers, file section,
  review threads and `useSessionPullRequests` tests stay as they were
  (their components are the host's). `pullRequestsApi.test.ts`: the data
  as frozen copies following the surface in front, watches with focus,
  list and passive ones, the commands and their refusals, the view
  content checks, per-session content, visibility, and extension git host
  providers. `gitHostProviders.test.ts`: the GitHub provider, the order,
  unregistering and refusals; `pullRequestReference.test.ts` and
  `ChatMarkdown.fileLinks.test.tsx` cover a provider's links.
  `AppShell.pullRequestTabVisibility.test.tsx`, `GridSessionPane.test.tsx`
  and `WorkspacePlaceView.test.tsx` check the reveal command, the drawer,
  the boundary and the sidebar page.
- `ChatHeader.test.tsx`: items render immediately left of `agent-info-trigger` in
  order, update live, show the tooltip, stay out without a session or while
  pending, and leave the DOM unchanged when no item is visible.

The `dev` extension's own tests and type check, from its folder:

```bash
node --test 'test/*.test.js'
<web>/node_modules/.bin/tsc -p tsconfig.json
```

## Verify loop (browser)

The `dev` extension ships `verify/verify.sh`, a single command that drives the
system Chrome through Playwright for Python (installed by `uv` from the package
proxy) and prints one `PASS`/`FAIL` line per check plus a summary. It exits
non-zero on any failure and saves screenshots to `/tmp/omni-ext-verify/`.

```bash
OMNI_UI_REPO=<omnigent checkout> ./verify/verify.sh            # mocked + prod
./verify/verify.sh mocked | prod | live                         # one mode
```

- `mocked`: starts the checkout's dev server (port 5181) against an in-process
  mock backend that serves just enough of `/v1` for a session page plus a
  pushable SSE stream. Checks the dev plugin endpoint, `$1.23` on a priced
  session, placement immediately left of the info button, the tooltip, live SSE
  `session.usage` updates (`$4.56`, `<$0.01`), a client-side switch to an
  unpriced session (dash), hidden cost removing the item, a priced update
  restoring it, switching back, no item without a session, no extension errors,
  and that the mock received no unexpected non-GET request.
  - Reconnect host, with a fake machine CLI first on the dev server's `PATH`
    (its argv logged to a file): on a session bound to an offline host named
    like one of the fake machines, the menu has "Reconnect host" and opening
    it fetches the list; clicking it keeps the menu open with a spinner and
    each step in place of the item, and beside the trigger. A first start that
    fails on sign-in shows "Reconnect failed" inline with the hint in its
    tooltip; the inline Reconnect retries, shows "Waiting for host...", and
    the mock reports the host online a few seconds after the fake's SSH step,
    so the badge goes online and Reconnect host is gone. No toast shows, and
    the fake ran resume, then the start command over SSH twice, with the exact
    argv. A host that is not one of the machines opens the existing reconnect
    dialog, and a resumable managed host still sends the server wake
    (`retry_session`, captured by the mock), with its steps inline.
  - The built-in Changes tab, on mocked changed files, directory listings and
    file contents: the tab opens with the flat list and its badge; title bar,
    search field, Sort and hidden toggle; rows read as the classic list did
    (names, subtitles, `+N −M`, A/M/D, order, even rows; with
    `OMNI_VERIFY_CLASSIC_LIST_PNG` set to a screenshot of the classic list,
    `list-side-by-side.png`); search; "View as Tree" shows folders, whose rows
    match the classic Files tree's (indent, icon and label position, height,
    color, font, status; `tree-side-by-side.png`); folders collapse and
    expand; each session keeps its own mode; tab and mode survive a reload;
    an SSE `session.changed_files.invalidated` adds a row; a click opens the
    file viewer; back to the list, and the Files tab works.
    `--only-changes` runs just these.
  - The built-in Content search and Agents tabs, on mocked file contents, a
    session tree (a working researcher, a finished explorer with a
    grandchild waiting on the user) and agent costs: ⌘⇧F selects Content
    search and focuses its field; a search shows the count, the files and
    the marked matches; a match opens its file. Agents shows the badge
    ("Agents 1/3"), the rows at their depths, the status tiles, costs and
    previews, the graph with every agent, and a click opens a sub-agent.
    With `--classic-repo <checkout before the migration>`, the same steps run
    on that checkout's dev server (port + 2) against the same mock, every
    reading must equal the classic tab's, and `--side-by-side-prefix` names
    the side-by-side screenshots (`search-results`, `agents-list`,
    `agents-graph`). The same run opens the Tasks tab on a mocked plan
    (done, stopped, failed and blocked tasks): the tab, header, rows, a
    segment's card with its dependency arcs, a history with its Markdown
    goal, the graph's nodes, and a row's click asking the chat for its
    marker; against the classic checkout every reading must be the same,
    and the side-by-side screenshots are `tasks`, `card`, `history` and
    `graph`. `prod` and `live` open the Tasks tab too. `--only-tabs` runs
    just these.
  - The built-in Files tab, on a mocked workspace (the changed files plus a
    dotfile and a large file on disk, a file search route): the root with
    the deleted file overlaid, two lazy folders opened, the rows' order,
    letters, indentation, heights and colors, Sort by size, the hidden
    toggle, a search, browsing into a folder and back, and opening a file;
    with `--classic-repo` every reading must equal the classic tab's, and
    the side-by-side screenshots are `root`, `tree`, `search` and
    `browse`. The built-in also reveals a changed file opened from the
    Changes tab through the viewer's "Reveal in Files". `prod` and `live`
    open the Files tab and a folder in it (reads only). `--only-files` runs
    just these.
  - The built-in Pull Requests tab, on a mocked session with two stored
    pull requests (an open one with checks, reviewers, labels, a comment,
    a diff and a review thread; a merged one) and an offline session: the
    list and its statuses, linking a third (the POST reaches the mock
    only) and unlinking it (the DELETE likewise), the details with the
    checks, reviewers and labels, the merge dialog with the repository's
    methods (closed, never confirmed), Comments with its composer, Changes
    with the diff and the thread, the offline rows and the stored copy,
    and no badge; with `--classic-repo` every reading must equal the
    classic tab's, and the side-by-side screenshots are `list`,
    `details`, `merge`, `changes` and `offline`. `prod` and `live` open
    the tab, a pull request and its Changes (reads only). `--only-prs`
    runs just these.
- `prod`: starts the dev server (port 5182) against the real backend with CLI
  profile auth, aborts every non-GET request from the page, and checks a real
  session shows a `$` value left of the info button (`prod.png`).
- `live`: the same smoke check against an already running UI (`live.png`), by
  default the omni-ui server on `127.0.0.1:$OMNI_UI_PORT` (30000 when unset;
  `--live-url` overrides it). `prod` and `live` also open the built-in Changes
  tab as list and tree (reads only).
- `--screens`, `--token-dump`, `--embed` and `--compare DIR`: the theming
  harness (see [theming_plan.md](theming_plan.md)), a screen matrix and a dump
  of every CSS custom property on the theme roots, on the mock backend, compared
  against the baselines kept in the dev extension.
- Screenshots go to `$OMNI_EXT_VERIFY_DIR` (default `/tmp/omni-ext-verify/`).
- Every run also checks that the extension's vendored `omnigent.d.ts` matches this
  checkout's copy, and that the ports it used are free afterwards.

The loop for a change: edit, run the targeted vitest files and the extension's
`node --test`, run the static checks, then `verify.sh mocked prod` until every
line passes.
