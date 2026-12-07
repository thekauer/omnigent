# Menus follow-up plan: dynamic submenus for extensions

Status: Dropped (user decision 2026-12-07). Kept for reference.
The workspace switcher and app grid were design-bundle items the user never asked for; the account hover card was already skipped. Nothing left that the user needs.

Proposed, not yet reviewed. Nothing here is implemented. It follows Stage 3
([menus_plan.md](menus_plan.md)) and takes over the DevHub needs of the parked Stage 6
([trusted_tier_plan.md](trusted_tier_plan.md)). The extension API is
[vscode_style_extensions.md](vscode_style_extensions.md); stable selectors are
[theme_hooks.md](theme_hooks.md). Line numbers are from `4326e9c963`.

## Stock parity

Stock Omnigent (no extension, no product file) looks and behaves as upstream's merge base
`8761ccdae8`, held by `verify.sh --stock`. A dynamic submenu draws only when an extension
contributes one. The new `activityBar/global` menu draws nothing without entries (and the
activity bar itself is `hidden` by default in stock, layout L4). No Settings rows, palette rows,
dialogs or other stock controls are added.

## Status

The durable state to resume from. Update it in the same commit that lands each milestone.

| # | State | Notes |
|---|---|---|
| Plan | Dropped | 2026-12-07 (user): the workspace switcher and app grid were design-bundle items the user never asked for. |
| MF1 to MF3 | Not started | |

## Context

- Roadmap: platform stages done through Menus (theming, layout, menus); Stage 5 (product config, [product_config_plan.md](product_config_plan.md)) skipped; Stage 6 (the trusted React tier, [trusted_tier_plan.md](trusted_tier_plan.md)) parked; the menus follow-up ([menus_followup_plan.md](menus_followup_plan.md)) dropped (user decisions 2026-12-07). Current work is dev plugin features (chunk 2, `my-extensions/designs/dev-plugin-chunk2-plan.md`).
  Stage 6's only drivers were three DevHub pieces: the workspace switcher, the app grid and the
  account hover card. All three are dropped by the user.
- Scope: menus plan decision 13's deferred option (b), a plain-data dynamic submenu provider for
  extensions; the cheapest answer for the hover card; a verdict on each remaining "not matched"
  DevHub item that needs no React.
- User rules: stock stays upstream's (`--stock`); customization is JSON or extensions, never new
  stock UI; VS Code models and names; generic (no deployment-specific names in the fork); lighter
  checks (targeted tests per milestone, the full suite and screens once per batch, one quick
  review).
