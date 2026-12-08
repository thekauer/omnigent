// The icons extension views may name, by lucide's kebab-case names (and `github`, the
// host's GitHub mark). An allowlist keeps the bundle to these icons and lets the host
// refuse anything else. Extensions add their own SVG icons (`contributes.icons`), named
// `<extension id>.<name>`; those register below and draw as a mask in currentColor.

import { createElement, forwardRef } from "react";
import { GitHubIcon } from "@/components/icons/IntegrationIcons";
import { isHostAssetUrl } from "@/theme/hostAssetUrl";
import type { IconContribution } from "@/vscodeExtensions/iconContributions";
import {
  ArrowDownAZIcon,
  ArrowDownUpIcon,
  ArrowDownWideNarrowIcon,
  BookOpenIcon,
  BotIcon,
  CheckIcon,
  ClockIcon,
  CloudOffIcon,
  Code2Icon,
  CompassIcon,
  EyeIcon,
  EyeOffIcon,
  FileClockIcon,
  FileDiffIcon,
  FileIcon,
  FilesIcon,
  FileTextIcon,
  FileTypeIcon,
  FilterIcon,
  FlagIcon,
  FlaskConicalIcon,
  FolderIcon,
  FolderTreeIcon,
  GitBranchIcon,
  GitCompareIcon,
  GitPullRequestIcon,
  InboxIcon,
  LayoutDashboardIcon,
  ListChecksIcon,
  ListIcon,
  ListTreeIcon,
  type LucideIcon,
  type LucideProps,
  MaximizeIcon,
  MessageCirclePlusIcon,
  MessagesSquareIcon,
  MinimizeIcon,
  MoonIcon,
  NetworkIcon,
  PaletteIcon,
  PanelLeftIcon,
  PanelRightIcon,
  PaperclipIcon,
  PlusIcon,
  PuzzleIcon,
  RefreshCwIcon,
  RocketIcon,
  ScanSearchIcon,
  SearchIcon,
  SettingsIcon,
  TicketIcon,
  Trash2Icon,
  UserRoundIcon,
  WalletIcon,
  WorkflowIcon,
  XIcon,
} from "lucide-react";

/**
 * The host's GitHub mark (IntegrationIcons' simple-icons glyph, the same mark as the Pull
 * Requests tab's but with no `<title>`, so a row's text and name stay its own) where a
 * lucide icon goes: in currentColor, hidden from assistive tech like lucide's; the class,
 * style and size pass through, lucide's stroke props don't apply.
 */
const GithubIcon: LucideIcon = forwardRef<SVGSVGElement, LucideProps>(function GithubIcon(
  { className, style, size },
  // IntegrationIcons' marks are function components (React 18): no ref to forward.
  _ref,
) {
  return createElement(GitHubIcon, {
    className,
    style,
    ...(size === undefined ? {} : { size }),
  });
});

export const RAIL_VIEW_ICONS: Readonly<Record<string, LucideIcon>> = Object.freeze({
  "arrow-down-a-z": ArrowDownAZIcon,
  "arrow-down-up": ArrowDownUpIcon,
  "arrow-down-wide-narrow": ArrowDownWideNarrowIcon,
  "book-open": BookOpenIcon,
  bot: BotIcon,
  check: CheckIcon,
  clock: ClockIcon,
  "cloud-off": CloudOffIcon,
  code: Code2Icon,
  compass: CompassIcon,
  eye: EyeIcon,
  "eye-off": EyeOffIcon,
  file: FileIcon,
  "file-clock": FileClockIcon,
  "file-diff": FileDiffIcon,
  "file-text": FileTextIcon,
  "file-type": FileTypeIcon,
  files: FilesIcon,
  filter: FilterIcon,
  flag: FlagIcon,
  "flask-conical": FlaskConicalIcon,
  folder: FolderIcon,
  "folder-tree": FolderTreeIcon,
  "git-branch": GitBranchIcon,
  "git-compare": GitCompareIcon,
  "git-pull-request": GitPullRequestIcon,
  github: GithubIcon,
  inbox: InboxIcon,
  "layout-dashboard": LayoutDashboardIcon,
  list: ListIcon,
  "list-checks": ListChecksIcon,
  "list-tree": ListTreeIcon,
  maximize: MaximizeIcon,
  "message-circle-plus": MessageCirclePlusIcon,
  "messages-square": MessagesSquareIcon,
  minimize: MinimizeIcon,
  moon: MoonIcon,
  network: NetworkIcon,
  palette: PaletteIcon,
  "panel-left": PanelLeftIcon,
  "panel-right": PanelRightIcon,
  paperclip: PaperclipIcon,
  plus: PlusIcon,
  puzzle: PuzzleIcon,
  "refresh-cw": RefreshCwIcon,
  rocket: RocketIcon,
  "scan-search": ScanSearchIcon,
  search: SearchIcon,
  settings: SettingsIcon,
  ticket: TicketIcon,
  "trash-2": Trash2Icon,
  "user-round": UserRoundIcon,
  wallet: WalletIcon,
  workflow: WorkflowIcon,
  x: XIcon,
});

