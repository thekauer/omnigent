// The app-wide commands the ⌘K palette lists in its Actions group, and how a
// typed query filters them.

import { useMemo } from "react";
import { toast } from "sonner";
import {
  CalendarClockIcon,
  InboxIcon,
  LayoutTemplateIcon,
  type LucideIcon,
  PanelLeftIcon,
  PanelRightIcon,
  SettingsIcon,
  SparklesIcon,
  SquarePenIcon,
} from "lucide-react";

import {
  newSessionShortcutKeys,
  rightSidebarToggleShortcutKeys,
  settingsShortcutKeys,
  sidebarToggleShortcutKeys,
} from "@/components/KeyboardShortcut";
import { useIsMobileViewport } from "@/hooks/useIsMobileViewport";
import { applyBuiltInRows, useBuiltInRowPolicy } from "@/menus/builtInRows";
import { useLocation, useNavigate } from "@/lib/routing";
import { useServerInfo } from "@/lib/CapabilitiesContext";
import { canBootstrapQuickPick, writeUiFeatureOverride } from "@/lib/uiFeatureOverrides";
import { useSettingsRoute } from "@/shell/settingsNav";
import { settingsSearchCommand } from "@/shell/settingsSearch/settingsSearchCommand";
import { useConfigurationValue } from "@/configuration/useConfiguration";
import {
  ACTIVITY_BAR_LOCATION_SETTING,
  toggleActivityBarVisibility,
} from "@/workbench/activityBar";
import {
  RESET_LAYOUT_COMMAND,
  RESET_VIEW_LOCATIONS_COMMAND,
  resetLayout,
  resetViewLocations,
  TOGGLE_ACTIVITY_BAR_COMMAND,
} from "@/workbench/layoutCommands";
import { layoutService } from "@/workbench/layoutService";
import { layoutState } from "@/workbench/layoutState";

export interface ActionCommand {
  id: string;
  label: string;
  /** Mirrors the icon on the equivalent button elsewhere in the UI. */
  icon: LucideIcon;
  /** Extra terms the client-side filter matches against (beyond the label). */
  keywords: string[];
  run: () => void;
  /** Chord shown beside the row when the same action has a shortcut. */
  shortcut?: readonly string[];
  /** The built-in command the row runs (the product's `hiddenCommands` and `replace` apply). */
  builtIn?: string;
  /** Only the old palette's filter honors this; QuickPick lists every command. */
  searchOnly?: boolean;
}

export interface AppCommandOptions {
  /** Flip the left (Conversations) sidebar, owned by AppShell. */
  onToggleLeftSidebar: () => void;
  /** Flip the right (Workspace) sidebar, owned by AppShell. */
  onToggleRightSidebar: () => void;
  /** False on grid routes, where ⌘⌥] belongs to the grid's own workspace. */
  rightSidebarShortcutEnabled: boolean;
  /** Hide a transient left sidebar (phone drawer or peek card) on jumping to Inbox or Automations. */
  onDismissTransientSidebar?: () => void;
}

