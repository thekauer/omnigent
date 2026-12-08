// The icons extension views may name, by lucide's kebab-case names (and `github`, the
// host's GitHub mark). An allowlist keeps the bundle to these icons and lets the host
// refuse anything else.

import { createElement, forwardRef } from "react";
import { GitHubIcon } from "@/components/icons/IntegrationIcons";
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

export function isRailViewIconName(name: unknown): name is string {
  return typeof name === "string" && Object.hasOwn(RAIL_VIEW_ICONS, name);
}

export function railViewIcon(name: string | undefined): LucideIcon | undefined {
  return isRailViewIconName(name) ? RAIL_VIEW_ICONS[name] : undefined;
}
