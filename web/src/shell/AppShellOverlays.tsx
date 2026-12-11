import { lazy, memo, Suspense, useState } from "react";
import { KeyboardShortcutsDialog } from "@/components/KeyboardShortcutsDialog";
import { ImportReviewGate } from "@/components/onboarding/HostImportReview";
import { Toaster } from "@/components/ui/sonner";
import { useLoadedConversationsSelector } from "@/hooks/useSidebarData";
import { isFeatureEnabled, type ServerInfo } from "@/lib/capabilities";
import { isElectronShell } from "@/lib/nativeBridge";
import { updateOverlayToastOffset } from "@/lib/updateOverlayInset";
import { useSettingsJsonEditorOpen } from "@/store/settingsJsonEditor";
import { useThemePickerRequested } from "@/store/themePicker";
import { useExtensionQuickPickRequested } from "@/vscodeExtensions/quickPick";
import { extensionFileDialogs } from "@/vscodeExtensions/fileDialog";
import { extensionInputBoxes } from "@/vscodeExtensions/inputBox";
import { usePromptRequested } from "@/vscodeExtensions/extensionPrompts";
import { usePullRequestsV2 } from "@/lib/workspaceSurfaces";
import { CommandPalette } from "./CommandPalette";
import { OpenSessionPublisher } from "./openSession";
import type { PaletteOpenQuery } from "./quickAccess";
import { RecentSessionsSwitcher } from "./RecentSessionsSwitcher";
import { useWorkbenchScope } from "@/workbench/workbenchScope";

// The QuickPick palette and its theme picker load only with quick_pick_palette, so the
// default bundle keeps the flagged code, and what it imports, out of the first load. The
// palette mounts closed when the flag resolves, to start loading before use. Without the
// flag, the picker loads only once something asks for it (`workbench.action.selectTheme`).
const QuickPickCommandPalette = lazy(() =>
  import("./QuickPickCommandPalette").then((module) => ({
    default: module.QuickPickCommandPalette,
  })),
);
// The settings JSON dialog brings Monaco only once it opens.
const SettingsJsonDialog = lazy(() =>
  import("./settingsJson/SettingsJsonDialog").then((module) => ({
    default: module.SettingsJsonDialog,
  })),
);
const FeatureFlagsPicker = lazy(() =>
  import("./FeatureFlagsPicker").then((module) => ({ default: module.FeatureFlagsPicker })),
);
const ThemePicker = lazy(() =>
  import("./ThemePicker").then((module) => ({ default: module.ThemePicker })),
);
// The picker an extension opens with `window.showQuickPick`: its chunk loads once one has asked.
const ExtensionQuickPick = lazy(() =>
  import("./ExtensionQuickPick").then((module) => ({ default: module.ExtensionQuickPick })),
);

// The dialogs an extension opens with `window.showOpenDialog` and `window.showInputBox`: their
// chunks load once one has asked.
const ExtensionFileDialog = lazy(() =>
  import("./ExtensionPrompts").then((module) => ({ default: module.ExtensionFileDialog })),
);
const ExtensionInputBox = lazy(() =>
  import("./ExtensionPrompts").then((module) => ({ default: module.ExtensionInputBox })),
);
const QuickPickShortcutHost = lazy(() =>
  import("./quickPickShortcuts/QuickPickShortcutHost").then((module) => ({
    default: module.QuickPickShortcutHost,
  })),
);
const SessionActionHost = lazy(() =>
  import("./sessionCommands/SessionActionHost").then((module) => ({
    default: module.SessionActionHost,
  })),
);
const ProjectActionHost = lazy(() =>
  import("./projectCommands/ProjectActionHost").then((module) => ({
    default: module.ProjectActionHost,
  })),
);
const RecentSessionSwitchHost = lazy(() =>
  import("./quickPickShortcuts/RecentSessionSwitchHost").then((module) => ({
    default: module.RecentSessionSwitchHost,
  })),
);