/** Commands available everywhere, in the order the palette lists them. */
export function useAppCommands({
  onToggleLeftSidebar,
  onToggleRightSidebar,
  rightSidebarShortcutEnabled,
  onDismissTransientSidebar,
}: AppCommandOptions): ActionCommand[] {
  const navigate = useNavigate();
  const { inSettings } = useSettingsRoute();
  const { pathname, search } = useLocation();
  const mobile = useIsMobileViewport();
  // The layout rows (reset, activity bar, view locations) are listed once layout features are
  // on: the activity bar shown (`workbench.activityBar.location` other than its default
  // "hidden"), as a product or an extension sets it. Upstream had none of them.
  const activityBarLocation = useConfigurationValue<string>(ACTIVITY_BAR_LOCATION_SETTING);
  const layoutRows = activityBarLocation !== undefined && activityBarLocation !== "hidden";
  const info = useServerInfo();
  const canEnableQuickPick = canBootstrapQuickPick(info);
  const rows = useMemo<ActionCommand[]>(
    () => [
      {
        id: "new-chat",
        label: "New chat",
        icon: SquarePenIcon,
        keywords: ["compose", "start", "new session"],
        run: () => navigate("/"),
        shortcut: newSessionShortcutKeys(),
        builtIn: "omnigent.newSession",
      },
      {
        id: "go-inbox",
        label: "Go to Inbox",
        icon: InboxIcon,
        keywords: ["notifications", "comments", "needs response"],
        run: () => {
          onDismissTransientSidebar?.();
          navigate("/inbox");
        },
        builtIn: "omnigent.openInbox",
      },
      {
        id: "go-tasks",
        label: "Go to Automations",
        icon: CalendarClockIcon,
        keywords: ["scheduled", "recurring", "cron", "automation", "schedule"],
        run: () => {
          onDismissTransientSidebar?.();
          navigate("/tasks");
        },
        builtIn: "omnigent.openAutomations",
      },
      {
        id: "go-settings",
        label: "Go to Settings",
        icon: SettingsIcon,
        keywords: ["preferences", "configuration", "account"],
        run: () => navigate("/settings"),
        shortcut: settingsShortcutKeys(),
        builtIn: "omnigent.openSettings",
      },
      settingsSearchCommand({
        settingsLocation: inSettings ? { pathname, search } : null,
        mobile,
        navigate,
      }),
      {
        id: "toggle-left-sidebar",
        label: "Toggle conversations sidebar",
        icon: PanelLeftIcon,
        keywords: ["panel", "left", "sessions list", "workbench.action.toggleSidebarVisibility"],
        run: onToggleLeftSidebar,
        shortcut: sidebarToggleShortcutKeys(),
        builtIn: "workbench.action.toggleSidebarVisibility",
      },
      {
        id: "toggle-right-sidebar",
        label: "Toggle workspace sidebar",
        icon: PanelRightIcon,
        keywords: ["panel", "right", "files", "terminal", "workbench.action.toggleAuxiliaryBar"],
        run: onToggleRightSidebar,
        shortcut: rightSidebarShortcutEnabled ? rightSidebarToggleShortcutKeys() : undefined,
        builtIn: "workbench.action.toggleAuxiliaryBar",
      },
      ...(layoutRows ? layoutCommands() : []),
      ...(canEnableQuickPick
        ? [
            {
              id: "enable-quick-pick-preview",
              label: "Enable feature preview: new QuickPick command palette",
              icon: SparklesIcon,
              keywords: [
                "feature preview",
                "preview",
                "quickpick",
                "quick pick",
                "command palette",
                "new palette",
                "feature flag",
              ],
              searchOnly: true,
              run: () => {
                if (writeUiFeatureOverride("quick_pick_palette", true)) location.reload();
                else toast.error("Couldn't save the feature preview on this device.");
              },
            },
          ]
        : []),
    ],
    [
      navigate,
      pathname,
      search,
      inSettings,
      mobile,
      layoutRows,
      onToggleLeftSidebar,
      onToggleRightSidebar,
      rightSidebarShortcutEnabled,
      canEnableQuickPick,
      onDismissTransientSidebar,
    ],
  );
  // The product's `hiddenCommands` and `replace` for the rows this mount lists.
  const policy = useBuiltInRowPolicy();
  return useMemo(() => applyBuiltInRows(rows, policy), [rows, policy]);
}

/** The layout commands' rows. */
function layoutCommands(): ActionCommand[] {
  return [
    {
      id: RESET_LAYOUT_COMMAND,
      label: "View: Reset Layout",
      icon: LayoutTemplateIcon,
      keywords: ["layout", "reset", "side bar", "activity bar", "widths", RESET_LAYOUT_COMMAND],
      run: () => resetLayout(layoutService),
      builtIn: RESET_LAYOUT_COMMAND,
    },
    {
      id: TOGGLE_ACTIVITY_BAR_COMMAND,
      label: "View: Toggle Activity Bar Visibility",
      icon: PanelLeftIcon,
      keywords: ["activity bar", "icons", "rail", TOGGLE_ACTIVITY_BAR_COMMAND],
      run: () => toggleActivityBarVisibility(),
      builtIn: TOGGLE_ACTIVITY_BAR_COMMAND,
    },
    {
      id: RESET_VIEW_LOCATIONS_COMMAND,
      label: "View: Reset View Locations",
      icon: LayoutTemplateIcon,
      keywords: ["move", "view", "reset", "locations", RESET_VIEW_LOCATIONS_COMMAND],
      run: () => resetViewLocations(layoutState),
      builtIn: RESET_VIEW_LOCATIONS_COMMAND,
    },
  ];
}

/** Match labels or keywords ignoring case; blank queries omit search-only commands. */
export function filterAppCommands<
  Command extends { label: string; keywords: readonly string[]; searchOnly?: boolean },
>(commands: readonly Command[], query: string): readonly Command[] {
  const q = query.trim().toLowerCase();
  if (q === "")
    return commands.some((command) => command.searchOnly)
      ? commands.filter((command) => !command.searchOnly)
      : commands;
  return commands.filter(
    (command) =>
      command.label.toLowerCase().includes(q) ||
      command.keywords.some((keyword) => keyword.toLowerCase().includes(q)),
  );
}