- Runtime: the user's dev server (`my-extensions/bin/omni-ui`) proxies one backend and sessions
  run the released CLI, so only web changes (and the plugin's Node part) take effect. This
  follow-up is web only.

## Findings

| Topic | Where | What it means here |
|---|---|---|
| Static submenus | `web/src/menus/menuItems.ts` (`SubmenuContribution` 758, caps 767-769); drawn by `menus/MenuView.tsx` (`items`) and, in toolbars, `vscodeExtensions/viewsService.ts` `menuActions` (927: the submenu becomes a button whose `items` open a dropdown, `shell/railViews.ts` 82) | Entries are fixed at load. A submenu entry's command gets only the surface's args (none in `viewContainer/title`), so "one row per workspace" can't be data today |
| Dynamic lists | `builtInSubmenu` (`menuItems.ts` 755, 837-846; `menuRegistry.ts` 170, 732): host kinds `servers`, `moveToProject`, `openInGrid`, `projectMove`, `runWorkflow`, `openIn`, each drawn by its surface's own `switch` (`shell/SidebarServerPicker.tsx` 342, `shell/Sidebar.tsx` 5885) | Built-ins only. Menus plan decision 13 chose this and left a plain-data provider for later |
| `viewContainer/title` | `shell/ViewContainerTitleActions.tsx`, drawn in the side bar header (`Sidebar.tsx` ~1650) | Icon buttons only (a missing icon draws `puzzle`), the rest in "..."; a third party gets 2 inline (`MAX_THIRD_PARTY_INLINE_ITEMS`). DevHub already puts the right panel's Expand and Close here |
| `activityBar/global` | `MenuIds` (`menuItems.ts` 335) has no activity bar menu; `shell/ActivityBar.tsx` 154 draws `SidebarServerPicker placement="activitybar"` (the Accounts avatar and the Manage gear) at the bottom as host JSX | Doesn't exist. The trusted plan reserved the id; nothing implements it |
| Workspace list: host | `SidebarServerPicker.tsx` 138-165: `getServerPicker()` only in the native shell (`supportsNativeServerPicker`, `lib/nativeBridge.ts`); in a browser `currentOriginPicker()`, the page's origin with no recents | In the user's browser the list has one entry (the dev server's origin). Switching is native only and refused to extension callers (menus security rule 10). Not usable |
| Workspace list: plugin | `my-extensions/dev/src/node/extension.js`: the Node part already answers browser `executeCommand` calls (`thekauer.dev.listArclets`); `omni-ui` exports the backend as `OMNIGENT_URL` | The Node part can read the workspace CLI's profile file (hosts and profile names, never tokens) and knows the current backend. This is the usable source |
| Opening links | `vscodeExtensions/envApi.ts` (52, 83-101), typed in `omnigent.d.ts` 1173-1181 | `omnigent.env.openExternal` opens any http(s) URL during a user gesture; a menu pick is one. The older `navigation.openExternal` (host-returned URLs only) isn't needed |
| Account item | `SidebarServerPicker.tsx` 409-410 | `aria-label` names the user and the server; the native `title` is the server's description (name and address) |

### The remaining "not matched" DevHub items

| Item | Today | Verdict |
|---|---|---|
| Projects filter | The host's session filter (`SessionFilterMenu`, `Sidebar.tsx` 4938, `list-filter` icon) is on the Projects header only while the server's `sidebar_grouping_ui` feature is on (4235), otherwise on the Sessions header (4445). No command opens it | Drop. It is a server feature's placement of host JSX; with the feature on it already matches |
| Right panel "+" | The classic rail has no "add a tab" action; the "+" exists only in the workspace tabs (`workspace_sidebar_v2`, `shell/workspaceTabs/NewTabMenu.tsx`) | Drop. Nothing to run |
| Refresh on Agents | No refresh command; the tree is live | Drop |
| Refresh on pull requests | The view draws its own Refresh (`builtinExtensions/omnigent.pull-requests/pullRequestsModel.ts` 238-244) | Already there. A `view/title` entry can't replace it: `omnigent.pullRequests.refresh` needs a session id and `view/title` passes none |
| Always-on Back and Forward | `shell/SidebarHeaderActions.tsx` 151-154 hides the pair until there is history; only a `data-testid`, no stable hook | This follow-up, smallest form: a `data-slot="history-navigation"` hook (`theme_hooks.md`); DevHub's stylesheet keeps the pair shown (disabled without history). Attribute only, so stock is unchanged |
| Canvas icon | `builtinExtensions/omnigent.canvas/package.json` 21 (`layout-dashboard`) | Drop. DevHub hides Canvas (MN14: its navigation entry and its container) |

## Model

### Dynamic submenus

A `contributes.submenus` entry marked `"omnigent.dynamic": true` gets its rows from the
extension at each open. Placement, `when`, order, hiding (`workbench.menus.customizations`) and
product rules are the existing submenu's.

```jsonc
"contributes": {
  "submenus": [
    { "id": "thekauer.dev.workspaces", "label": "Workspaces", "icon": "building-2", "omnigent.dynamic": true }
  ],
  "menus": {
    "viewContainer/title": [
      { "submenu": "thekauer.dev.workspaces", "when": "viewContainer == omnigent.conversations", "group": "navigation@1" }
    ]
  }
}
```

```ts
window.registerSubmenuItemProvider(submenuId: string, provider: {
  provideSubmenuItems(token: CancellationToken): SubmenuItem[] | Thenable<SubmenuItem[]>;
}): Disposable;

interface SubmenuItem {
  title: string;
  icon?: string;     // rail icon allowlist
  command: string;   // one of the provider's own commands
  args?: unknown;    // JSON, passed as the command's first argument
  checked?: boolean; // drawn as the existing toggled row
  enabled?: boolean;
  group?: string;    // separators between groups
}
```

- Called when the submenu opens, never cached; the rows draw with the existing renderers
  (`MenuView`, the toolbar button's dropdown). Until it answers, one disabled "Loading" row; past
  3 seconds or on a throw, one disabled "Couldn't load" row and a line in the extension's
  diagnostics. Without a registered provider the entry isn't drawn.
- The provider is registered by the `browser` entry; it may ask the extension's Node part through
  `executeCommand`.

| Rule (menus plan) | For dynamic rows |
|---|---|
| 1, owner-only | `command` must be one the provider's extension declares in its `contributes.commands`. Host commands (`omnigent.*`, `workbench.*`) and other extensions' are dropped with a warning, so a row can't be a second "Sign out" |
| 5, titles and look-alikes | Plain text, one line, at most 80 characters, `\p{Cf}` and bidi controls stripped; a title whose skeleton matches a host label or built-in title of the menu holding the submenu is dropped; the menu's `hostIcons` are refused |
| 7, caps | 50 rows per open (the rest dropped, warned once); depth 1 (a row can't be a submenu); `args` at most 4 KB as JSON, passed as a frozen copy |
| 4, provenance | Unchanged: the submenu's trigger shows the extension's name in host menus and toolbars; its rows don't repeat it |
| 6, inline | The trigger counts as one of the extension's 2 inline items |
| 13, per mount | Resolved per open in the mount that drew it; a pick runs `executeCommand(command, args)` there, inside the click, so `env.openExternal` sees the gesture |

### `activityBar/global`

A host menu id, toolbar kind, no args, the window's context keys. `ActivityBar.tsx` draws its
entries above the Accounts item, as activity bar sized icon buttons (a submenu opens to the
right), only when it has entries. The name is VS Code's global activity area (Accounts and
Manage). Decision 4.

### DevHub in `my-extensions/dev`

| Piece | How |
|---|---|
| Workspace switcher | Dynamic submenu `thekauer.dev.workspaces` in the Sessions container's `viewContainer/title`. The provider calls a Node command `thekauer.dev.listWorkspaces`: hosts from the CLI profile file, deduplicated, labelled by a `thekauer.dev.workspaces` setting (host to label), the backend in `OMNIGENT_URL` checked. A pick runs `thekauer.dev.openWorkspace({ url })`, which calls `env.openExternal` (decision 2) |
| App grid | Dynamic submenu `thekauer.dev.apps` (`grip` icon) in `activityBar/global`; rows from a `thekauer.dev.appGrid.apps` setting (`[{ title, icon, url }]`); a pick runs `thekauer.dev.openApp({ url })` |
| Back and Forward | The DevHub stylesheet shows `[data-slot="history-navigation"]` always |
| Account hover card | Decision 5 |

## Milestones

| # | Scope | Verified by |
|---|---|---|
| MF1 | Host: `"omnigent.dynamic"` submenus, `window.registerSubmenuItemProvider`, rows in `MenuView` and the toolbar dropdown (`viewsService.menuActions`, `ExtensionRailView` `ActionList`), the rules above; `omnigent.d.ts` typings; the Menus reference in `vscode_style_extensions.md`; the `acme.menus-fixture` gets a dynamic submenu | Vitest (owner-only, look-alikes, caps, frozen args, timeout, no provider draws nothing); `--only-menus` fixture checks; `--stock` 0 px |
| MF2 | Host: the `activityBar/global` menu (if decision 4 is (a)); the `history-navigation` hook in `theme_hooks.md` | Vitest; `--only-layout` and `--only-menus`; `--stock` 0 px |
| MF3 | DevHub: the switcher, the app grid, the Back and Forward rule, decision 5's choice; the my-extensions README; this plan's status | `cd dev && timeout 300 node --test`; the DevHub `--only-menus` checks. Once for the batch: the full vitest suite, the screens with `devhub-*` recaptured, `--stock`, one quick review |

## Risks

| Risk | Mitigation |
|---|---|
| A slow or throwing provider stalls a menu | 3 second timeout, a disabled row, diagnostics; the rest of the menu draws at once |
| Dynamic titles skip the load-time look-alike check | The same check (`titleSkeleton`) runs at each open |
| A pick loses the user gesture before `openExternal` | DevHub's commands open from their args at once, with no await first; documented in the typings |
| The page sees the CLI profile file | The Node part returns hosts and labels only |
| Scope creep (nested or everywhere dynamic menus) | Depth 1, only where static submenus already go |

## Decisions for the user

1. **Provider API.** (a) `window.registerSubmenuItemProvider(id, provider)` for a
   `contributes.submenus` entry marked `"omnigent.dynamic": true`, called at each open, plain-data
   rows; (b) the submenu entry names a command that returns the rows
   (`"omnigent.itemsCommand"`), no new API function. Recommend (a): VS Code's provider pattern,
   and the manifest says which submenus are dynamic.
2. **Workspace list and pick.** (a) The plugin's Node part lists the hosts in the CLI profile
   file, labels from a `thekauer.dev.workspaces` setting, the current backend checked; a pick
   opens that workspace in a new tab; (b) a hand-kept list in that setting only; (c) a pick
   restarts the dev server against the chosen workspace. Recommend (a): the browser's host list
   holds only the dev server's origin, and switching the proxy target is not a menu's job.
3. **Switcher look.** (a) An icon button like every `viewContainer/title` action, the current
   workspace in its tooltip and checked in the list; (b) the design's text label (the current
   name and a chevron): a dynamic submenu may supply a short plain-text label for its trigger in
   `viewContainer/title`. Recommend (a): no new rendering; (b) can follow if the icon reads
   poorly.
4. **App grid placement.** (a) A new `activityBar/global` menu above Accounts, drawn only when
   filled; (b) beside the switcher in the side bar header, no new menu. Recommend (a): it keeps
   the rail-only look (2026-12-01) and is VS Code's global activity area.
5. **Account hover card.** (a) Skip it: the account item's native tooltip already shows the
   server (name and address) and its menu the account; (b) a richer native tooltip (the user on
   a first line, then the server), behind a settings JSON key that is off in stock. Recommend
   (a).