// The link picker and its ⌘K command load only with Pull Requests v2, whose list opens it.
const PullRequestLinkOverlays = lazy(() =>
  import("./pullRequestLinks/PullRequestLinkOverlays").then((module) => ({
    default: module.PullRequestLinkOverlays,
  })),
);

// Dev-only preview; lazy so the sample data never ships in production bundles.
const ImportContextPreview = import.meta.env.DEV
  ? lazy(() => import("@/components/onboarding/ImportContextPreview"))
  : null;

export interface AppShellOverlaysProps {
  isEmbedded: boolean;
  serverInfo: ServerInfo | "loading";
  sessionSearch: boolean;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleLeftSidebar: () => void;
  toggleRightPanel: () => void;
  /** Hides a transient left sidebar after the palette jumps to Inbox or Automations. */
  dismissTransientSidebar: () => void;
  /** Switches the open palette to searching sessions only. */
  goToSession: () => void;
  gridRoute: boolean;
  serverConversationId: string | undefined;
  updateOverlayHeight: number;
  /** A query ⌘K shows once open, from `workbench.action.quickOpen` or `showCommands`. */
  paletteOpenWith?: PaletteOpenQuery | null;
}

/**
 * App-global overlays mounted once after the shell layout: the shortcuts
 * reference, host import prompts, the command palette, the recent-sessions
 * switcher and the toast stack.
 */
