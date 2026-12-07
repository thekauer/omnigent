# Menus plan: every menu and action surface contributable (Stage 3)

Accepted 2026-11-30, all 20 recommended options (a). Stage 1 (theming) is
[theming_plan.md](theming_plan.md), Stage 2 (layout) is [layout_plan.md](layout_plan.md); the
extension API is
[vscode_style_extensions.md](vscode_style_extensions.md); stable selectors are
[theme_hooks.md](theme_hooks.md).

## Stock parity

Stock Omnigent (no extension, no product file) looks and behaves as upstream's merge base. The
opt-ins, all off by default and set by a product or an extension's `configurationDefaults`:
`breakpoints: "root"` (mount or `product.layout`), `omnigent.workbench.persistViewState`,
`workbench.settings.showSettingsJsonEntry`, `workbench.activityBar.location` (the layout palette
rows), `omnigent.changes.showViewMode`, `omnigent.reconnect.inlineProgress`,
`omnigent.window.lockOverscrollNavigation`, `omnigent.tree.arrowKeyNavigation`, and the host's
`connectHostCommand`. See [Stock parity](vscode_style_extensions.md#stock-parity) for what each
turns on, and the harness check that holds it (`verify.sh --stock`).

## Status

The durable state to resume from. Update it in the same commit that lands each milestone.

| # | State | Notes |
|---|---|---|
| Plan | Accepted | 2026-11-30, all 20 recommended options (a) of the decisions at the end of this doc. |
| MN0 | Done | Harness (my-extensions `d6754ea`, `4756d2d`): `verify/menus.py` (`--only-menus`) opens each inventory menu on the mock backend into `menus.json` (`menus/<name>`), and the fixture `acme.menus-fixture`'s menus (`fixture/<name>`); the screens add `menu-session-row-context`, `menu-session-header`, `menu-project-row-dropdown`, `menu-message-hover`, `menu-code-block`, `menu-account` (default light and dark), dumped like `layout.json`. Two runs: 0 px, identical dumps. Left out: the workspace tabs' and their Files tree's menus (only under `workspace_sidebar_v2`), the pane strip (no page draws it), the Files tab's row menu (Reveal, desktop only); their milestones add them. |
| MN1 | Done | `web/src/menus/` (`menuItems.ts`, `menuRegistry.ts`, `plainText.ts`), the four menus on it, `setContext` ownership (rule 9, also closing the layout validation's host-key overwrite and delete). 0 px, `layout.json` and the menus dump identical; the fixture's view title now draws its `navigation@<order>` entries. Decisions taken: VS Code's sort (`@order`, then title, then registration), so built-in manifests pin today's order with `@order` and third-party entries without `@order` sort by title; an entry whose `when` holds beats an inactive owner's (drawn in the owner's words, no tone of its own), as the layout stage's validated test requires; the confusables table is a hand-kept subset, not TR39. |
| MN2 | Done | `menus/MenuView.tsx` (one body for both Radix primitives, separators between groups, toggles, disabled rows, key labels, provenance, `alt` while Alt is held from one window listener), the "..." overflow on `view/title` and `viewContainer/title` (the groups past `navigation`/`filter`), `menus/menuRunner.ts` (an entry resolved again at the click: gone, disabled or without its `alt` runs nothing; menu args as a frozen JSON copy), `menus/keybindingLabels.ts` (the app shortcut, else the first contributed binding whose `when` holds under the window's keys and that the key would dispatch to; `aria-keyshortcuts` in ARIA's names), a third party's inline buttons capped at 2 per toolbar and per title bar region (the layout validation's title bar test now expects 2, not 20), provenance from a sanitized display name (one reading as the host's shows the id). Hooks in `theme_hooks.md`. 0 px; `menus/*` identical apart from added `data-menu-item` hooks; `fixture/*` baselines updated for the new "..." menus. `alt` is checked at the click here; `enablement` everywhere in MN4. |
| MN3 | Done | Settings JSON only (decisions 7 and 20 changed, user 2026-11-30), no UI: `workbench.menus.customizations` (`omnigent.workbench`, `defaultOverridable`) in `menus/menuCustomizations.ts`: per menu (registered menus and submenus) `hidden` ids or `*` patterns and `order` `group@order`; the schema default and every `configurationDefaults` merged (a third party's naming only its own entries), then the product's default (`product.settings`), then the user's value, a menu's `hidden` there replacing the earlier layers' for that menu; under a product lock of the key only the product's value (an unreadable lock: none of the user's or extensions'), a product value malformed for a menu hiding all of it. Applied in the registry (so view and container title bars, `titleBar/*` and navigation entries of extensions, and the runner), plus the title bar's built-in items (`builtInItem:<kind>`) and the side bar navigation's built-in rows (hidden only: they keep their order). `menus/menuCustomizationsSchema.ts`: completion of menu ids and each menu's ids, hovers, problems (unknown menu, an id or pattern naming nothing, malformed `group@order`, ordering a built-in navigation row). 0 px; `menus/*` and `fixture/*` dumps identical. |
| MN4 | Done | `menus/paletteContributions.ts`, `menus/useContributedPaletteCommands.ts`: every command a third party declares and registered gets a row in both palettes under "Extensions" (`Category: Title`, its icon, its key), unless its owner's `commandPalette` entries don't hold (`"when": "false"`), the settings hide it (`workbench.menus.customizations` under `commandPalette`, completing every extension command) or it declares `"omnigent.requiresArgs": true`; greyed ("Not available now") while its `enablement` doesn't hold; re-read at accept and run after the palette closed, for the command's owner. Built-in commands keep the palette's own rows. `enablement` is now enforced at run time by menu entries, title bar buttons, navigation rows, view links and keybindings (a disabled command's key passes on); `commands.executeCommand` still runs it, as VS Code. 0 px (`light-omni/settings-json` 65 px inside its masks once, 0 px rerun); menus dumps identical. Validation 1 next. |
| Validation 1 fixes | Done | The MN0-MN4 validation fixes (`web/src/menus/`, `vscodeExtensions/`, `shell/`): palette look-alike labels from the built-in rows the palette lists (both palettes, each refusal logged once); order rules kept per owner, so one extension's rule never blocks another's for an entry; the all-menus hide applies to every menu; malformed product order rules warned; confusables for Armenian, Lisu, Devanagari and Greek letters (single-script look-alikes); the host-drawn titles refused; toast titles capped; built-in shortcut labels only for registered built-in commands; tests for each. Decisions held back or flagged are in "Validation 1 rules" below. |
| Step A | Done | Navigation in the menus key only: `workbench.view.hidden` is for views, and its navigation ids move into `sidebar/navigation.hidden` once the product config has settled (the server's answer or its failed probe) and the built-in extensions have started, in one comment-keeping path write (`ConfigurationService.updateUserPaths`), carrying every default hide over (`workbench/layoutSettings.ts`). Built-in navigation rows take `order` too (no customization: the manifest order, as before). Recovery items: `omnigent.openSettings` (Settings) and `workbench.action.showCommands` (the Command Palette) are real built-in commands per mount (now `workbench/shellCommands.ts`, `workbench/mountRequests.ts`); `omnigent.openSettings` drew in `titleBar/right` only while a product's menu value failed closed (`omnigent.menus.recovery`; absent in stock), removed on 2026-12-04 by the user's decision (the commands stay). Order precedence: the user's value over the product's default over `configurationDefaults`; a trusted rule over an extension's own; another extension's never applies. The side bar's contributed row re-checks its entry with the keys it was drawn with. No shortcut label is restored (stock looks unchanged). Tests: migration gating, carried defaults, comments, title bar recovery through the real manifest, navigation click gate, order pairs. |
| MN5 | Done | Sessions and projects as contributions of the built-in extensions `omnigent.sessions` (`session/context` for the sidebar row's right-click and "...", the chat header's session menu and the kanban card, `omnigent.sessionMenu` = `sidebar` / `header` / `kanban`) and `omnigent.projects` (`project/context` for the project row, `conversations/section/title` for the Projects header's "..." and New project button, `omnigent.conversationSection` = `projects`), with `session/new` (the Sessions "+", a plain link while empty). Built-in commands take args and validate them (frozen copies, string ids): `omnigent.session.<action>` and `omnigent.project.<action>`, and the section commands; a mounted surface decides, newest first, falling through to the older ones that offer the action, then the app shell's command host runs it for a cached session or project (queued per request, each settled once, StrictMode-safe). Destructive commands open the host's confirmation whoever calls. `builtInSubmenu` `openInGrid` and `projectMove` (renamed from the project's Move kind); the ⌘K mirror agrees with the menus. Decisions: surface-only commands are `rename`, `showAgentInfo`, `moveUp`, `moveDown` (the host refuses them; a cached project refuses `rename`); `omnigent.project.custom` is `true` for a first-class project (has an id) and `false` for a label-only folder (no id, no args); the Sessions header has no `conversations/section/title` entries yet (only Projects); third-party section entries all go in "..." (none inline); the host's pin skips the row's pin-saving gate; the mute write runs lazily (`setConversationMuted`) so a long list adds no mutation observer per row; the header's Chat / Terminal / Files / Agents / Shells / Logs labels are refused to third parties; with no extension runtime the built-in items draw only with no product lock on `workbench.menus.customizations` (under a lock only the recovery entries, until their removal on 2026-12-04; since then none). Held back for the user: the split button for a contributed `session/new` entry (the "+" draws the plain link whatever is contributed, marked `data-contributed-entries`); a Sessions-header `conversations/section/title` surface. Known, deferred to MN6: command surfaces are window-global, so with two embeds one embed's command can act on the other's newest surface for the same session. The e2e sources under `tests/e2e_ui/sessions/` are unchanged. Vitest covers the "Open in grid" submenu (`sessionMenuLists.test.tsx`). Open items, not yet characterized in vitest: the label-only folder's right-click list (a probe did not render the folder), the mobile sidebar and header project picker, and the contextBundle right-click family (covered by the harness dumps only). |
| MN6 | Done | `product.menus` (`hidden`, `closed`, `hiddenCommands`, `replace`, `order`, `contributions`, `lock`) from the embed prop, `web/product.json` and the server's `product.menus` on `/v1/info` (`omnigent/server/server_config.py`, `openapi.json`), merged per key and per mount, fail closed (table in "Product control"). Layering: entry < `configurationDefaults` < product order and defaults < user setting < product `hidden`, `hiddenCommands`, `replace`, `lock`. Built-in palette rows, ⌘K rows and shortcuts honor `hiddenCommands` and `replace` (`builtIn` on the row, `menus/builtInRows.ts`); a replacement keeps the row's place, its title and icon come from the replacement, chains and unregistered targets close the item, and a third-party replacement must pass the menu's `contributions` (sidebar included). Palette rows, title bar buttons, view title actions and side bar navigation resolve and run in the mount that drew them (rule 13). Built-in navigation rows honor the product lock on the user's hides. Tests: vitest for parsing, merge, budgets, the registry, the gate and two mounts (`productMenus.test.ts`, `menuRegistryProduct.test.ts`, `embed.test.tsx`, `TitleBar.mounts.test.tsx`, `Sidebar.test.tsx`); pytest `test_server_config.py`, `test_openapi_drift.py`, `test_app.py`. Harness `--only-menus` (my-extensions `dev/verify/menus.py`): a product hides Share in the session menus and ⌘K, Fork is replaced in place in the row and header menus, a lock on `session/context` keeps the user's hide out, `contributions` denies the fixture in `view/title`, and two embeds with two policies differ. The existing screens 0 px, except `light-omni/settings-json` and `dark-omni/settings-json` (a few pixels outside the masks, identical on the pre-MN6 base: pre-existing, not MN6). Stock against upstream `8761ccdae8`: 0 px and identical accessibility snapshots on every screen both captured; 30 captures of the layout and settings screens timed out on the upstream checkout (they need fork features), so the screens baselines cover those. No new visible UI. Open: a container's `viewContainer/title` actions are still the active mount's; a command run from a non-active mount is gated by the active mount, except the rail view and title bar runs, which activate their mount first. Held back: none. |
| MN7 | Done | Chat menus as contributions. `omnigent.chat` (`builtinExtensions/omnigent.chat/`) holds `chat/message/title` (the message hover toolbar: user, assistant and the error notice's Retry), `chat/codeBlock/title` (the code block strip: Wrap, Open in a new shell, Copy) and `chat/selection` (the selection popup: Reply, Ask in side chat). `omnigent.sessions` holds `chat/title`'s items (the desktop cluster and the phone menu's fold), with the host's own controls as `builtInItem`s. Built-ins keep their stock order (`@order`; `chat/title` order is fixed by its slots). Commands `omnigent.chat.*` take args (frozen copies), checked against the offer and the mount, and run only for the mount, session, message, code or text they were offered for (rule 13). Decisions: the host's `hostLabels` refuse a third party's look-alike title in each chat menu; the product's `hidden`, `hiddenCommands`, `replace`, `lock` and `contributions` apply per mount (`useMountProductMenus`). Held back: `chat/message/context` (not registered: there is no message right-click menu); the error notice's Fork stays body-drawn (not a toolbar); Streamdown's own code block Download stays in its header (not in the strip); code blocks outside messages take no third-party entries; the project tag is not a `chat/title` entry; the phone session menu's header command. Open items: (1) the registry-version subscription: chat surfaces subscribe to the registry version while they draw, so a late contribution appears. The harness found a surface that did not follow late contributions; fixed in `f34a808ed4` (`codeBlockStripLive.test.tsx`); no further gap known. (2) The fixture's icons that the icon set lacks fall back to a default and vite warns (fixture only, my-extensions `dev/verify/fixtures/menus-fixture`). Harness: `--only-menus` 117/117 twice (fixture baselines additive: `menus.json` +556 lines, 0 deleted; the fixture entries prove args reach the command on `chat/title` desktop and phone, `chat/message/title`, `chat/codeBlock/title` and `chat/selection`); `--screens --token-dump --embed --compare` 812/815 (`dark-omni/settings-json` 127 px and `light-omni/settings-json` 91 px, as on the MN6 base; `light-omni/diff-block` 6 px, a known flake); `--only-layout` and `--only-palette` real checks pass; `--only-themes` 87/87; `--stock` 125/125 (30 upstream capture timeouts, not compared, as in MN6). Vitest green on the head; tsc, oxlint, tokens, vite, build:embed and the SDK typings check pass. Screenshots: `~/omni-menus-MN7-fixture-{chat-title,chat-title-phone,message-hover,code-block,selection}.png`. |
| MN8 | Done | Composer menus as contributions. `chat/input` (the composer toolbar: the "+" control as the built-in `builtInItem` `addMenu`, third-party buttons inline, two at most) and `chat/input/add` (the "+" menu: Attach, Side chat, Run a workflow, Goal, Plan, Work in a project) in `omnigent.chat`, with the availability of `composerAddActions.ts` as `enablement` and `when` through the composer's context keys. The commands `omnigent.chat.*` take `{ sessionId? }`, run the action the mounted composer offers for that session (a new chat uses the `:new` key, which no session id can equal), and refuse with the menu's reason while the "+" control or the action is busy. Decisions: offers are per mount and session (rule 13); the composer's rendered labels are the `hostLabels` of both menus, so a third party's look-alike "Add" beside the "+" is refused; extensions may run the composer commands, as they run the session commands (VS Code style), and products hide them with `hiddenCommands`; a separator precedes the third-party entries; the product's `hidden`, `replace`, `lock` and `contributions` apply per mount. The ⌘K rows of the composer's actions drop a command the product hides and run the rest through the command registry, so the gate applies replacements too; the six commands get no palette rows of their own. Held back: the data pickers (harness, model, effort, permission, slash and mention) stay out of `chat/input` (decision 14); the "+" control is the only built-in toolbar item. Open: (1) memoize the resolved menu per render (L5; not done); (2) WorkflowPicker's labels are not refused; (3) a ⌘K row of a replaced command keeps the built-in label; (4) MN0 inventory gaps for MN9 and MN10: the workspace tabs and their Files tree row menu under `workspace_sidebar_v2`, the pane strip, and the Files tab's Reveal row. Harness: `--only-menus` 121/121, run twice (fixture baselines additive: `menus.json` +90 lines, 0 deleted; the composer fixture entries prove `{ sessionId }` reaches both menus); `--screens --token-dump --embed --compare` 813/815 (`dark-omni/settings-json` 127 px and `light-omni/settings-json` 91 px, identical on the base checkout `2585631407`, so pre-existing); `--only-layout` 130/130; `--only-themes` 87/87 (one timeout in the first run, 87/87 alone); `--only-palette` 49/49; `--stock --stock-baseline` 125/125 (160 screens 0 px against upstream `8761ccdae8`, 84 accessibility snapshots and 22 menu and key dumps identical; 30 upstream capture timeouts, not compared, as in MN6 and MN7). Checks: tsc -b, oxlint --deny-warnings, tokens, full vitest 27224 passing (one load flake, passing alone), vite build, build:embed, prettier on the changed web files, my-extensions `node --test` 79/79, the vendored typings check. Pre-commit linting was skipped by the hooks ("Unknown project name"), so prettier and oxlint were run by hand; `ruff` is not installed here, so `menus.py` was checked by parsing only. `docs/extending/vscode_style_extensions.md` fails prettier on the base too. Composer test files `ComposerAddMenu.test.tsx` and `useComposerAddPaletteCommands.test.tsx` are byte-identical to the base and pass. Screenshots: `~/omni-menus-MN8-fixture-composer-add.png`, `~/omni-menus-MN8-fixture-composer-toolbar.png`. |
| Validation 2 fixes | Done | The MN5-MN8 validation fixes, each with a test: every ⌘K session row and its desktop chord carries `builtIn` `omnigent.session.<action>` (pin/unpin to pin, archive/unarchive to archive), so `hiddenCommands` and `replace` apply, and replacements get the row's args; the recovery item draws in a mount whose product policy has a non-empty `closed` (the item was removed on 2026-12-04); Step A keeps the navigation slot while `workbench.view.hidden` is locked, and keeps comments in that list (a JSONC list edit that reads back as the requested list, else a whole write); a failed probe settles the menus policy; session and project command hosts are per mount, their dialogs in the caller's mount; a replacement keeping its own target's label is not refused as a look-alike; the pin cap holds for `executeCommand`; third-party toolbar buttons show provenance in the tooltip and may not use a host control's icon on that toolbar (`hostIcons`: `plus` on `chat/input`, `messages-square` on `chat/title` and `chat/selection`, `check` on `chat/message/title`); host labels from shared constants (word wrap, dismiss and copy error, panel, Add to project and the overflow labels); a product `replace` in the + menu and toolbars draws in place; `omnigent.chatInput.disabled` disables third-party composer buttons and + menu entries; the click-time re-check uses the drawing mount's policy; the sidebar navigation replacement closes on a chain; `hiddenCommands` matches case-insensitively; `commandIdProblem` gives a namespace to the longest loaded extension id. Settled gate: while a window with a product menus source waits for `/v1/info`, extension and shell-built-in command runs wait (at most `PRODUCT_MENUS_SETTLE_WAIT_MS`, 1.5 s, then the last-known policy); a stock window never waits. The Files view flake was two test-timing races, not a stale-results bug. Harness (my-extensions `f3636c8`, `b1b9fc9`): `--stock` fails when upstream misses a screen that is not fork-only, the Changes rail box is shared on both builds, and the `settings-json` baselines were re-saved. Checks: tsc -b, oxlint, tokens, prettier, full vitest 27362 passing, vite build, build:embed; `--screens --token-dump --embed --compare` 813/815 (`dark-omni/dialog-new-project` 1 px, a known flake; `light-omni/settings-json` 65 px, all inside its spot mask, max delta 5); `--only-menus` 122/122; `--only-layout` 130/130; `--only-themes` 87/87; `--only-palette` 49/49; `--stock` 126/126 (166 screens 0 px). Open: built-in runs that call their own handler (desktop chords, local ⌘K rows, app hotkeys) don't wait on the settled gate, so on a product window's first load a newly hidden command can run before `/v1/info` answers; a product window whose menus come only from the server runs its first commands under the empty policy; `runSessionAction` and `runProjectAction` default to the active mount; SessionCommandHost's pin does not check a pending pin write. |
| MN9 | Done | Files and trees as contributions. `explorer/context` (the Files row menu, under `workspace_sidebar_v2` too): today's eight items as `omnigent.files` entries in one group (`a@n`, so no separators), each `when` on a `omnigent.files.can*` key the surface sets from the file model's availability; the items keep their labels, icons and order, and the menu's third-party entries follow after a separator. `editor/title` and `editor/context` (the file viewer): no stock built-in entries (the viewer's Open in split button stays in its JSX toolbar, held back for MN10 or a later pass); third-party entries draw inline (two at most) and in "More file actions" on the toolbar, and the right-click menu opens only when a third party contributes (`ContributedMenuAt`). `view/item/context` (extension tree rows, keyed by `contextValue`): inline entries on hover, the rest at the right click, nothing drawn without an entry. `editor/title/context` (workspace tabs, the stock close, close-others, pin, move and reopen rows as `omnigent.workspace` entries, the rows keep their groups and separators). Commands: `omnigent.files.*` (`copyPath`, `copyRelativePath`, `copyLink`, `reveal`, `openInVSCode`, `openInCursor` hosted through the file action host; `openInNewTab` and `openAsRoot` surface-only) and `omnigent.workspace.*` (surface-only, while the tab menu is open), each taking `{ path, isDirectory? }` or `{ tabId }`, refusing paths outside the workspace or with `..`, and refusing what no mounted surface shows. Product policy per mount through the registry (`hidden`, `replace`, `lock`, `contributions`), and the ⌘K rows of the focused file stand for their commands (`builtIn`, `applyBuiltInRows`). Held back: Open In as a `builtInSubmenu` in the viewer's toolbar (the `openIn` kind is registered for `editor/title` and `editor/context`, but the viewer's responsive toolbar still draws its split button); `editorLangId` and `editorHasSelection` keys (the viewer has no language or selection context yet); `tabKind` (the tab menu's `omnigent.tab.can*` keys cover the rows). Vitest: `fileCommands.test.ts`, `workspaceTabCommands.test.ts`, `fileMenuSource.test.ts` (order, keys, product hides), `WorkspaceTabMenu.test.tsx`, `viewItemMenu.test.tsx`, with the manifests kept in step with the commands. Harness (my-extensions `dev/verify/menus.py`): the Files row check opens the menu in the workspace sidebar's Files tab (`workspace_sidebar_v2`, the only place the web draws the row menu; the legacy rail's rows have none) by a right click on `src/auth/tokens.py`; the fixture's entries in the Files row, the viewer's toolbar and right-click, and the tree row (inline on hover, and its menu) run with their args; the product checks (a hide and a deny) pass. The fixture's tree-row and Files-row entries use allowed rail icons (`info` is not one, so they drew blank). Baselines: `menus.json` +190 lines, 0 deleted (`fixture/files-row-menu`, `fixture/viewer-title`, `fixture/viewer-context`). Decisions: a Files row draws the eight `omnigent.files` commands its surface offers, through `resolveBuiltInMenu`, so product hides and denies apply per mount; the code-host and previous-path items never reach a file row (only the diff review sets their facts). Open: Open In stays host-drawn (the viewer's split button, MN10); the keys `editorLangId`, `editorHasSelection` and `tabKind` are not set; the fixture's workspace tab entry (`editor/title/context`) has no harness check yet, so there is no tab-menu screenshot. Checks: `--only-menus` 138/138, run again with `--compare` identical (34 menus); `--screens --only-screens panel-files file-viewer file-diff panel-changes --only-selections light-omni dark-omni --compare` 8 of 8 screen pixel compares at 0 px, with two compare-structure checks failing (`menus.json present in both`, expected from narrowing; `layout.json`, where the rail's `aria-hidden` is `false` on `panel-files` in this run, as it already is on the `file-viewer` and `file-diff` baselines; `WorkspacePanel.tsx` is unchanged by MN9, cause not pinned down); `--stock --stock-baseline` 126/126 (166 screens 0 px against upstream `8761ccdae8`, 84 accessibility snapshots and 22 menu and key dumps identical; 24 fork-only layout screens not drawn upstream, not compared). Checks: tsc -b, oxlint --deny-warnings and prettier on the 24 changed web files, vitest on the 9 touched test files (232 tests, `fileCommands`, `workspaceTabCommands`, `fileMenuSource`, `WorkspaceTabMenu`, `viewItemMenu`, `menuRegistry`, `when`, `builtinExtensions`, `useFileCommandMenu`). Screenshots: `~/omni-menus-MN9-fixture-files-row.png`, `~/omni-menus-MN9-fixture-viewer-title.png`, `~/omni-menus-MN9-fixture-viewer-context.png`, `~/omni-menus-MN9-fixture-tree-row.png`, `~/omni-menus-MN9-fixture-tree-row-menu.png`. |
| MN10 | Done | Diff review, tabs, panes and terminal as menus. Diff review: `scm/resourceState/context` (the file header's "..." and a changed-files row) and `scm/resourceFolder/context` (the folder row) draw `omnigent.changes`' built-ins, the `omnigent.scm.*` items in today's order and one group, each shown by an `omnigent.scm.can*` key the review sets from the actions it lists (the copy-path item drops from the header's menu while the title shows its copy button, as before). The commands `omnigent.scm.*` take `{ path }` and run what the open review offers for that path (`workbench/reviewFileCommands.ts`, refusing a disabled row and a path no review offers). `omnigent.diffSource` is `changes` (set by `WorkingCopyDiffReviewBody`); `pullRequest` is reserved. `scm/title` draws third parties' controls only. Tabs: the workspace tab menu's fixture entry is now harness-checked (`{ tabId }`), and `workspace/newTab` is the "+" control's right-click menu, drawn only for third parties (`shell/workspaceTabs/NewTabMenu.tsx`). Terminal: `terminal/context` is a contributions-only menu on the terminal's right-click (`components/blocks/terminalContextMenu.tsx`, args `{ terminalId }`, key `terminalFocus`); stock keeps the browser's menu. Panes: `terminal/title/context` takes third parties' rows after the strip's own items (`shell/paneStrip/paneContributions.tsx`, args `{ paneId }`). Held back: the built-in Copy, Paste and Clear (new UI, not drawn); the New tab page's rows (the "+" opens a page, not a menu); the pane strip's own items (split, maximize, move, swap, close: they stay in JSX, their Move and Swap lists are dynamic, so they need a model first); the diff review toolbar's built-in controls (toggles, filter, languages: JSX); the pull request file header's menu (`shell/PullRequestFileActions.tsx`, outside the diff review); hunk actions (decision 18: `scm/change/title` stays reserved, and an unsupported-menu warning still names it). Vitest: `reviewFileCommands.test.ts` (refusals, offers per path, registration), `reviewMenus.test.tsx` (stock order and keys, rows, every action a review can list has a command), `contributionOnlyMenus.test.ts` (stock resolves nothing for the new menus; a third party's entry resolves); `menuRegistry.test.ts` and `when.test.ts` now use `scm/change/title` as their unsupported id. Harness (my-extensions `d937197`): the fixture's entries in the tab menu, the "+", the terminal, the review file menu, folder row and toolbar run with their args (`{ tabId }`, `{}`, `{ terminalId }`, `{ path, change }`, `{ path }`, `{}`); `menus.json` gains five dumps (`fixture/tab-menu`, `new-tab-menu`, `terminal-menu`, `review-file-menu`, `review-folder-menu`), 0 deleted lines. `--only-menus` 159/159, run twice (the second compare identical, 39 menus). `--screens --only-screens panel-changes diff diff-block file-diff terminal-xterm terminal-command panel-files file-viewer --only-selections light-omni dark-omni --compare` 16 of 16 at 0 px; `layout.json` reports `aria-hidden="false"` on `panel-files` in that narrowed run, and the same narrowed run on the landed base `526d2667dd` (`REPO=~/omnigent-work/omnigent`) reports it too, so it comes from narrowing, not from a change since `526d2667dd`. `--stock --stock-baseline ~/omnigent-work/wt-up` 126/126 (166 screens 0 px against upstream `8761ccdae8`, 84 accessibility snapshots and 22 menu and key dumps identical; 24 fork-only layout screens not drawn upstream, not compared, as in MN9). Not harness-checked: the pane strip's fixture row (the harness has no split flow yet). Review (one fresh agent, diff range `d90064af08..ba5e00a85e`, security and stock parity) fixed: offers carry the review instance, and a path two reviews show in one mount is refused; the header's menu resolves only while open; the terminal and pane menus' and the review toolbar's own labels are host labels; the menu's contextmenu no longer reaches the surface behind it. Re-checked after the fixes: `--only-menus` 159/159 identical, narrowed screens 0 px, `--stock` 126/126 (166 screens 0 px). Checks: tsc -b, oxlint --deny-warnings and prettier on the changed web files, full vitest 27432 passing (3 expected fail, 7 skipped), after the review fixes below. Screenshots: `~/omni-menus-MN10-fixture-{tab-menu,new-tab,terminal,review-file,review-folder}.png`. |
| MN11 | Done | Account, row menus, settings sidebar list. `accounts/context` (`omnigent.accounts`, new): Settings (`omnigent.openSettings`), the servers as the built-in submenu `servers` (the native picker's managed and recent servers, or the current origin, drawn as before), `omnigent.addServer` (Connect to new server, native only) and `omnigent.signOut` (signed in only); commands `omnigent.switchServer` `{ url }` (only a server an open account menu lists), `omnigent.addServer` and `omnigent.signOut` (surface-only: they run from the open menu); keys `omnigent.signedIn`, `omnigent.accounts.native`. Row menus, each drawn from its built-in manifest with today's items, order, disabled reasons and testids: `automation/context` (`omnigent.automations`: Run now hidden for a trigger, Edit, Share shown for owner or shared, Clone when offered, Pause or Resume, Delete), `workflow/context` (`omnigent.workflows`, new: Run, Create automation, Clone, Delete), `grid/context` (`omnigent.grid`, new: Rename, Delete grid; the open grid's ⌘K rows now stand for them with `builtIn` and `args`, so product hides and replacements apply) and `inbox/item/context` (`omnigent.inbox`: the Dismiss reasons, each with its resolution). Args `{ automationId }`, `{ workflowId }`, `{ gridId }`, `{ itemId }`; each row offers its actions to its `omnigent.<kind>.*` commands while it is on screen (`workbench/rowCommands.ts`), and a command refuses where no row offers the action. The settings sections are a built-in data list, `settings/sections` (decision 15, not a registry menu, so no user hides): a product's `hidden` entry `settings/sections:<id>` (or a pattern, or a closed list) takes the section out of the nav and the search targets, and its route falls back to General, which is never hidden. Decisions: the Dismiss menu is a button menu (no right-click exists), so its entries draw in its dropdown; the account menu's servers stay one built-in submenu (the list's own labels and checks as before); `grid/context` has no `tone` (stock Delete is not destructive-styled). Held back: none of the UI; not in screens.py: automation, workflow and inbox row menus have no screen (the menus dump covers them); the workflow fixture arrives as a shared workflow (the owned list is not served on the harness's row pages). Vitest: `rowCommands.test.ts`, `accountCommands.test.ts`, `menus/rowMenuManifests.test.ts` (families against the manifests, stock order, product hide), `shell/settingsSectionHidden.test.ts`; the built-in list in `builtinExtensions.test.ts`; `CreateScheduledTaskDialog.test.tsx` and `ImportSessionsPanel.test.tsx` mock their modules with `importOriginal` now (the menu list's import reaches the chat store). Harness (my-extensions `dev/verify/menus.py`, fixture entries in `account`, `automation`, `workflow`, `grid` and `inbox` and their `acme.menus-fixture.*` commands): `--only-menus` 181/181 (48 menus; the compare against the baseline checks the nine new dumps as additions, and a second compare is identical); `menus.json` gains nine dumps, +577 lines and 0 deleted lines under patience and histogram diffs (the default Myers diff reports 14 deleted lines from sorted key insertion, with the JSON unchanged for every existing key). `--screens --only-screens menu-account settings-appearance settings-json layout-grid layout-activitybar-inbox --only-selections light-omni dark-omni --compare` 28/30: `dark-omni/layout-grid` 14 px (a known flake) and `light-omni/settings-json` 65 px, which reproduces on the MN10 base `3b302878b8` in a single-screen run, so both are not this milestone. `--stock --stock-baseline ~/omnigent-work/wt-up` 126/126 (166 screens 0 px against upstream `8761ccdae8`, 84 accessibility snapshots and 22 menu and key dumps identical; 24 fork-only layout screens not drawn upstream, not compared, as in MN9 and MN10). Checks: tsc -b, oxlint --deny-warnings and prettier on the changed web files, the full vitest (1334 files, 27458 passing, 3 expected fail, 7 skipped; the one suite that failed on its partial mock was fixed). Screenshots: `~/omni-menus-MN11-fixture-{account-menu,automation-row-menu,workflow-row-menu,grid-row-menu,inbox-dismiss-menu}.png`. |
| MN12 | Done | Empty states and toasts. `viewsWelcome` on three host ids: `omnigent.newSession.landing` (under the landing's hero), `omnigent.chat.empty` (an empty session's transcript) and `omnigent.sideChat.empty` (an empty side chat), drawn only when an extension contributes one (`vscodeExtensions/ContributedWelcome.tsx`, `welcomeContents.ts`). Resolved per mount in `viewsService.ts` (`hostWelcomeEntries`): the `when` clause, the product's `contributions` keyed by the host id, and each link's route (`routeProductCommand`: a hidden command drops a button and keeps a link's text, a replaced command runs its replacement; a link only to a command its extension declares or a built-in). Text is plain: no images, HTML or reference definitions, 500 characters a text, 20 lines, 2000 read. The rail's view welcome uses the same renderer. Toasts: `showInformationMessage`, `showWarningMessage` and `showErrorMessage` take up to two item titles (plain, at most 80 characters) and resolve to the chosen one, or `undefined` when the toast is dismissed or times out (`progress.ts` `choose`, sonner's action and cancel); a modal options object or a third item is refused; messages are plain text, capped at 500. The host's toast buttons are built-in commands `omnigent.toast.undoArchive`, `viewArchived`, `undoUnpin` (`{ sessionId }`), `openClone` (`{ forkId }`) and `retryResume` (`{ sessionId }`) (`workbench/hostToastCommands.ts`), with today's labels and order; they run for the host's own toasts only (an extension's call is refused), and each acts only while its toast is up (unpin and clone clear on auto-close too). Stock: 0 px, no new UI. Decisions taken: a welcome link runs what `executeCommand` runs for its extension (a registered command, product `hiddenCommands` applied); host toasts show no provenance (decision 5 covers menus); no toast rate or concurrency cap (the plan sets none). Held back: more than two toast items (sonner has one action and one cancel); the welcome link's click gate is the window's, as the rail's view links (the MN6 open item). Tests: vitest `welcomeContents.test.ts`, `hostWelcome.test.ts`, `ContributedWelcome.test.tsx`, `hostToastCommands.test.ts`, the toast items in `api.test.ts` and `progress.test.ts`, the unpin pill timing out (mutation-checked); full vitest 1338 files, 27514 tests, all pass; `tsc -b`, oxlint and prettier clean. Harness: `--only-menus` 197/197 twice (`fixture/welcome-landing` and `fixture/toast-items` added, additive: `menus.json` +37 lines, 0 deleted, no key changed; the fixture's welcome on the landing, its button and link, the product's hidden button and deny, the stock landing, the toast's buttons, a click's item and a timed-out toast); `--screens --only-screens new-chat toast --only-selections light-omni dark-omni`: 0 px on all four captures (its one failing check, `menus.json present in both`, is the screens-only artifact seen since MN9); `--stock --stock-baseline ~/omnigent-work/wt-up`: 126/126, with the same 24 layout and settings capture timeouts as MN11's run. One fresh review (diff `f41e0697bb..3285e9f204`): the findings on the unpin and clone arming, host toast commands reachable by extensions, the toast message sanitizer, the rail's duplicate keys and button variant, and a welcome link's `replace` were fixed (`e2f0f37ca7`) with tests; the rest were judged and left as open items below. Open items: (1) toasts have no per-extension rate or concurrency cap (the plan sets none; the review suggested 5); (2) a welcome link can run another extension's registered command, as `executeCommand` allows (rule 11's "registered"), a decision to take; (3) the toast provenance. Screenshots: `~/omni-menus-MN12-welcome.png`, `~/omni-menus-MN12-toast.png`. |
| Validation 3 fixes | Done | The MN9-MN12 validation fixes, each with a test. D1: a third party's run of a row command that deletes, runs, clones, pauses or dismisses (automation `runNow`, `clone`, `pauseToggle`, `delete`; workflow `run`, `clone`; grid `delete`; every inbox dismiss reason) opens the mount's host confirmation first (`workbench/hostConfirmation.ts`, `shell/HostConfirmationHost.tsx`: the row's label, the extension's id; one at a time; a cancel refuses that extension's next requests for 5 s; refused when the row stops offering the action or changes what was confirmed). Chosen over "only while the row's menu is open" for `runNow` and `pauseToggle`: one rule for every confirmed action, and an extension's own menu entry keeps working. The stock click path is unchanged (a stock automation delete still doesn't confirm, as upstream), and built-in extensions' callers count as the host. Audit of MN9-MN12: edit, share, create automation, workflow delete and grid rename already open the host's dialog or inline editor; file, review and tab commands are surface-bound and path-checked; see the open items for earlier stages' commands. D2: `omnigent.signOut`, `omnigent.switchServer` and `omnigent.addServer` refuse any caller, as the toast commands do. D3: a third party's run waits for the server's answer whatever the sources hold (`ProductMenusPolicy.answered`), and is refused after `PRODUCT_MENUS_EXTENSION_WAIT_MS` (10 s), fail closed; host runs keep the 1.5 s wait under a menus source; the gate comment in `commands.ts` corrected. D4: 5 toasts in flight per extension (messages and progress; past it a message resolves `undefined`, a progress task runs unshown); 3 `viewsWelcome` blocks per extension per host id. D5: a Files tree resolves no target outside the folder it browses; a path two sessions' surfaces resolve in one mount is refused (an unknown fact is no conflict); `..` segments with trailing dots or spaces are refused. D6: toast items reading like a host toast button ("Undo", "View archived", "Open", "Retry", `workbench/hostToastLabels.ts`, shared with the toasts) are refused. D7: `hostIcons` on `editor/title` and `scm/title` (rule 5). Not fixed (upstream behavior, the user's decision): typing in ⌘K before `/v1/info` answers loses the query. One review (security and stock parity) found 8 items; fixed: the confirm-then-run detail check, the cancel cooldown, progress toasts in the cap, unknown file facts; left as open items: earlier stages' commands without a confirmation, surface-only file opens skipping the two-session check, the policy's `answered` defaulting to true (so a host without a product boot never waits). Checks: tsc -b, oxlint --deny-warnings and prettier on the changed web files, the touched vitest files per step; at landing the full vitest (1341 files, 27559 passing, 3 expected fail, 7 skipped), `vite build` and `build:embed`. Harness: `--screens --token-dump --embed --compare` 815/815; `--only-menus` 197/197 (`menus.json` identical, 50 menus; a first run had one navigation flake in the Files product check, passing on the rerun); `--stock --stock-baseline ~/omnigent-work/wt-up` passing (166 screens 0 px against upstream `8761ccdae8`, 84 accessibility snapshots and 22 menu and key dumps identical), before and after the review fixes. No new visible UI in stock; the confirmation dialog draws only for a third party's call. |
| MN13 | Done | `vscode_style_extensions.md` "Menus reference": every registered menu id with its kind, the built-in extension of its stock entries, its context keys, args and refused host icons (from the registry's descriptors); the context key families; entry fields, sorting, caps, submenus; commands (`category`, `enablement`, `toggled`), the Command Palette and `commandPalette` `when`; the built-in command families and what an extension's call may run (confirmations, refusals, surface-only); `workbench.menus.customizations`; `product.menus` and the settled gate; empty states and toasts with their caps; the security rules; per mount. Mapping rows updated (toasts, `viewsWelcome`, submenus). `omnigent.d.ts`: `MenuId` and `MenuArgs` (the args per menu id), `executeCommand` and toast doc comments; vendored byte-identical into `my-extensions/dev/types`. `menus/menuItems.test.ts` holds `MenuArgs` to the registered ids. `theme_hooks.md` unchanged (no new hooks; the confirmation dialog has test ids only). |
| MN14 | Done | DevHub's menus in my-extensions `dev/` (user decisions 2026-12-04, no host change; see "Menus stage complete"): the product's `settings.defaults` hide the Changes title's Sort and hidden-files toggles (the Tree toggle kept), the Agents title's List and Graph, the chat header's `builtInItem:terminalSplit` and Fork, the navigation's New session, Automations, Workflows, Canvas, Extension pages and Usage, the Projects header's New project, Expand all, Collapse all and Select sessions, the Files, Tasks and Content search views and the Automations and Canvas activity bar containers; the extension adds the right panel's Expand and Close (`viewContainer/title`). Same round: the title bar recovery item removed (user decision). Checks: `dev/test/devhubMenus.test.js` (the ids against the built-in manifests), `--only-menus` with the MN14 DevHub checks against a control page, the `devhub-*` baselines recaptured, `--only-layout`, `--stock`. |

Paths are relative to `web/src/` unless they start with `my-extensions/`, `docs/` or `omnigent/`.

## Menus stage complete

Stage 3 is done: MN0 to MN14, Step A and the three validation rounds. Every menu,
toolbar and action strip that takes commands is a menu of one registry (`web/src/menus/`) with one
renderer: VS Code's entry model (`group@order`, `navigation` and `inline`, submenus, `when`, `alt`,
args per menu, keybinding labels, the "..." overflow), the built-in items as contributions of
built-in extensions naming built-in commands with args, extension commands in both palettes
(`commandPalette`, `category`, `enablement`), user hiding and order in the settings JSON only
(`workbench.menus.customizations`), product control per mount (`product.menus`, fail closed), the
empty states' `viewsWelcome` and toast items. Stock looks and behaves as upstream (`--stock`), and
the API is documented in `vscode_style_extensions.md`, "Menus reference", and typed (`MenuId`,
`MenuArgs`).

Held back (needs UI beyond the plan, or a model first):
- The Sessions "+" split button for contributed `session/new` entries; a Sessions-header
  `conversations/section/title` surface.
- `chat/message/context` (no message right-click exists); the error notice's Fork; Streamdown's
  code block Download; the project tag in `chat/title`.
- Open In as a `builtInSubmenu` in the viewer's toolbar (the split button stays); `editorLangId`,
  `editorHasSelection`, `tabKind`.
- The terminal's built-in Copy, Paste and Clear; the pane strip's own items; the diff review
  toolbar's built-in controls; the pull request file header's menu; the New tab page's rows; hunk
  actions (`scm/change/title` reserved).
- More than two toast items; the composer's data pickers and slash commands (decision 14); the
  desktop menu (`menuBar/*` reserved).

Removed (user decision, 2026-12-04): the title bar recovery item. A product's menu value that
fails closed hides every entry of the menus it names, Settings included; `RECOVERY_ENTRIES`, the
customization's `keep`, the `omnigent.menus.recovery` key and its `titleBar/right` entry are gone.
`omnigent.openSettings` and `workbench.action.showCommands` stay as built-in commands
(`workbench/shellCommands.ts`), so Settings stays reachable through its shortcut and ⌘K.

User decisions, accepted (not open):
- Extension-triggered actions from earlier stages stay as they are (2026-12-04): an extension's
  call runs without a host confirmation for `omnigent.pullRequests.merge`, `.postComment`,
  `.unlink`, `.updateLabels`, `.updateReviewers`; `omnigent.tasks.stop`, `.runTaskAction`,
  `.startWorkflow`; `omnigent.session.archive` (no dialog for the owner, undoable); and
  `omnigent.chat.retry`, `.editAndResend`, `.forkFromHere`.

Open items:
- ⌘K: typing before `/v1/info` answers loses the query. Upstream behavior; fixed separately, on a
  branch of its own and not in this stage (landed on `extensible-ui` as `a0017215ba`, which keeps
  the open palette when server info answers).
- Built-in runs that call their own handler (desktop chords, local ⌘K rows, app hotkeys) don't
  wait on the settled gate; a product window whose menus come only from the server runs its host
  commands under the empty policy until it answers (third parties' runs wait).
- A welcome link can run another extension's registered command, as `executeCommand` allows.
- Toast provenance (host toasts show none; an extension's toast shows no extension name).
- The surface-only file opens (`openInNewTab`, `openAsRoot`) take the newest surface without the
  two-session check; `ProductMenusPolicy.answered()` is true for a policy no product boot set.
- A container's `viewContainer/title` actions are the active mount's; `runSessionAction` and
  `runProjectAction` default to the active mount; SessionCommandHost's pin doesn't check a pending
  pin write; the resolved menu isn't memoized per render; WorkflowPicker's labels aren't refused; a
  ⌘K row of a replaced command keeps the built-in label.

Known limits:
- The registry and the extension host are one per window; `workbench.menus.customizations` is the
  window's.
- The confusables table is a hand-kept subset (two unlisted scripts in one title aren't refused);
  a third party's own "Settings" entry is refused as a look-alike (a false positive).
- A third party's menu entry naming a host command draws the host's title and runs it (kept, as
  VS Code).

MN14 (DevHub's menus), done (user decisions 2026-12-04): configuration and manifest entries in
`my-extensions/dev`, no host change. The DevHub product's defaults (`dev/product.json`
`settings.defaults`, which the dev server serves through `OMNIGENT_PRODUCT_JSON`; an extension's
`configurationDefaults` hides only its own entries) hide, in `workbench.menus.customizations`: the
Changes title's Sort and hidden-files toggles (`view/title`: `omnigent.changes.sortBy`,
`.showHiddenFiles`, `.hideHiddenFiles`; the Tree toggle stays, with
`omnigent.changes.showViewMode: true`), the Agents title's List and Graph toggles
(`omnigent.agents.showList`, `.showGraph`), the chat header's terminal split and Fork (`chat/title`:
`builtInItem:terminalSplit`, `omnigent.session.fork`), the side bar navigation's New session, Automations,
Workflows, Canvas, Extension pages and Usage (`sidebar/navigation`), and the Projects header's New
project, Expand all, Collapse all and Select sessions (`conversations/section/title`); the Files,
Tasks and Content search views through `workbench.view.defaultHidden`; and the Automations and
Canvas containers through `workbench.activityBar.hidden`. The right panel's Expand and Close are the
extension's `viewContainer/title` entries naming `workbench.action.toggleMaximizedAuxiliaryBar` and
`workbench.action.closeAuxiliaryBar` (drawn with the host commands' titles and icons). Kept: the
session cost badge (DevHub's own) and the user message's hover (Edit and resend). The Chat /
Terminal toggle is the stock `viewModes` item and already matches.

Consequences of the hides, as configured: the right panel still draws the stock Full screen button
beside Expand (both maximize the panel; the button is host JSX, not a menu entry, so JSON can't hide
it); with New project and Canvas hidden, DevHub has no visible way to create a project.

Not possible with JSON and contributions alone (needs new host UI or the trusted tier): the top
bar's workspace switcher and app grid, the account hover card, the Projects filter icon, a session
search tab, the right panel's "+", refresh buttons on Agents and pull requests, the Changes tab's
label and icon, always-on Back and Forward, and the Canvas icon. The menus follow-up
([menus_followup_plan.md](menus_followup_plan.md)) takes up the switcher and the app grid as dynamic
submenus and gives a verdict on the rest; the trusted tier is parked.

Line numbers are from `fe8c061888`; "~" marks one read from a search offset.

## Context

- Roadmap: theming (done), layout (done), **menus everywhere** (this plan), then a small follow-up. Stage 5 (product config, [product_config_plan.md](product_config_plan.md)) is skipped and Stage 6 (the trusted React tier, [trusted_tier_plan.md](trusted_tier_plan.md)) is parked (user decisions 2026-12-07). Next is a small menus follow-up ([menus_followup_plan.md](menus_followup_plan.md)): dynamic submenus for extensions, for DevHub's workspace switcher and app grid. No App Builder work.
- User preferences that shape every choice: VS Code's model and names; generic, product-level
  mechanisms; settings in the settings JSON, no new Settings UI rows; built-in UI is itself
  extensions, hideable or replaceable by products; development cost carries little weight.
- Lessons from the layout stage's validations, applied from the start here: a third party can't
  title, tooltip or icon another's command (the owner, the longest loaded extension id the
  command starts with, wins); dedupe never rewards the first to register; markdown and HTML are
  sanitized or refused; caps per extension; everything per mount; product locks never fail open.

## Findings: menus and actions today

Only four menus take contributions (`vscodeExtensions/contributions.ts:747-818`): `view/title`,
`viewContainer/title`, `sidebar/navigation`, `titleBar/left|center|right`, plus
`contributes.submenus` inside `view/title`. Every other key warns "not supported yet" (`:760`).
Everything else is hard-coded JSX or a per-feature model module.

### The contribution path

| Concern | Today | Where |
|---|---|---|
| Parse | Separate arrays per menu id; `MenuItemContribution { command, submenu?, when, group, tooltip?, tone?, builtInItem? }`; no `alt`, no `args`; 50 entries per menu | `vscodeExtensions/contributions.ts:109-122, 206, 747-818` |
| Store | `menus`, `containerMenus`, `navigation`, `titleBar`, `submenus` | `vscodeExtensions/viewsService.ts:380-389, 598-631` |
| Groups | `view/title` and `viewContainer/title` keep only `navigation` and `filter`; **any other group is dropped silently** (no "..." overflow) | `viewsService.ts:802`, `shell/ViewContainerTitleActions.tsx:15` |
| Order | Declaration order; `navigation` first, then group, then `@order` only in the title bar | `workbench/titleBar.ts:124-136` |
| Titles | The owning extension's command title, else the raw id; owner rule and one entry per command (`when` holds, then the owner, then first) | `viewsService.ts:332-367, 570-577` |
| Run | `executeCommand(command, [])`: **no arguments**, so a menu can't say which session, file or row | `viewsService.ts:772-780` |
| `when` | `key`, `!`, `==`, `!=`, `&&`, `||`, parens; 1024 chars, depth 32 | `vscodeExtensions/when.ts:24-26, 188` |
| Context keys | One store per window; `setContext` takes any key: **an extension can overwrite or delete a host key** (`config.*`, `omnigent.session.*`) that gates built-in items | `vscodeExtensions/contextKeys.ts:45-75` |
| Navigation `when` | Built-in rows evaluate against a caller-built key map, contributed rows against the context key store: two paths | `shell/Sidebar.tsx:1957, 1969-1978`, `viewsService.ts:907` |
| Keybindings | `contributes.keybindings` dispatch through `KeybindingService`; never shown in a menu | `vscodeExtensions/keybindings.ts:101, 180`, `contributions.ts:819-860` |
| Command Palette | A separate zustand store fed by host hooks; **extension commands never appear**; availability in code (`HIDDEN`, `unavailableBecause`), no `when` | `store/paletteCommands.ts:12-30, 33-84, 121, 163-184` |
| Toasts | sonner; host toasts pass inline `{ action, cancel }` closures; extensions get `showInformationMessage(message)` and `showErrorMessage(message)`, no buttons | `components/ui/toast.tsx:9-21`, `vscodeExtensions/api.ts:680-716` |
| Built-ins on the path | `omnigent.files`, `omnigent.changes`, `omnigent.agents` (`view/title`), `omnigent.conversations` (`sidebar/navigation`), `omnigent.workbench` (`titleBar/*`); `omnigent.openIn` and `omnigent.toggleFilterFields` are built-in only | `builtinExtensions/*/package.json`, `contributions.ts:61-63, 777-785` |
| Primitives | Radix `ContextMenu` and `DropdownMenu` wrappers with `*Shortcut` slots; `SessionActionMenuItem` rows; hand-rolled listboxes for slash and mention; `QuickPick` | `components/ui/context-menu.tsx:186`, `components/ui/dropdown-menu.tsx:206`, `components/SessionActionMenuItem.tsx:17-76`, `components/ui/quick-pick/QuickPick.tsx` |

Reusable model modules (one item list for a menu and ⌘K): `shell/fileCommands/model.ts:14-26, 92`,
`shell/workspaceCommands/model.ts:105, 391`, `components/composer/composerAddActions.ts`,
`canvas/canvasHeaderActions.ts`, `components/diff-review/diffReviewCommands.ts:180, 395`,
`shell/paneStrip/paneMenu.ts`, `components/chat/messageActions.ts`,
`components/chat/latestMessageCommands.ts`. They are the migration's natural seams.

### Inventory

Build: **JSX** items in the component, **Model** a local or shared item list, **Registry** the
contribution path. "Contributable" is today's answer.

| Surface | Where | Build | Items and handlers | Context | Contributable |
|---|---|---|---|---|---|
| Session row right-click and "..." | `shell/Sidebar.tsx:7284-7442` (menus), body `ConversationMenuItems` `:5560-6063`, draft row `:7063-7079`; quick pin and archive `:7295-7395`; kanban card `projectHome/ProjectKanbanBoard.tsx` ~609 | JSX, one body for both primitives (`dropdownBundle` `:5532`, `contextBundle` `:5540`) | Add nested agent, Open in grid (sub), Pin, Share, Fork, Rename, Mute, Mark unread/read, Create automation, Move up/down, Move to project (sub), Stop, Archive, Delete or Leave: closures (`onTogglePinned`, `setShareOpen`, `runArchive`, ...) | conversation, owner, archived, project, canStop | No |
| Project row right-click and "..." | `Sidebar.tsx:2521-2538`, `ProjectFolderMenu` `:8099-8137`, body `:7655-7733`; row actions `:7613-7650` | JSX | New session, Rename, Project settings, Move (sub), Delete: `actions.*` | projectId, name | No |
| Projects section header | `ProjectHeaderActions` `Sidebar.tsx:5034-5143` | JSX | Sort by (radio), Expand all, Collapse all, Select sessions; New project (dialog) | none | No |
| Session filter menu | `SessionFilterMenu` `Sidebar.tsx:4879-5030` | JSX | Filters and sort | none | No |
| Side bar navigation | `Sidebar.tsx:1745-1800, 1917-2028` | Registry (`sidebar/navigation`) | Built-in rows and contributed command rows; the settings JSON's `workbench.menus.customizations` `sidebar/navigation` hides and orders them (Step A; `workbench.view.hidden` is for views) | `when` keys | Yes (commands only, no args) |
| Sessions "+" | `Sidebar.tsx:3915-3945` | JSX link | New session | none | No |
| Chat header session menu | `shell/HeaderConversationMenu.tsx:115`, items ~358-536, trigger `:562`; ⌘K mirror `shell/openSessionCommands.ts:89-218` | JSX plus a command switch (`runOpenSessionCommand` `:296-330`) | Add nested agent, Pin, Share, Fork, Export, Agent info, Rename, Mark unread, Create automation, Move to project (sub), Archive, Delete; archived sessions flip Archive | conversation, cwd, project, canShare, canFork | No |
| Chat header other | `shell/ChatHeader.tsx:364`; header items `:718` (`SessionHeaderItems.tsx:17-41`); fork kebab `:739-764`; phone menu `:768-857` with folded views `:416-547`; Share ~870-895; `HeaderProjectTag.tsx:50-83`; `ViewModeToggle.tsx` | JSX | Fork, Share, Agent info, view mode, the phone menu's views | session | Text chips only (`createSessionHeaderItem`, no command) |
| Message hover actions | `components/chat/chatBubbleParts.tsx:1446-1484` (user), `:1700-1745` (assistant); error notice `components/blocks/StatusBlocks.tsx:250, 383-498`; ⌘K `components/chat/TranscriptPaletteCommands.tsx:56-125` | JSX (`MessageAction` buttons, `components/ai-elements/message.tsx:107`) | Copy, Edit and resend, Copy link; Copy, Fork from here, Copy link; Retry, Fork | responseId, itemId, lifecycle | No; no message context menu exists |
| Selection popup | `components/chat/SelectionPopup.tsx:7`, used `pages/ChatPage.tsx:1929`, `components/chat/SideChatPane.tsx:689` | JSX | Reply, Ask in side chat | selection | No |
| Code block actions | `components/ai-elements/message.tsx:379, 583, 630, 649, 683-715`; file link menu `components/blocks/ChatMarkdown.tsx:571` | JSX overlay buttons | Copy, Wrap, Open in a new shell (`ShellCommandContext`, `shell/AppShell.tsx:2842-2860`), Download; file link Copy path | code, language | No |
| Composer "+" | `components/composer/ComposerAddMenu.tsx:167-374` (callers `pages/ChatPage.tsx:4799`, `shell/NewChatDialog.tsx:7824`, `SideChatPane.tsx:1666`) | Model (`composerAddActions.ts`) plus JSX | Attach, Side chat, Run a workflow, Goal, Plan mode, Work in a project | session, plan/goal state | No |
| Composer pickers | Permission `components/composer/ComposerControls.tsx:233-342`; harness and model `HarnessPicker.tsx:192-673`, `ComposerConfigSections.tsx:48-270`, `HarnessMenuRow.tsx:37`; `RunWorkflowMenu.tsx:70-107`; `HarnessConfigControls.tsx:68, 239` (Select) | Data pickers | Harness, model, effort, permission, workflow | session | No |
| Slash and mention | `components/SlashCommandMenu.tsx:29-44, 744`; `components/FileMentionMenu.tsx:76, 108` | Constant map plus skills; listbox | 13 slash commands, skills; files | query, cwd | No |
| File tree row | `shell/fileCommands/useFileCommandMenu.tsx:27-111`, `shell/fileTree/FilesTree.tsx:156, 512-528`, `shell/fileTreeRows.tsx:114-196` | Model (`fileCommands/model.ts`), run through `fileActionStore.ts` | Open, Open in new tab, Open folder as root, Open on code host, Copy path, Copy relative path, Copy previous path, Copy link, Reveal, Open in editors | `FileCommandTarget` (path, directory, hostId, conversationId, ...) | No |
| Open In | `shell/OpenInMenu.tsx:34, 78, 137`; file viewer `shell/FileViewer.tsx:1702, 2042` | Model (`CODE_EDITORS`) | Code editors, Reveal | path | Built-in only (`omnigent.openIn` in `view/title`) |
| Extension tree rows | `shell/extensionViews/ExtensionRailView.tsx` (row actions); `TreeItem.contextValue` parsed (`vscodeExtensions/treeView.ts:228`) but unused | Host row actions for resource rows | Copy, download, reveal | the item | No (`view/item/context` missing) |
| Diff review | File header `components/diff-review/DiffReview.tsx:2785` (used `:1912`), folder `DiffReviewTree.tsx:481-525`, base `DiffReviewBaseMenu.tsx:50-123`, toolbar `DiffReviewToolbar.tsx:154-181, 310-343`; sources `shell/ChangesReview.tsx:709-735`, `shell/PullRequestFileActions.tsx:17` | Host-injected `fileActions(file)` lists (`diffReviewFileAction.ts`) | Copy paths, Open in new tab, Open on code host, Open in editor, Reveal, View file, Mark viewed; folder Collapse, Copy; base; view options | file, folder, line | No; **no hunk actions exist** (`renderGutterUtility` is the only line hook) |
| Workspace tabs | `shell/workspaceTabs/WorkspaceStripTab.tsx:242-290`, items `shell/workspaceSidebar/useWorkspaceSidebarTabActions.ts:217-289` | Model (`workspaceCommands/model.ts`) | Close, Close others, Pin, Move left/right, Reopen closed | tabId, index, pinned | No |
| New tab "+" | `shell/workspaceTabs/newTabEntries.ts:17-27, 101` | Model | New tab places | none | No |
| Pane strip | `shell/paneStrip/PaneTitleStrip.tsx:421-557` | Model (`paneMenu.ts`) | Split right/down, Maximize, Move pane (sub), Swap, Close | pane key | No |
| Terminal | `shell/TerminalSplitControls.tsx:124-220`, `shell/NewTerminalButton.tsx:135-181`; xterm `components/blocks/TerminalView.tsx` has no menu | JSX | Split with a shell, New shell, Close | shell, conversation | No |
| Rail and activity bar menus | Removed 2026-11-30 (layout plan, JSON-only follow-up): the views are hidden, moved and ordered in the settings JSON | | | | |
| Account menu | `shell/SidebarServerPicker.tsx:112, 217-387`; title bar `shell/TitleBar.tsx:160` | JSX | Settings, Managed servers, Recents, Add server, Sign out | server, user | No |
| Settings sidebar | `shell/settingsNav.tsx:42-80, 109-190, 262-286` | Literal list, flag-gated | Sections | flags | No (settings are `contributes.configuration` keys, not sections) |
| Command Palette | `shell/QuickPickCommandPalette.tsx:87`, legacy `shell/CommandPalette.tsx:86` (flag `quick_pick_palette`, `shell/AppShellOverlays.tsx:77-79`); about 30 `usePaletteCommands` sources | Registry of host rows | Every host command | per mount (`mountedSourceKey`) | No |
| Empty states | New session landing `shell/NewChatDialog.tsx:2320-2379`; transcript `components/chat/Transcript.tsx:464-475`; side chat `SideChatPane.tsx:646-648`; views `ExtensionRailView.tsx:469-480` | JSX; `viewsWelcome` for extension views | Buttons, command links | none | Extension views only |
| Toast actions | `shell/archiveUndoToast.tsx:120-121`, `shell/unpinUndoToast.tsx:64-70`, `shell/cloneRequests.ts:82`, `store/sandboxResume.ts:76`, `workbench/layoutCommands.ts:56` | Inline closures | Undo, View archived, Open, Retry | none | No |
| Title bar | `shell/TitleBar.tsx:62-332`, `workbench/titleBar.ts:42-136, 206-344` | Registry | Built-in items, `titleBar/*` command buttons, text items | none | Yes |
| Row menus elsewhere | `components/scheduled/ScheduledTaskRow.tsx:210-300`, `components/workflows/WorkflowRow.tsx:49-105`, `grid/GridWorkspace.tsx:144-198`, `pages/InboxPage.tsx`, `projectHome/ProjectHomeHeader.tsx`, `shell/extensionViews/ViewPlan.tsx:540`, `shell/TableBubbleMenu.tsx`, `components/HostBadge.tsx` | JSX | Run now, Edit, Share, Clone, Pause, Delete; workflow and grid Rename, Delete; ... | row | No |
| Native desktop menu | Out of `web/src`; bridge `lib/nativeBridge.ts:378-426` (`DESKTOP_COMMANDS`) | Native | close, new terminal, archive, pin, fork, tabs, quit | session state | No |

## Findings: VS Code and Theia

VS Code ([contribution points: menus](https://code.visualstudio.com/api/references/contribution-points#contributes.menus),
[when clause contexts](https://code.visualstudio.com/api/references/when-clause-contexts),
[custom layout](https://code.visualstudio.com/docs/configure/custom-layout)):

| Concept | VS Code | Use here |
|---|---|---|
| `contributes.menus` | Keyed by menu id; entry `{ command, alt?, when?, group? }` or `{ submenu, when?, group? }` | Same shape, one generic parser |
| Menu ids | `commandPalette`, `editor/title`, `editor/title/context`, `editor/title/run`, `editor/context`, `editor/lineNumber/context`, `explorer/context`, `view/title`, `view/item/context`, `viewContainer/title`, `scm/title`, `scm/resourceGroup/context`, `scm/resourceState/context`, `scm/change/title`, `terminal/context`, `terminal/title/context`, `timeline/item/context`, `comments/*`, `webview/context`, `accounts/context`, `file/newFile`, `extension/context`, `testing/item/context`, `notebook/*` | Same ids where Omnigent has the surface; Omnigent ids otherwise |
| `group` | `navigation` is first in context menus and is the inline group of title bars (`editor/title`, `view/title`); other groups go to the "..." overflow, sorted by name (`1_modification`, `9_cutcopypaste`), separated; `inline` in `view/item/context` draws on the row | Same rules |
| `@order` | `group@N` orders inside a group | Same |
| Submenus | `contributes.submenus: [{ id, label, icon? }]`, referenced by `{ submenu }`; nestable | Same; depth capped |
| `alt` | A second command shown while Alt is held (title bars, context menus) | Same |
| `when` per menu | Context keys per surface: `resourceScheme`, `resourceFilename`, `resourceExtname`, `explorerResourceIsFolder`, `editorLangId`, `view`, `viewItem` (`TreeItem.contextValue`), `scmProvider`, `scmResourceGroup`, `webviewId`, `webviewSection`, `terminalFocus` | Same idea: each menu documents its keys |
| Args | The surface's resource: `explorer/context` gets `(uri, selectedUris)`, `editor/title` the editor's `uri`, `view/item/context` the tree element, `scm/resourceState/context` the resource states, `webview/context` the merged `data-vscode-context` JSON | Plain-data args per menu (no `Uri`) |
| `commandPalette` | Every contributed command appears; `{ command, when: "false" }` hides it, any `when` gates it; `category` prefixes the title; `enablement` disables everywhere | Same |
| Webviews | `data-vscode-context` on elements (`webviewSection`, `preventDefaultContextMenuItems`) | No webviews: host-drawn surfaces supply their own keys and args |
| Keybinding labels | A menu row shows the command's first keybinding whose `when` holds | Same, over app shortcuts and extension keybindings |
| Hiding built-ins | Right-click a toolbar item (title bars, command center, layout controls): "Hide 'X'"; "Reset Menu"; "View: Reset All Menus"; stored as `menu.hiddenCommands` in storage, not settings. Context menu items can't be hidden; there is no user `menus.json` (the closest is `keybindings.json`'s `-command` removal) | Hiding and order in the settings JSON only, no new UI (decision 7) |
| Layout and menu settings | "Customize Layout" (`workbench.action.customizeLayout`: parts, positions, modes), `workbench.editor.editorActionsLocation` (`default`, `titleBar`, `hidden`), `window.menuBarVisibility`, `window.commandCenter`, `workbench.layoutControl.enabled`/`.type` | Layout stage has the parts; this stage adds the actions location |
| Products | No product-level menu control (policies cover settings only) | Omnigent's `product.menus` (beyond VS Code) |

Theia ([commands, keybindings and menus](https://theia-ide.org/docs/commands_keybindings/)):
`MenuContribution.registerMenus(registry: MenuModelRegistry)`; a menu path is a string array
whose segments are groups (`[...MAIN_MENU_BAR, "2_edit"]`); `registerMenuAction(path, { commandId,
label?, icon?, order?, when?, alt? })`, `registerSubmenu(path, label)`, `registerMenuNode(path,
node)` for a custom node, and **`unregisterMenuAction` / `unregisterMenuNode`**, which is how a
product removes or replaces a built-in item. Toolbars are `TabBarToolbarContribution`
(`{ id, command, when, priority, group }`) and may be React (`render()`).
`ContextMenuRenderer.render({ menuPath, anchor, args, context })` passes args. What to take: the
trusted tier is code that registers, unregisters and renders nodes on the same model the plain
data fills; ids are paths of groups.

## Goals

1. One menu registry and one renderer for every menu, toolbar and action strip in the app, keyed by
   menu id, the four menus of today included.
2. VS Code's entry model: `group`, `@order`, `navigation` and `inline`, submenus, `when`, `alt`,
   args per menu, keybinding labels, the "..." overflow, `commandPalette`.
3. Every built-in item is a contribution of a built-in extension (manifest entries naming
   built-in commands), so the user can hide it and a product can hide, replace or lock it.
4. Extension commands in the Command Palette, gated by `commandPalette` `when`.
5. User hiding and order in the settings JSON only, no new UI affordances (user, 2026-11-30).
6. Product control (`product.menus`) through the three product sources, per mount, never failing
   open.
7. A trusted-tier seam: host-drawn React items and dynamic submenus, built-ins only for now.
8. Today's look is the default: each migration milestone is 0 px on the harness, and the menus'
   item lists dump identical.

## Non-goals

- The trusted React tier for products (this plan reserves its seam only), product config beyond
  `product.menus`, App Builder.
- Slash commands and the composer's data pickers (harness, model, effort, permission): pickers of
  data, not command menus (decision 14). The composer's "+" menu and toolbar are in scope.
- New actions where none exist (hunk actions, an xterm context menu's items beyond copy and
  paste): menu ids are reserved or added empty.
- The native desktop app menu (ids reserved, decision 17).
- Host-owned layout menus (activity bar, tab strip views checklist, Move View): they manage
  views, not commands, and stay host-drawn.
- A Settings UI for menus.

## Proposed model

### Registry and entries

`web/src/menus/` (VS Code's `MenuRegistry` and `IMenuService`): `registerMenu(id, descriptor)`
(host only: the menu's context keys, args shape, whether it is a toolbar, its built-in groups),
`appendMenuItems(menuId, items, extensionId)` from `contributes.menus`, `getMenuActions(menuId,
context)` returning groups of resolved actions, `onDidChangeMenu(menuId)`. The four menus of today
move onto it; their behaviour stays.

| Field | Meaning | Notes |
|---|---|---|
| `command` | The command | Title, icon, `enablement` and `toggled` from the command's owner |
| `submenu` | A `contributes.submenus` id | Instead of `command`; nesting to depth 3 |
| `alt` | Command shown while Alt is held | Owner rules as `command` |
| `when` | Shown while it holds | Evaluated with the menu's context keys |
| `group` | `name@order` | `navigation` first; `inline` on rows; others sorted by name, separated |
| `tooltip`, `tone` | Omnigent's, as today | `tone` (warning, destructive) built-ins only for `destructive` |
| `builtInItem`, `builtInSubmenu` | A host-drawn item or dynamic submenu | Built-ins only (trusted seam) |

Commands gain VS Code's `category` and `enablement` (a `when` that disables the command in every
menu, the palette and keybindings).

Sorting is VS Code's: groups by name with `navigation` first, items by `@order` then title. A
toolbar menu (a descriptor flag) draws `navigation` inline and the rest in a "..." overflow;
`view/title`'s and `viewContainer/title`'s dropped groups become that overflow.

### Menu ids

VS Code ids where Omnigent has the surface; Omnigent ids in the same `area/place` style
(decision 1), documented in `vscode_style_extensions.md` with their context keys and args.

| Menu id | Surface | Kind | Context keys | Args | VS Code |
|---|---|---|---|---|---|
| `commandPalette` | ⌘K rows of contributed commands | gate | window keys | none | same |
| `view/title` (exists) | View title bars | toolbar | `view` | none | same |
| `view/item/context` | Tree view rows (right-click; `inline` on the row) | context, inline | `view`, `viewItem` | `{ view, item: { id, label, contextValue, resourceUri } }` | same |
| `viewContainer/title` (exists) | Container title bars | toolbar | `viewContainer` | none | same |
| `explorer/context` | Files tree rows | context | `explorerResourceIsFolder`, `resourceFilename`, `resourceExtname`, `resourcePath` | `{ path, isDirectory, relativePath }`, selection list | same |
| `editor/title` | File viewer title bar | toolbar | `resourceFilename`, `resourceExtname`, `editorLangId` | `{ path }` | same |
| `editor/context` | File viewer right-click | context | as above, `editorHasSelection` | `{ path, selection? }` | same |
| `editor/title/context` | Workspace strip tab right-click | context | `omnigent.tabKind`, `omnigent.tabPinned` | `{ tabId }` | same (editor tabs) |
| `scm/resourceState/context` | Changes and pull request file rows, diff review file header | context, inline | `scmResourceState` (A, M, D), `omnigent.diffSource` (`changes`, `pullRequest`) | `{ path, previousPath?, change }` | same |
| `scm/resourceFolder/context` | Diff review folder rows | context | `omnigent.diffSource` | `{ path }` | same |
| `scm/title` | Diff review toolbar | toolbar | `omnigent.diffSource` | none | same |
| `scm/change/title` | Reserved: hunk actions | toolbar | | `{ path, hunk }` | same |
| `terminal/context` | xterm right-click (new: Copy, Paste, Clear) | context | `terminalFocus` | `{ terminalId }` | same |
| `terminal/title/context` | Pane strip right-click | context | `omnigent.paneKind` | `{ paneId }` | same |
| `accounts/context` | Account menu | context | `omnigent.signedIn` | none | same |
| `file/newFile` analogue: `session/new` | Sessions "+" (a split button once it has entries) | context | | `{ projectId? }` | `file/newFile` |
| `session/context` | Session row right-click and "...", chat header session menu, kanban card (decision 2) | context, inline | `omnigent.sessionMenu` (`sidebar`, `header`, `kanban`), `omnigent.session.archived`, `.pinned`, `.owner`, `.running` | `{ sessionId }` | (none) |
| `project/context` | Project row right-click and "..." | context, inline | `omnigent.project.custom` | `{ projectId }` | (none) |
| `conversations/section/title` | Sessions and Projects section headers | toolbar | `omnigent.conversationSection` | none | (none) |
| `chat/title` | Chat header actions (the layout plan's Chat / Terminal toggle seat) | toolbar | `omnigent.session.*`, `omnigent.layoutWidth` | `{ sessionId }` | (none) |
| `chat/message/title` | Message hover toolbar | toolbar | `chatMessageRole` (`user`, `assistant`, `error`), `chatMessagePending` | `{ sessionId, messageId, role }` | (none) |
| `chat/message/context` | Message right-click (new) | context | as above | as above | (none) |
| `chat/codeBlock/title` | Code block action strip | toolbar | `chatCodeBlockLanguage` | `{ sessionId, messageId, language, code }` (decision 6) | (none) |
| `chat/selection` | Selection popup | toolbar | | `{ sessionId, text }` (decision 6) | (none) |
| `chat/input` | Composer toolbar | toolbar | `omnigent.chatInput.planActive`, `.goalActive` | `{ sessionId? }` | (none) |
| `chat/input/add` | Composer "+" menu | context | as above | as above | (none) |
| `workspace/newTab` | New tab "+" | context | | none | (none) |
| `automation/context`, `workflow/context`, `grid/context`, `inbox/item/context` | Row menus | context, inline | each row's state | `{ automationId }`, `{ workflowId }`, `{ gridId }`, `{ itemId }` | (none) |
| `sidebar/navigation` (exists), `titleBar/*` (exists) | As the layout stage | | | | (none) |
| `menuBar/*` | Reserved: the desktop app's menu | | | | VS Code's internal menubar |

The settings sidebar is not a menu: its sections become a built-in data list a product can hide
(decision 15). Empty states use `contributes.viewsWelcome` on host view ids
(`omnigent.chat.empty`, `omnigent.newSession.landing`, `omnigent.sideChat.empty`). Toasts get
VS Code's items, not a menu id (decision 16).

### Args and context

- Each menu's descriptor names its args; the renderer passes a frozen plain-data copy as the
  command's first argument, VS Code style, and the context keys as overrides of that evaluation
  only (as `view` today), never written to the window's store.
- Ids, not content: a session menu passes `sessionId`; an extension reads more through the API
  it already has. Content only where the user's gesture is the content (decision 6).
- Built-in commands take the same args from every menu, the palette and `executeCommand`:
  `omnigent.session.pin({ sessionId })` works from the row, the header and an extension. A
  destructive built-in (`delete`, `archive`, `stop`) keeps its host confirmation whoever calls it;
  the server's authorization is unchanged.

### Built-in items as contributions

Each surface's items move to a built-in extension's manifest, naming built-in commands, with
today's order expressed as `group@order`:

| Built-in extension | Menus | Commands (examples) |
|---|---|---|
| `omnigent.sessions` (new) | `session/context`, `session/new`, `chat/title` | `omnigent.session.pin`, `.share`, `.fork`, `.rename`, `.mute`, `.markUnread`, `.markRead`, `.createAutomation`, `.moveUp`, `.moveDown`, `.stop`, `.archive`, `.delete`, `.leave`, `.export`, `.addNestedAgent`, `.showAgentInfo`; dynamic `omnigent.session.moveToProject`, `omnigent.session.openInGrid` |
| `omnigent.projects` (new) | `project/context`, `conversations/section/title` | `omnigent.project.newSession`, `.rename`, `.openSettings`, `.delete`, `.sortBy`, `.expandAll`, `.collapseAll`, `.selectSessions`; dynamic `omnigent.project.move` |
| `omnigent.chat` (new) | `chat/message/*`, `chat/codeBlock/title`, `chat/selection`, `chat/input`, `chat/input/add` | `omnigent.chat.copyMessage`, `.editAndResend`, `.copyMessageLink`, `.forkFromHere`, `.retry`, `.copyCode`, `.toggleCodeWrap`, `.runCodeInShell`, `.reply`, `.askInSideChat`, `.attach`, `.newSideChat`, `.runWorkflow`, `.setGoal`, `.togglePlanMode`, `.workInProject` |
| `omnigent.files` (exists) | `explorer/context`, `editor/title`, `editor/context` | the `fileCommands/model.ts` ids as `omnigent.files.*` |
| `omnigent.changes` (exists) | `scm/*` | the review file actions as `omnigent.scm.*` |
| `omnigent.workspace` (new) | `editor/title/context`, `workspace/newTab`, `terminal/*` | tab, pane and shell commands from `workspaceCommands/model.ts` and `paneMenu.ts` |
| `omnigent.accounts` (new) | `accounts/context` | `omnigent.openSettings`, `omnigent.addServer`, `omnigent.signOut`; dynamic `omnigent.switchServer` |
| `omnigent.automations`, `omnigent.workflows`, `omnigent.grid`, `omnigent.inbox` | their row menus | row commands |

The per-feature model modules stay the source of truth for availability: a built-in command's
`enablement` and the menu's `when` read context keys each surface sets from its model, so ⌘K and
the menu still agree.

### User hiding and order

Settings JSON only, no new UI affordances (user, 2026-11-30; decisions 7 and 20):

| Kind | Store | Shape |
|---|---|---|
| Hiding and order | Settings JSON: `workbench.menus.customizations` (built-in `omnigent.workbench`, `defaultOverridable`) | `{ "<menuId>": { "hidden"?: ["<command or submenu id>" or "*" pattern], "order"?: { "<id>": "group@order" } } }` |

- Navigation (Step A, user decision 2026-12-01): the side bar's entries (`sidebar/navigation`,
  built-in rows and contributed ones) are hidden and ordered only through this key. The settings
  JSON's `workbench.view.hidden` is for views. A navigation id there moves into the key in one
  edit with the old layout slot's entries; until that edit lands the id stays hidden (never
  shown), and the old value stays. A built-in row takes `order` like any entry, and with no
  customization the order is the manifest's, as before. DevHub's New session hide is the
  product's default for this key (`dev/product.json`), `workbench.view.defaultHidden` keeps the
  views only. The user's `hidden` for a menu replaces the product's and the defaults': the
  migration writes the product's and the defaults' hidden entries into the user's list where
  they would otherwise be shown, so a migration never shows an entry that was hidden.
- Order precedence (Step A): the user's `order` over the product's default, which is over the
  `configurationDefaults`; among the defaults a trusted (built-in) rule over an extension's own
  rule; another extension's rule for an entry never applies. The migration waits for the product
  config to settle and the built-in extensions to start, and a lock that arrives later leaves the
  ids where they are (still hiding, or not applying under `lockViewLocations`).
- The key is schema-backed in the existing settings JSON language service: completion of the
  registered menu ids and, per menu, its command and submenu ids, and validation (unknown menu
  ids, malformed `group@order`, a pattern that matches nothing are reported as problems).
- No "Hide" on right-click, no "Customize menu..." row, no layout state store for menus, no
  "Reset Menu" or "View: Reset All Menus" commands; resetting is removing the key from the
  settings JSON. View: Reset Layout leaves menus alone.
- Order only through the setting (no drag in menus, as VS Code).
- `configurationDefaults` can hide and order (DevHub's way), the user's settings over them.

### Product control

`product.menus` beside `product.layout`, same three sources (embed prop over `web/product.json`
over the server's `product: menus:` on `/v1/info`), per mount (layout L10):

```ts
interface ProductMenusConfig {
  hidden?: string[];            // "<menuId>:<id>" or patterns; removal from that menu
  hiddenCommands?: string[];    // ids or patterns: gone from every menu, ⌘K and keybindings, and refuse to run
  replace?: Record<string, string>; // built-in command -> product command, in place, everywhere
  order?: Record<string, Record<string, string>>; // menu -> id -> "group@order"
  contributions?: Record<string, { allow?: string[]; deny?: string[] }>; // per menu: extension id patterns
  lock?: boolean | string[];    // true or menu ids: no user hiding or reorder, the user's choices not read
}
```

- Layering per item: built-in or contributed entry < `configurationDefaults` < product `order`
  and defaults < the user's setting < product `hidden`, `hiddenCommands`,
  `replace`, `lock`.
- Never fail open: a malformed `lock` locks every menu; a malformed `hiddenCommands` or
  `contributions.deny` entry that can't be parsed is reported and its menu takes no third-party
  contributions (closed), not "allow all"; budgets shared by server and web, over budget the
  remaining entries are treated as locks. The union of the sources applies for `hidden*`, as
  the layout's.
- A replaced command keeps the built-in's place and keybinding; its title, icon and `when` are
  the replacement's owner's; a replacement that isn't registered hides the item (closed).
- `hiddenCommands` also covers built-in commands an extension would run through
  `executeCommand`.

Built (MN6 part 1, config; part 2 applies it, below):

- Server: `product: menus:` in the server config (`load_product_menus`, beside the layout and
  theme blocks) is served on `/v1/info` as `product.menus`, snake_case (`hidden_commands`), in
  `openapi.json`. The web reads the same keys camelCase from `web/product.json` and the embed prop.
- Web: `web/src/menus/productMenus.ts` parses and budgets it (`PRODUCT_MENUS_MAX_CHARS`, UTF-16
  units, ASCII-only ids so a lone surrogate is refused), and merges the three sources per key:
  `hidden`, `hiddenCommands`, every `deny` and `lock` lists add up (`lock: true` wins);
  `replace` and `order` per key by precedence; differing `allow` lists for one menu close it.
- Fail closed (as above): a `lock` that isn't a boolean or menu ids locks every menu; a menus
  value that isn't an object locks every menu; a malformed or over-budget `hiddenCommands` entry
  closes every menu to third-party contributions; a malformed contributions menu key closes every
  menu; a malformed or over-budget `allow`/`deny` entry (or an empty `allow`) closes that menu.
  A closed menu is served as `{ deny: ["*"] }`. Other malformed entries are warned about and left
  out. A malformed `hidden` entry (one that isn't a valid id, has no colon, or is over the budget)
  closes the menu it names (`closed`, every menu when its menu id isn't readable), as rule 12 says.
- Per mount: each mounted app's `ProductMenusPolicy` (`workbenchScope.productMenus`, the
  standalone app's `standaloneProductMenus`) is built from its embed's `product.menus` over the
  build's and the server's, with the same settled signal as the layout. `useProductMenus` reads it.

Built (MN6 part 2, `web/src/menus/productMenuRules.ts`, `menuRegistry.ts`, `paletteContributions.ts`,
`shell/TitleBar.tsx`, `vscodeExtensions/commands.ts`, `keybindings.ts`):

- Layering per entry: the registry's own entries, then the configuration defaults and the product's
  `order` (a trusted rule, so it places third-party entries too), then the user's
  `workbench.menus.customizations`, then the product's `hidden`, `hiddenCommands`, `contributions`,
  `replace` and `lock`. `lock` (`true`, or menu ids, `*` patterns) reads the menu's customization
  without the user's value (`MenuRegistry.setCustomizations(all, withoutUser)`).
- `hidden` removes an entry from its menu (`<menuId>:<id>`, patterns on both). A closed menu hides
  every entry, Settings included. `hiddenCommands` removes a command from every menu, its submenus
  included, from both palettes' extension rows, and refuses to run: `CommandRegistry.execute`
  (every extension's call, a menu's run, a keybinding) throws with a warning. The shell's own
  built-in runs (`executeBuiltIn`) go through the same gate (part 8): a hidden built-in is refused,
  a replaced one runs its replacement. The one exception is `setContext`, which the shell writes
  itself and never routes. A hidden `omnigent.openSettings` is refused too.
- `replace`: a built-in command's entry takes the replacement's command in its place (its group
  and order), with the replacement owner's `when` and tooltip; the replacement's own entries in that
  menu give way. A replacement that isn't registered, or is itself hidden, hides the entry. The
  same mapping runs for `executeCommand` (`routeProductCommand`) and for the keybinding (the key
  runs the replacement; a hidden command's key passes on).
- `contributions`: a third party's entries in a menu must pass its `deny` list and, if set, its
  `allow` list, for the menu and for `"*"`. Built-in entries and the title bar's built-in commands
  are not filtered by it.
- Per mount: the policy comes from the drawing mount (`useWorkbenchScope().productMenus`) for the
  registry resolution (`MenuContext.product`), the palette rows (`useContributedPaletteCommands`,
  `runContributedPaletteCommand(command, scope)`), and the title bar (`TitleBar`, which filters its
  store by its own mount's policy). A run activates the drawing mount first, so the window's
  `executeCommand` and keybindings follow the active mount (`activeProductMenus`, as
  `ActiveProductLayoutPolicy` does for the layout).

Built (MN6 part 3, `web/src/menus/builtInRows.ts`):

- A palette row or ⌘K session row stands for a built-in command through its `builtIn` field, set where
  the row is registered (`shell/appCommands.ts`: New chat, Go to Inbox, Go to Automations, Go to
  Settings, both sidebar toggles, the View commands; `shell/quickPickAppCommands.ts`: Select theme;
  `shell/openSessionCommands.ts`: Share and Fork as `omnigent.session.share` and `.fork`, which MN5 will
  register; until then they are the ids the product names).
- `hiddenCommands` removes the row from both palettes. `replace` keeps the row in place with the
  replacement's title and icon, and runs the replacement in the mount that drew it; a replacement with
  no declared title (not registered) removes the row.
- The app shortcuts (new session, settings, sidebar toggles, the command palette) follow the same route
  in the mount whose key was pressed: a hidden command's key passes on, a replaced one runs the
  replacement. Stock: the same rows and handlers.

Built (MN6 part 4, the window-level stores per mount):

- The side bar's navigation and the title bar's contributed entries stay window-level, but each is a
  `ProductKeyedEntries` (`web/src/menus/productKeyedEntries.ts`): `snapshotFor(policy)` resolves the
  entries under a mount's own `product.menus` (one resolution per policy config, shared when the
  config is empty). The views service sets the resolver and refreshes on context keys, menus,
  customizations and registry changes (a product policy change included).
- The side bar draws its mount's entries (`useContributedNavigation(policy)`), applies the mount's
  `hidden` and `hiddenCommands` to the built-in rows (a `replace` draws the replacement in the row's place, and a
  third-party replacement must pass the menu's `contributions`),
  and a click resolves and runs under the mount's policy. The title bar draws and folds its mount's
  entries; its clicks already resolved under the mount.
- A rail view's title actions are resolved per mount when the mount's policy differs from the window's
  active one (`ViewsService.titleActions(viewId, mount)`, set through `setMountViewActions`); a run
  activates the drawing mount first. The active mount's snapshot is used as it is, so stock is the same.
- Feature palette rows carry the built-in command they stand for (`FeaturePaletteRow.builtIn`), and
  `useFeaturePaletteCommands` applies the mount's built-in row policy (hide, or replace in place).
  Mapped: the Files tree's sort orders (`omnigent.files.sortBy*`), show or hide hidden files
  (`omnigent.files.showHiddenFiles` or `hideHiddenFiles`, whichever the row shows now), and Reveal
  Active File (`omnigent.revealInFiles`). Not mapped (no built-in command): the workspace's panel,
  tab, history, side chat and full-screen commands and its shortcuts, the changes and pull request
  commit rows, the sidebar filter and saved view rows, the diff review, file, selection and
  code editor rows, and the files tree page's root rows.
- Open: a container's `viewContainer/title` actions are still the active mount's; the window's command gate (`hiddenCommands` on a run from
  a non-active mount) follows the active mount except for the rail view and title bar runs, which
  activate their mount first.

Fail-closed table (product `menus`):

| Malformed or over-budget input | Effect |
|---|---|
| `lock` not a boolean or menu ids; a list with a bad entry | every menu locked (no user hiding or order there) |
| `menus` not an object | every menu locked |
| `hidden` entry with a readable menu id (`<menu>:...`) | that menu hides all its entries |
| `hidden` entry with no readable menu id, or no colon | every menu hides all its entries |
| `hiddenCommands` entry | every menu closed to third-party contributions |
| `contributions` menu key, or a non-object menu value | every menu closed to third-party contributions (or that menu) |
| `allow`/`deny` entry bad or over budget, or an empty `allow` | that menu closed to third-party contributions |
| an unknown or misspelled key, or `hidden_commands` (snake_case) | every menu closed to third-party contributions |
| `hidden` past 200 entries | the menus of the rest hide all their entries |
| `hiddenCommands` past 200 entries | every menu closed to third-party contributions |
| `allow`/`deny` past 200 entries | that menu closed to third-party contributions |
| `replace` past 500 entries, or over budget | the built-in command is hidden (its replacement left out) |
| `order` past 500 items, or over budget | the item is hidden in its menu; past 500 menus, every menu hides all its entries |
| `closed` (the served form of a malformed `hidden`) | the menus it names hide all their entries |
| `order` rule (malformed), `replace` entry (malformed), other entries | left out with a warning |

Built (MN6 part 8, review fixes):

- A `closed` menu survives `/v1/info` and the last-known cache (the web accepts it on input).
- The product maps are null-prototype objects: a `__proto__`, `constructor` or `toString` key is
  data, and a menu's contributions are read with `Object.hasOwn`.
- Replacement chains refuse: a target that is itself replaced or hidden hides the item, and the
  router refuses the same chain for menus, palettes, keybindings and `executeCommand`. A
  third-party replacement target must pass the menu's `contributions` filter. A replacement's
  tone, tooltip and when come from its own registration, never the replaced built-in's.
- The user's `sidebar/navigation` hide and order are read lock-aware (`menuCustomizationUnder`),
  with or without an extension runtime.
- Behavior change: third-party handlers receive frozen plain-JSON args (a deep copy), so a handler
  that mutates its arguments no longer changes the caller's values.
- The menus policy has `settled()` and `whenSettled()` (menus plan batch B1): the last-known policy
  is the fail-closed baseline until the server answers (or its probe fails), and a command run waits
  for the answer (see "Settled gate" below). The keyed-entries cache keeps at most 16 resolved
  policies, and the side bar's navigation key includes `command` and `when`.

Built (menus batch B1, validation 2 fixes):

- Settled gate: `CommandRegistry.setGate(gate, awaitSettled)`. While the window's product menus
  policy hasn't settled, an extension's (or the shell's built-in) run waits for it and is routed
  under the policy it settles to, so a command the server now hides never runs under the last-known
  policy. Chosen over refusing: refusing would refuse every command on first load. A policy settles
  at once unless one of its sources holds a `menus` block (`holdsMenus`): a stock window (no product
  file, no product menus on `/v1/info`) never waits, whatever its probe does. A waiting host run gives
  up after `PRODUCT_MENUS_SETTLE_WAIT_MS` (the boot probe's 1.5 s) and runs under the last-known
  policy, the fail-closed baseline, since the probe itself has no timeout. A third party's run
  (validation 3) waits whenever the server hasn't answered, whatever the sources hold
  (`ProductMenusPolicy.answered`), so a product whose menus come only from the server holds it too;
  after `PRODUCT_MENUS_EXTENSION_WAIT_MS` (10 s) it is refused, not run under the last-known policy
  (fail closed; the extension can retry). Built-in extensions' callers count as the host, so stock
  (no third party) never waits. A failed probe settles the menus
  policy too (it had settled the layouts only). A run's arguments are copied before its wait.
  Open: a built-in run that doesn't go through the registry (a shortcut, a ⌘K row or a hotkey runs
  its own handler) doesn't wait, so in the first load of a product window with no last-known policy
  a command the server newly hides can still run before the answer.
- Review fixes (batch B1, review): the JSONC list edit skips a comment between an item and its
  comma (a removed item's comma was left behind, and the edit was refused), and the edit is kept
  only when it reads back as the list written; the composer's third-party "+" entries are disabled
  with the composer.
- `hiddenCommands` matches the command id without case (`Omnigent.Session.Delete` hides
  `omnigent.session.delete`): a case difference can only hide more, never less (fail closed).
- The command namespace: a third-party command id may not sit in a loaded (or declared) extension's
  namespace. The owner is the longest loaded extension id the id starts with, as `ownsCommand` and
  the setting keys decide (`commandIdProblem(owner, id, loaded)`, `CommandRegistry.setLoadedExtensions`).
- No recovery item (removed 2026-12-04, user decision): a closed menu hides every entry, and
  Settings stays reachable through its shortcut and ⌘K. There is no `omnigent.menus.recovery` key.
- ⌘K session rows: every row stands for its `omnigent.session.<action>` built-in (pin and unpin for
  `pin`, archive and unarchive for `archive`), and a replacement runs with the session (`{ sessionId }`).
  The desktop chords (⌥⌘P, ⇧⌘A, ⌥⌘F) run through the same route: a hidden one has no handler, a
  replaced one runs the replacement with the session (`builtInShortcut`, `HeaderConversationMenu`).
- A replacement keeps the replaced built-in's label: its title is exempt from the look-alike check
  against its own target only (another built-in's label is still refused).
- Session and project command hosts are per mount (keyed by the mount's scope, as its surfaces and
  product policy are): a run reaches its own mount's host, and the host's confirmations open in that
  mount. The pin command refuses at the cap and while a pin write saves, as the row's menu item does.
- The layout migration doesn't move the navigation hides while the product locks
  `workbench.view.hidden` (the slot stays, and doesn't apply); a list with comments in it keeps them
  when the migration adds or drops items (`editSettingsText`, `configuration/settingsDocument.ts`).

Not done in part 2 (left for the next part, or open):
- The window-level stores (the side bar's navigation, the view title actions, the title bar's
  store) are computed from the active mount's policy and re-computed when the active mount changes
  (`MenuRegistry.productChanged`). A mount that isn't active draws them under the active mount's
  hiding for the store, and each title bar filters by its own; the side bar's navigation and the
  view titles don't yet filter by their own mount. Two mounts with different hiding of a navigation
  item or a view title action therefore need the per-mount store (open).
- Built-in palette rows and shortcuts: done in part 3 (below).
- MN5 (session and project menus as built-in contributions) isn't on `extensible-ui` yet, so its
  command surfaces are not per mount here.

### Trusted-tier seam

- `builtInItem` (a host React control in a menu or toolbar: the Chat / Terminal segmented toggle,
  a model chip) and `builtInSubmenu` (a dynamic list: projects, grids, servers, editors), from an
  allowlisted host registry, built-ins only, as `builtInView` and the title bar's `builtInItem`.
- The trusted stage opens the same registry to products: Theia's `registerMenuNode` (a React
  node at a menu path) and `unregisterMenuAction` map to the registry's append, `replace` and
  `hidden`, so no second model.
- Third-party extensions stay plain data; a plain-data dynamic submenu provider for them is a
  later option (decision 13).

### Keybinding labels

One resolver, `lookupPrimaryKeybinding(command, context)`: the app's shortcut registry
(`lib/shortcuts/registry.ts`, a built-in command maps to its `ShortcutId`), then extension
keybindings, first whose `when` holds; drawn with `ContextMenuShortcut`/`DropdownMenuShortcut`
and in tooltips (`KeyboardShortcutTooltip`). Titles can't carry their own shortcut text (it is
drawn from the resolver only).

### Command Palette

- Every contributed command gets a ⌘K row (`Category: Title`, its icon, its keybinding) unless
  `commandPalette` hides it (`when`, `"false"`); `enablement` greys it with the host's
  "unavailable" state. A command that needs a menu's args (it declares
  `"omnigent.requiresArgs": true`, or VS Code's convention of being hidden from the palette) is
  hidden automatically.
- Rows from built-in commands keep today's palette registrations; the palette reads both stores.
  Per mount as today (`mountedSourceKey`).
- Both palettes show a row's provenance (its extension's name) beside its label.
- `>` command mode (`omnigent.quickOpen.commandMode`, off by default): a leading `>` lists only
  these rows and the host's commands, with no session search. The prefixes are the host's; an
  extension can open the palette (`workbench.action.quickOpen`, `showCommands`) but can't add a
  prefix or read what is typed.

### Embed and per mount

- The registry and the extension host stay one per window; evaluation and `product.menus`
  (per mount) are each mount's; `workbench.menus.customizations` is in the settings, per window
  as today.
- A menu runs its command in the mount that drew it: the mount activates first (layout L10), so
  window-level commands and the args agree.
- Menus portal into the mount's overlay root (`useOverlayRoot`).

### Security rules

| # | Rule |
|---|---|
| 1 | Title, icon, tooltip, `enablement` and `toggled` come from the command's owner (the longest loaded extension id it starts with); another extension's entry draws the owner's title and no tooltip of its own; host commands (`omnigent.*`, `workbench.*`) keep the host's |
| 2 | One entry per command per menu: the owner's entry wins, then a built-in's, never the first registered |
| 3 | In host menus a third party's entries draw after the built-in groups, in groups of their own, never interleaved (decision 4); a product may place them with `order` |
| 4 | Provenance: a third party's entry in a host menu shows its extension's name (decision 5) |
| 5 | Titles are plain text, single line, at most 80 characters, `\p{Cf}` and bidi controls stripped, no `$(icon)`, no markdown; tooltips plain text; a title equal (case-folded, confusables skeleton) to a built-in item's title in the same menu is refused; a third party's icon the host draws on a toolbar's own controls (`hostIcons`: `plus` on `chat/input`, `messages-square` on `chat/title` and `chat/selection`, `check` on `chat/message/title`, the viewer's `eye`, `eye-off`, `code`, `list`, `file-diff`, `search` and `folder-tree` on `editor/title`, the review toolbar's `list-tree`, `search`, `filter`, `arrow-down-wide-narrow` and `file-diff` on `scm/title`) is refused on that toolbar, and a product's replacement keeps its place and icon; a toast item reading like a host toast button ("Undo", "View archived", "Open", "Retry") is refused |
| 6 | `tone: "destructive"` and the `navigation` group of host toolbars are for built-ins; a third party has at most 2 inline items per toolbar |
| 7 | Caps: 20 entries per extension per menu, 200 per menu, 10 submenus per extension, depth 3, 1024-character `when` (existing); 5 toasts in flight per extension (past that a toast is not shown and resolves `undefined`); 3 `viewsWelcome` blocks per extension per host id |
| 8 | Ids: submenu ids start with the extension id; menu ids are host-registered; `omnigent.*` and `workbench.*` command ids reserved (existing) |
| 9 | Context keys: an extension's `setContext` may only write keys under its own id; host keys (`config.*`, `omnigent.*`, `view*`, the menus' keys) are refused (a deviation from VS Code: today an extension can overwrite or delete them, `contextKeys.ts:45-75`) |
| 10 | Args are frozen JSON copies of the documented shape; built-in commands validate them; destructive built-ins confirm in host UI whoever calls them, and a row command that deletes, runs, clones, pauses or dismisses confirms a third party's run in host UI (the host's own click path unchanged); commands that change the user's session (sign out, switch or add a server) and the host's toast buttons refuse extension callers |
| 11 | Welcome contents and toast messages: the existing settings markdown sanitizer (no images, HTML or reference definitions), command links only to registered commands; toast action titles as menu titles |
| 12 | Product `hidden`, `hiddenCommands` and `lock` fail closed (above) |
| 13 | Everything per mount: a menu opened in one embed never runs in another's context |

### Validation 1 rules

- Product lock: an unreadable lock fails closed (every menu hides all its entries). Step A made
  `omnigent.openSettings` (opens Settings in the mount that runs it) and
  `workbench.action.showCommands` (the Command Palette) real built-in commands, both hidden from
  the palette (`workbench/shellCommands.ts`). The title bar recovery item that drew while a
  product value failed closed was removed on 2026-12-04 (user decision): Settings stays reachable
  through its shortcut and ⌘K, and a stock Omnigent draws nothing new. A lock
  with no readable value fails closed too, as intended; a behavior change from the earlier MN3.
- Product default: a malformed product value fails closed for the menu it names (every menu, for
  a value that isn't an object), with a warning; a malformed product `order` rule is left out with
  a warning, and no menu fails closed for it. A valid product default is overridden by the user's
  value (layering by design: product defaults under the user's setting, so the user can always
  hide or reorder; a product wanting a fixed value uses the lock).
- Order rules: stored per owner (the trusted layers' rule, and each extension's own rule for its
  entries). For an entry, a trusted rule wins, then its owner's rule; another extension's rule
  for the entry never applies (it no longer blocks the owner's rule by registering first).
- The all-menus entry (`"*"`) hides in every menu, with or without the menu's own entry.
- Built-in host controls are refused as third-party titles in every menu: "Open in", "Files to
  include / exclude", "Toggle Primary Side Bar", "Toggle Secondary Side Bar", "Search or run a
  command", "Settings" (the account's Settings button; a third party's own "Settings" entry is
  refused too, a known false positive to revisit).
- Each chat toolbar and the composer refuse the titles its host controls draw on it, from the
  shared label constants the markup renders (`CHAT_MESSAGE_LABELS`, `CODE_BLOCK_LABELS`,
  `SELECTION_LABELS`, `CHAT_TITLE_LABELS`, `COMPOSER_LABELS`), and the icons of rule 5. The
  composer's `omnigent.chatInput.disabled` key disables the third-party buttons beside the "+"
  while the composer is disabled. A click re-checks its entry under the product policy of the mount
  that drew it (not the window's), so a mount's hide or replacement decides what runs there.
- `workbench.` and `omnigent.` command ids are reserved for built-in commands; the app's shortcut
  labels show only for a registered built-in command (`BUILT_IN_COMMAND_SHORTCUTS`); a built-in
  shortcut whose command isn't registered shows no label.
- Alt: a third party's `alt` must name a command it owns, and its title passes the same refusal as
  an entry's; a third party's non-alt entry naming a host command draws the host's title and runs
  the host command (owner's title rule and `executeCommand` allow it; kept on purpose).
- Command key labels: `cmd` is Meta off Mac (Ctrl+Alt+Y style labels follow the platform).
- Palette provenance: a row shows the extension's display name as its detail, or its id when the
  name reads as the product's. Its label is refused when it reads like a built-in row the palette
  lists now, or mixes scripts. The look-alike refusal applies to both palettes. "Extensions" is
  no longer a heading of the palette's "Recent" list; the provenance detail is the mitigation.
- Script mixing: a title mixing two scripts a reader can't tell apart (Latin with Greek,
  Cyrillic, Armenian, ...) is refused; Latin with CJK is allowed. Residual: two unlisted scripts
  in one title count as "Other" and aren't refused; the confusables table is a hand-kept subset.
- Context keys: a key under the id of any extension in the startup list is reserved to that
  extension, loaded or not yet (a shorter id can't write under a longer declared id).
- Toast text (`extension` notifications, progress titles, nav row errors) is capped at 500
  characters.

## Migration of each surface

| Today | Becomes | Milestone |
|---|---|---|
| `view/title`, `viewContainer/title`, `sidebar/navigation`, `titleBar/*` arrays | Menus of the registry; dropped groups become the "..." overflow; navigation's built-in `when` on the context key store | MN1, MN2 |
| ⌘K: host rows only | Plus contributed commands, `commandPalette` | MN4 |
| Session row, kebab, header menu, kanban card (`ConversationMenuItems`, `HeaderConversationMenu`) | `session/context` from `omnigent.sessions`; the two lists unify, places by `omnigent.sessionMenu` | MN5 |
| Project row, section header, filter | `project/context`, `conversations/section/title`; the filter stays host (a picker) | MN5 |
| Sessions "+" | `session/new` (a plain button while empty) | MN5 |
| Chat header buttons, phone menu | `chat/title` (the phone menu folds its items as the title bar's do) | MN7 |
| Message hover, error notice, selection popup, code block strip | `chat/message/title`, new `chat/message/context`, `chat/selection`, `chat/codeBlock/title` | MN7 |
| Composer "+" and toolbar | `chat/input/add`, `chat/input` (`composerAddActions.ts` as `enablement`) | MN8 |
| File row menu, Open In, file viewer, tree rows | `explorer/context`, `editor/title`, `editor/context`, `view/item/context` (`viewItem`, `inline`); Open In a `builtInSubmenu` | MN9 |
| Diff review file, folder, toolbar | `scm/resourceState/context`, `scm/resourceFolder/context`, `scm/title`; the sources' `fileActions` become `when` on `omnigent.diffSource` | MN10 |
| Workspace tabs, new tab, pane strip, terminal | `editor/title/context`, `workspace/newTab`, `terminal/title/context`, `terminal/context` | MN10 |
| Account menu, row menus (automations, workflows, grids, inbox) | `accounts/context` (servers as `builtInSubmenu`), `automation/context`, `workflow/context`, `grid/context`, `inbox/item/context` | MN11 |
| Settings sidebar | Built-in data list, product-hideable | MN11 |
| Empty states, toasts | `viewsWelcome` on host view ids; host toast actions as commands; `showInformationMessage(message, ...items)`, `showWarningMessage` | MN12 |

## Milestones

Each is one or more commits on a worktree of `extensible-ui`, landed as in the layout plan, with
review fixes in the same commit and an independent validation after MN4, MN8 and MN12 (each
finding fixed with a test, in its own commit). "0 px" means `verify.sh --screens --token-dump
--embed --compare verify/baselines` with the theming plan's tolerances; "menus identical" means
the MN0 menu dump.

| # | Milestone | Verified by |
|---|---|---|
| MN0 | Harness (`my-extensions/dev/verify/menus.py`, `--only-menus`): a menu dump `menus.json` (per screen and menu: items, groups, order, disabled, checked, shortcut labels, hooks) by opening each menu of the inventory on the mock backend; new screens with menus open (session row, header menu, project row, composer "+", message hover, code block, file row, tab, pane, account) in default light and dark; the fixture extension `verify/fixtures/menus-fixture` (`acme.menus-fixture`); baselines of today | Two runs: 0 px and identical dumps |
| MN1 | Registry (`web/src/menus/`): generic parse of any registered menu id, `alt`, `group@order`, nested submenus, `category`, `enablement`; owner and dedupe rules 1, 2, 7, 8; the four menus moved onto it; navigation's built-in `when` on the context key store; `setContext` ownership (rule 9) | Vitest: parse, sort, dedupe, caps, ownership, the old menus' tests unchanged; 0 px, menus identical |
| MN2 | Renderer: one `MenuView` for both Radix primitives (the `MenuComponents` bundle pattern of `Sidebar.tsx`), a toolbar with "..." overflow, `alt` on Alt, args and per-call context; keybinding resolver and labels; `data-menu`/`data-menu-item` hooks (`theme_hooks.md`) | Vitest and RTL; `--only-menus`: a fixture overflow entry in `view/title`, an `alt`, a keybinding label; 0 px |
| MN3 | User hiding and order, settings JSON only: `workbench.menus.customizations` with its schema (completion of menu, command and submenu ids, validation) in the settings JSON language service; `configurationDefaults` and product locks as planned; no new UI (user, 2026-11-30) | Vitest; `--only-menus`: a setting hiding and ordering entries, its completion and a problem in the settings JSON editor; 0 px |
| MN4 | Command Palette: contributed commands, `commandPalette`, `category`, `enablement`, automatic hiding of arg-only commands, both palettes | Vitest; `--only-menus`: the fixture's command in ⌘K with its keybinding, hidden by `when`; 0 px. Then validation 1 |
| MN5 | Sessions and projects: `omnigent.sessions`, `omnigent.projects`, `session/context`, `project/context`, `conversations/section/title`, `session/new`; built-in commands with args; `builtInSubmenu` (move to project, open in grid) | Vitest for each command; the existing `tests/e2e_ui/sessions/test_sidebar_context_menu.py`, `test_header_session_menu.py`, `test_archived_session_header_menu.py`, `test_export_chat_menu.py` sources unchanged; 0 px, menus identical; `--only-menus`: a fixture entry in the row and header menus receiving `{ sessionId }` |
| MN6 | Product menus: `product.menus` from the three sources, server block and `/v1/info` (`openapi.json`), per mount, layering, fail-closed rules, budgets | Vitest, `embed.test.tsx`; pytest `test_server_config.py`, `test_openapi_drift.py`; `--only-menus`: a product hides Share everywhere (menus, ⌘K, keybinding), replaces Fork, locks `session/context`, denies the fixture in one menu, two embeds with two policies |
| MN7 | Chat: `omnigent.chat` for `chat/message/title`, `chat/codeBlock/title` and `chat/selection` (`chat/message/context` held back: no message right-click menu); `chat/title`'s items live in `omnigent.sessions` (the table above, MN5), its host controls as `builtInItem`s; phone fold | Vitest and RTL; 0 px, menus identical; `--only-menus`: fixture entries with args |
| MN8 | Composer: `chat/input`, `chat/input/add` | `ComposerAddMenu.test.tsx` and `useComposerAddPaletteCommands.test.tsx` unchanged; 0 px. Then validation 2 |
| MN9 | Files and trees: `explorer/context`, `editor/title`, `editor/context`, `view/item/context` with `viewItem` and `inline`; Open In as `builtInSubmenu` | Vitest; `tests/browser_ui/files/test_open_in_menu.py` source unchanged; 0 px; `--only-menus`: a fixture tree's row action by `contextValue` |
| MN10 | Diff review, tabs, panes, terminal: `scm/*`, `editor/title/context`, `workspace/newTab`, `terminal/title/context`, `terminal/context` (Copy, Paste, Clear: a new menu, its own baseline) | Vitest; 0 px except the new terminal menu screen |
| MN11 | Account, row menus, settings sidebar list | Vitest; 0 px, menus identical |
| MN12 | Empty states and toasts: host `viewsWelcome` ids; `showInformationMessage`/`showWarningMessage`/`showErrorMessage` with items (VS Code's promise of the chosen item), host toast actions as commands | Vitest; 0 px; `--only-menus`: a fixture toast's button and a welcome on the new session landing. Then validation 3 |
| MN13 | API docs and typings: the mapping rows, every menu's keys and args in `vscode_style_extensions.md`, vendored `omnigent.d.ts`, `theme_hooks.md` | Typings check; docs review |
| MN14 | DevHub's menus in `my-extensions/dev`: the Chat / Terminal toggle in `chat/title` (a `builtInItem` until the trusted tier, or two toggled commands), the design's hidden items through the product default (`dev/product.json` `settings.defaults`: an extension's `configurationDefaults` hides only its own entries) | `--only-menus` DevHub checks; `devhub-*` baselines; side-by-sides |

Order: MN0 > MN1 > MN2 > MN3 > MN4 > MN5 > MN6; MN7 to MN12 need MN6 (each adds product checks
for its menus) and are otherwise independent; MN13 follows each; MN14 needs MN7.

## Risks

| Risk | Mitigation |
|---|---|
| `Sidebar.tsx` (8900 lines) and `pages/ChatPage.tsx` (5400) hold the largest menus | Move item lists, not markup, first (the bundle pattern already shares one body); 0 px and the menu dump per commit |
| Availability logic lives in models and closures (`canStop`, `isOwner`, flags) | Each surface sets context keys from its model; the models stay the source; tests compare the menu dump |
| Duplicated lists today (sidebar vs header session menus) differ on purpose in places | One menu with `omnigent.sessionMenu` keys reproduces each place's list; the dump proves it |
| Args to built-in commands widen what an extension can do (`delete` any session by id) | Host confirmation for destructive commands, server authorization unchanged, `hiddenCommands` for products |
| Context key ownership (rule 9) breaks an extension that sets host keys | None of the vendored ones do; a warning names the key |
| Third-party items crowding host menus | Rules 3 to 7, product `contributions` |
| Radix menu focus and portals per mount | The renderer is the one place; the existing `useOverlayRoot`; the e2e menu tests' sources kept |
| ⌘K growing with every contributed command | `commandPalette` `when`, automatic hiding of arg-only commands, the existing search |
| Keybinding labels disagreeing with what a key does | One resolver used by dispatch and labels |
| Scope creep into pickers and slash commands | Non-goals; decision 14 |

## Decisions for the user

Accepted 2026-11-30, all 20 recommended options (a); decisions 7 and 20 changed the same day to
settings JSON only, no new UI affordances (user, 2026-11-30).

1. **Omnigent-only menu ids.** (a) VS Code's style without a prefix (`session/context`,
   `chat/message/title`), documented as Omnigent's; (b) prefixed (`omnigent/session/context`).
   Recommend (a): it reads like VS Code's and the host registers every id, so no clash.
2. **One session menu or several.** (a) One `session/context` for the row, its "...", the chat
   header's session menu and the kanban card, with an `omnigent.sessionMenu` key for the place;
   (b) separate ids per place (`session/context`, `session/title`). Recommend (a): one
   contribution reaches every place, as VS Code's `explorer/context` does.
3. **Chat menu ids.** (a) Omnigent `chat/*` ids; (b) VS Code's proposed chat menu ids where
   similar. Recommend (a): VS Code's chat menus are proposed API and keep changing.
4. **Third-party placement in host menus.** (a) After the built-in groups, in their own groups,
   unless a product's `order` places them; (b) free interleaving by `group` (VS Code). Recommend
   (a): it stops a contributed "Delete" next to the real one.
5. **Provenance hint.** (a) A third party's entry in a host menu shows its extension's name
   (secondary text in menus, the tooltip in toolbars); (b) none, as VS Code. Recommend (a).
6. **Content in args.** (a) Ids only, content through the API, except where the gesture is the
   content (`chat/codeBlock/title`'s `code`, `chat/selection`'s `text`); (b) ids only everywhere;
   (c) content everywhere (message text). Recommend (a).
7. **User hiding.** Settings JSON only, no new UI affordances (user, 2026-11-30): hiding and
   order on every menu and toolbar in `workbench.menus.customizations`, schema-backed, no
   gestures and no layout state store. Was: (a) Hide on every menu and toolbar, gestures in
   layout state, defaults and order in the settings JSON; (b) VS Code's: toolbars only, layout
   state only.
8. **Reordering.** (a) Only through the setting (`group@order` per item); (b) also drag in
   toolbars. Recommend (a), as VS Code.
9. **Extension commands in ⌘K.** (a) Every contributed command, unless `commandPalette` hides it
   (VS Code); (b) opt in per command. Recommend (a).
10. **Product replace.** (a) `replace` maps a built-in command to a product's in place
    (menus, ⌘K, keybindings); (b) hide and add only. Recommend (a): Theia's unregister and
    register in one step, and a product keeps the built-in's position.
11. **Product lock.** (a) `lock` (all or per menu): no user hiding or order, stored choices not
    read, malformed means locked; (b) no lock. Recommend (a).
12. **Product contribution filter.** (a) `contributions` per menu with `allow`/`deny` extension
    patterns, default allow; (b) none. Recommend (a).
13. **Dynamic submenus.** (a) Host-drawn `builtInSubmenu` kinds, built-ins only (the trusted
    seam); (b) also a plain-data provider API for third parties now. Recommend (a), (b) later.
14. **Slash commands and composer pickers.** (a) Out of scope (data pickers; slash commands are a
    later chat contribution); (b) menus now (`chat/input/slash`). Recommend (a).
15. **Settings sidebar.** (a) A built-in data list a product can hide sections of, no third-party
    sections (settings are the settings JSON); (b) leave it hard-coded. Recommend (a).
16. **Toast actions.** (a) VS Code's `showInformationMessage(message, ...items)` (and warning,
    error), host toast actions as commands, no menu id; (b) a `notification/actions` menu.
    Recommend (a).
17. **Native desktop menu.** (a) Reserve `menuBar/*` only; (b) build it on the registry now.
    Recommend (a).
18. **Hunk actions.** (a) Reserve `scm/change/title` until hunk actions exist; (b) build hunk
    actions in this stage. Recommend (a).
19. **Context key ownership.** (a) Extensions may write only keys under their own id (rule 9,
    a deviation from VS Code); (b) any key, as VS Code and today. Recommend (a): host keys gate
    built-in items and product-visible state.
20. **Customize affordance in context menus.** Settings JSON only, no new UI affordances (user,
    2026-11-30): no "Customize menu..." row, no "Hide" on right-click, no reset commands. Was:
    (a) a "Customize menu..." row and "Hide" on toolbar buttons' right-click; (b) a hover "Hide"
    on every row.
