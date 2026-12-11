import { lazy, Suspense, useState } from "react";
import { KeyboardShortcutsDialog } from "@/components/KeyboardShortcutsDialog";
import { ImportReviewGate } from "@/components/onboarding/HostImportReview";
import { Toaster } from "@/components/ui/sonner";
import type { Conversation } from "@/hooks/useConversations";
import { isFeatureEnabled, type ServerInfo } from "@/lib/capabilities";
import { isElectronShell } from "@/lib/nativeBridge";
import { updateOverlayToastOffset } from "@/lib/updateOverlayInset";
import { useSettingsJsonEditorOpen } from "@/store/settingsJsonEditor";
import { useThemePickerRequested } from "@/store/themePicker";
import { useExtensionQuickPickRequested } from "@/vscodeExtensions/quickPick";
import { extensionFileDialogs } from "@/vscodeExtensions/fileDialog";
import { extensionInputBoxes } from "@/vscodeExtensions/inputBox";
import { usePromptRequested } from "@/vscodeExtensions/extensionPrompts";
import { CommandPalette } from "./CommandPalette";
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
  /** Switches the open palette to searching sessions only. */
  goToSession: () => void;
  gridRoute: boolean;
  allConversations: Conversation[] | undefined;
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
export function AppShellOverlays({
  isEmbedded,
  serverInfo,
  sessionSearch,
  commandPaletteOpen,
  setCommandPaletteOpen,
  toggleLeftSidebar,
  toggleRightPanel,
  goToSession,
  gridRoute,
  allConversations,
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
        />
      </Suspense>
      {/* "Select theme…" from ⌘K, or `workbench.action.selectTheme`; previews each theme as
          the user moves through them. */}
      {(quickPick || themePickerRequested) && (
        <Suspense fallback={null}>
          <ThemePicker />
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
      <RecentSessionsSwitcher
        conversations={allConversations}
        activeSessionId={serverConversationId ?? null}
        enabled={isElectronShell()}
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
}
