// `contributes.icons` (VS Code's contribution point, with SVG files instead of icon fonts):
// `{ "<extension id>.<name>": { description, default: "<relative .svg path>" } }`. Pure, so
// the dev plugin (which serves the files) and the page (which draws them) read it alike.
// The page names such an icon anywhere an icon name goes; see shell/railViewIcons.ts.

import { normalizeExtensionPath } from "../theme/themeContributions.ts";

/** Caps on one extension's contributed icons. */
export const ICON_CONTRIBUTION_LIMITS = {
  /** Icons one extension may declare; the rest are left out. */
  count: 32,
  /** Bytes of one icon's SVG file (before and after sanitizing). */
  bytes: 16 * 1024,
  description: 120,
} as const;

/** The name after `<extension id>.`: lower case, digits and dashes. */
const ICON_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

export interface IconContribution {
  /** `<extension id>.<name>`, as views, items and menus name it. */
  readonly id: string;
  readonly description: string | undefined;
  /** The SVG file, normalized (`icons/a.svg`). */
  readonly path: string;
}

/**
 * Checks `contributes.icons`. An id must be the extension's own (`<extension id>.<name>`)
 * and not a host icon name; `default` must be an `.svg` file inside the extension (icon
 * fonts are not supported). Problems are warnings and leave the icon out.
 *
 * @param isHostIcon The host's own icon names, which a contributed icon may never take.
 */
export function parseIconContributions(
  extensionId: string,
  raw: unknown,
  isHostIcon: (name: string) => boolean = () => false,
): { icons: IconContribution[]; warnings: string[] } {
  const warnings: string[] = [];
  const icons: IconContribution[] = [];
  if (raw === undefined) return { icons, warnings };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    warnings.push('"contributes.icons" must be an object of icon ids');
    return { icons, warnings };
  }
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > ICON_CONTRIBUTION_LIMITS.count) {
    warnings.push(
      `contributes.icons: more than ${ICON_CONTRIBUTION_LIMITS.count} icons; the rest are left out`,
    );
  }
  for (const [id, entry] of entries.slice(0, ICON_CONTRIBUTION_LIMITS.count)) {
    const where = `contributes.icons[${JSON.stringify(id.slice(0, 80))}]`;
    const prefix = `${extensionId}.`;
    if (!id.startsWith(prefix) || !ICON_NAME.test(id.slice(prefix.length))) {
      warnings.push(`${where}: the id must be "${extensionId}.<name>" (a-z, 0-9, -)`);
      continue;
    }
    if (isHostIcon(id)) {
      warnings.push(`${where}: "${id}" is a host icon name`);
      continue;
    }
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      warnings.push(`${where} must be an object`);
      continue;
    }
    const record = entry as Record<string, unknown>;
    if (typeof record.default === "object" && record.default !== null) {
      warnings.push(`${where}: icon fonts are not supported; "default" must name an .svg file`);
      continue;
    }
    const path = normalizeExtensionPath(record.default);
    if (path === undefined || !path.toLowerCase().endsWith(".svg")) {
      warnings.push(`${where}: "default" must be a relative path to an .svg file in the extension`);
      continue;
    }
    const description =
      typeof record.description === "string" && record.description.trim() !== ""
        ? record.description.trim().slice(0, ICON_CONTRIBUTION_LIMITS.description)
        : undefined;
    icons.push(Object.freeze({ id, description, path }));
  }
  return { icons, warnings };
}
