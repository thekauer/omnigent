# Extension icons (`contributes.icons`)

Status: done. Extensions declare their own icons, as VS Code's `contributes.icons`:

```json
"contributes": {
  "icons": {
    "acme.tools.swap": { "description": "A swap", "default": "./icons/swap.svg" }
  }
}
```

- The id is `<extension id>.<name>` (`a-z`, `0-9`, `-`), so it never takes a host icon name.
  Every field that takes an icon name takes it as written, without VS Code's `$(...)`:
  views, view containers (the activity bar), tree items, menus and title actions, quick
  picks, composer items and groups, title bar items. Session header items draw no icons.
- Format: SVG files shipped in the extension, not VS Code's icon fonts
  (`{ fontPath, fontCharacter }`), because the brand asset pipeline already sanitizes SVG
  from an allow-list and serves it under the strict asset CSP; a font would need a second
  parser and `@font-face` per extension for no gain.
- Served like brand images (`/__omnigent/extension-assets/<id>/<hash>/<path>`): `.svg`
  only, at most 16 KiB, at most 32 per extension. Drawn as a mask over `currentColor`, so
  icons are monochrome and follow the theme.
- Refused (with a warning, the name then falls back as an unknown one): another extension's
  id prefix, an id already contributed, a font `default`, a path outside the extension, a
  file the sanitizer rejects. Composer items still may not wear the host chips' icons.
- Names resolve when a contribution is read: another extension's icon works once that
  extension loaded first; an edited SVG shows when its surface next renders.
- Code: `vscodeExtensions/iconContributions.ts` (parsing), `theme/brandAssets.ts`
  (`checkIconFile`), `shell/railViewIcons.ts` (registry and drawing), `vscodeExtensions/host.ts`
  (registered before the extension's other contributions are parsed).