export const AppShellOverlays = memo(function AppShellOverlays({
  isEmbedded,
  serverInfo,
  sessionSearch,
  commandPaletteOpen,
  setCommandPaletteOpen,
  toggleLeftSidebar,
  toggleRightPanel,
  dismissTransientSidebar,
  goToSession,
  gridRoute,
  serverConversationId,
  updateOverlayHeight,
  paletteOpenWith = null,
}: AppShellOverlaysProps) {
  // Both palettes take the same props; the flag picks one for ⌘K and the session switcher.
  const quickPick = isFeatureEnabled(serverInfo, "quick_pick_palette");
  // Server info answering while ⌘K is open keeps the open palette, so what was typed and
  // picked stays; the flag picks the palette from the next opening.
  const [paletteQuickPick, setPaletteQuickPick] = useState(quickPick);
  if (!commandPaletteOpen && paletteQuickPick !== quickPick) setPaletteQuickPick(quickPick);
  const Palette = paletteQuickPick ? QuickPickCommandPalette : CommandPalette;
  const workbench = useWorkbenchScope();
  const settingsJsonOpen = useSettingsJsonEditorOpen(workbench.id);
  const themePickerRequested = useThemePickerRequested();
  const extensionQuickPickRequested = useExtensionQuickPickRequested();
  const fileDialogRequested = usePromptRequested(extensionFileDialogs);
  const inputBoxRequested = usePromptRequested(extensionInputBoxes);
  const pullRequestsV2 = usePullRequestsV2();
  return (
    <>
      {/* Keyboard-shortcuts reference. Self-contained (owns its open state +
          ⌘/Ctrl+/ opener); ungated so it works on every route. */}
      <KeyboardShortcutsDialog />
      {/* Opens the import modal once per newly connected host. */}
      {!isEmbedded && <ImportReviewGate />}
      {/* Dev-only `?import-preview` for the post-setup import modal. */}
      {ImportContextPreview && (
        <Suspense fallback={null}>
          <ImportContextPreview />
        </Suspense>
      )}
      {/* Global command palette (⌘K). Ungated so it works on every route
          and in embedded mode — the sidebar's "Search" button opens it
          there even though the ⌘K hotkey is disabled (it belongs to the
          host page). */}
      <Suspense fallback={null}>
        <Palette
          key={sessionSearch ? "sessions" : "commands"}
          sessionsOnly={sessionSearch}
          open={commandPaletteOpen}
          onOpenChange={setCommandPaletteOpen}
          onToggleLeftSidebar={toggleLeftSidebar}
          onToggleRightSidebar={toggleRightPanel}
          rightSidebarShortcutEnabled={!gridRoute}
          onGoToSession={goToSession}
          openWith={paletteOpenWith}
          onDismissTransientSidebar={dismissTransientSidebar}
        />
      </Suspense>
      {pullRequestsV2 && (
        <Suspense fallback={null}>
          <LoadedPullRequestLinkOverlays sessionId={serverConversationId} />
        </Suspense>
      )}
      {/* "Select theme…" from ⌘K, or `workbench.action.selectTheme`; previews each theme as
          the user moves through them. ⌘K's feature-flag picker only shows with the palette. */}
      {(quickPick || themePickerRequested) && (
        <Suspense fallback={null}>
          <ThemePicker />
          {quickPick && <FeatureFlagsPicker />}
        </Suspense>
      )}
      {extensionQuickPickRequested && (
        <Suspense fallback={null}>
          <ExtensionQuickPick />
        </Suspense>
      )}
      {fileDialogRequested && (
        <Suspense fallback={null}>
          <ExtensionFileDialog />
        </Suspense>
      )}
      {inputBoxRequested && (
        <Suspense fallback={null}>
          <ExtensionInputBox />
        </Suspense>
      )}
      {/* Settings (JSON): theme options, style variants and color customizations. */}
      {settingsJsonOpen && (
        <Suspense fallback={null}>
          <SettingsJsonDialog />
        </Suspense>
      )}
      {/* Carry out a session's action picked from ⌘↵ on its ⌘K row, and the project in view's.
          The key hosts get their own boundaries, so their chords work without waiting for these. */}
      {quickPick && (
        <>
          {/* Read by an action that settles after its host has gone, such as a Leave. */}
          <OpenSessionPublisher sessionId={serverConversationId ?? null} />
          <Suspense fallback={null}>
            <SessionActionHost />
            <ProjectActionHost />
          </Suspense>
          <Suspense fallback={null}>
            <QuickPickShortcutHost />
          </Suspense>
          <Suspense fallback={null}>
            <RecentSessionSwitchHost />
          </Suspense>
        </>
      )}
      {/* With quick_pick_palette on, Ctrl+Tab steps through the sidebar instead. */}
      <LoadedRecentSessionsSwitcher
        activeSessionId={serverConversationId ?? null}
        enabled={isElectronShell() && !quickPick}
      />
      {/* Transient toasts (e.g. "session archived"). Mounted once here so
          any surface can fire one via showToast(). */}
      {/* Match the previous toast system's effectively unbounded stack so
          security prompts cannot be hidden behind ordinary notifications. */}
      <Toaster
        position="top-center"
        visibleToasts={100}
        offset={{
          top: "calc(1rem + var(--omnigent-safe-top))",
          right: "1rem",
          bottom: updateOverlayToastOffset(updateOverlayHeight),
        }}
        mobileOffset={{
          top: "calc(1rem + var(--omnigent-safe-top))",
          right: "1rem",
          bottom: updateOverlayToastOffset(updateOverlayHeight),
        }}
      />
    </>
  );
});

/** Reads the rows itself, so a row update re-renders the Link a PR picker but not the overlays. */
function LoadedPullRequestLinkOverlays({ sessionId }: { sessionId: string | undefined }) {
  const conversations = useLoadedConversationsSelector((loaded) => loaded.rows);
  return <PullRequestLinkOverlays conversations={conversations} sessionId={sessionId} />;
}

/**
 * Reads the rows itself, so a row update re-renders the switcher but not the
 * overlays. Disabled (outside the desktop app), it reads none.
 */
function LoadedRecentSessionsSwitcher({
  activeSessionId,
  enabled,
}: {
  activeSessionId: string | null;
  enabled: boolean;
}) {
  const conversations = useLoadedConversationsSelector((loaded) =>
    enabled ? loaded.rows : undefined,
  );
  return (
    <RecentSessionsSwitcher
      conversations={conversations}
      activeSessionId={activeSessionId}
      enabled={enabled}
    />
  );
}