/** Shown for a view whose icon is missing or not on the allowlist. */
export const DEFAULT_RAIL_VIEW_ICON: LucideIcon = PuzzleIcon;

/** A file an extension's manifest names, as the dev plugin serves it. */
export interface ContributedIconFile {
  kind: string;
  url?: string;
  type?: string;
}

interface ContributedIconEntry {
  readonly extensionId: string;
  readonly path: string;
  /** The sanitized SVG's URL; undefined after an edit the dev plugin refused. */
  url: string | undefined;
  readonly Icon: LucideIcon;
}

const contributedIcons = new Map<string, ContributedIconEntry>();

function servedIconUrl(file: ContributedIconFile | undefined): string | undefined {
  return file?.kind === "asset" && file.type === "image/svg+xml" && isHostAssetUrl(file.url)
    ? file.url
    : undefined;
}

/**
 * A contributed icon where a lucide icon goes: an empty `<svg>` (so the host's svg sizing
 * rules apply) painted in currentColor through the icon as a mask, so only its shape shows
 * and themes still apply. Its URL is looked up when drawn, so an edited file shows.
 */
function contributedIconComponent(id: string): LucideIcon {
  const Icon = forwardRef<SVGSVGElement, LucideProps>(function ContributedIcon(
    { className, style, size },
    ref,
  ) {
    const url = contributedIcons.get(id)?.url;
    if (url === undefined) {
      return createElement(DEFAULT_RAIL_VIEW_ICON, { ref, className, style, size });
    }
    const mask = `url("${url}")`;
    return createElement("svg", {
      ref,
      className,
      width: size ?? 24,
      height: size ?? 24,
      viewBox: "0 0 24 24",
      "aria-hidden": true,
      focusable: "false",
      "data-contributed-icon": id,
      style: {
        ...style,
        backgroundColor: "currentColor",
        maskImage: mask,
        WebkitMaskImage: mask,
        maskSize: "contain",
        WebkitMaskSize: "contain",
        maskRepeat: "no-repeat",
        WebkitMaskRepeat: "no-repeat",
        maskPosition: "center",
        WebkitMaskPosition: "center",
      },
    });
  });
  Icon.displayName = "ContributedIcon";
  return Icon;
}

/**
 * Registers an extension's `contributes.icons` with the files the dev plugin served for
 * them. A host icon name, an id another extension holds, or a file that was not served
 * (refused by the sanitizer, too large, missing) is left out with a warning, so names
 * of it fall back as unknown names do.
 *
 * @returns The warnings, and a function that removes the icons again.
 */
export function registerContributedIcons(
  extensionId: string,
  icons: readonly IconContribution[],
  files: Readonly<Record<string, ContributedIconFile>>,
): { remove: () => void; warnings: string[] } {
  const warnings: string[] = [];
  const added: string[] = [];
  for (const icon of icons) {
    if (Object.hasOwn(RAIL_VIEW_ICONS, icon.id)) {
      warnings.push(`icon ${icon.id}: a host icon name; left out`);
      continue;
    }
    if (contributedIcons.has(icon.id)) {
      warnings.push(`icon ${icon.id}: already contributed; left out`);
      continue;
    }
    const url = servedIconUrl(files[icon.path]);
    if (url === undefined) {
      warnings.push(`icon ${icon.id}: ${icon.path} was not served (see the dev server's warnings)`);
      continue;
    }
    contributedIcons.set(icon.id, {
      extensionId,
      path: icon.path,
      url,
      Icon: contributedIconComponent(icon.id),
    });
    added.push(icon.id);
  }
  return {
    warnings,
    remove: () => {
      for (const id of added) {
        if (contributedIcons.get(id)?.extensionId === extensionId) contributedIcons.delete(id);
      }
    },
  };
}

/** An extension's files after an edit: its icons take their new URLs. */
export function updateContributedIconFiles(
  extensionId: string,
  files: Readonly<Record<string, ContributedIconFile>>,
): void {
  for (const entry of contributedIcons.values()) {
    if (entry.extensionId === extensionId) entry.url = servedIconUrl(files[entry.path]);
  }
}

/** Whether `name` is an icon an extension contributed (`<extension id>.<name>`). */
export function isContributedIconName(name: unknown): name is string {
  return typeof name === "string" && contributedIcons.has(name);
}

export function isRailViewIconName(name: unknown): name is string {
  return (
    typeof name === "string" && (Object.hasOwn(RAIL_VIEW_ICONS, name) || contributedIcons.has(name))
  );
}

export function railViewIcon(name: string | undefined): LucideIcon | undefined {
  if (typeof name !== "string") return undefined;
  if (Object.hasOwn(RAIL_VIEW_ICONS, name)) return RAIL_VIEW_ICONS[name];
  return contributedIcons.get(name)?.Icon;
}
