import { ServerRestartBanner } from "@/components/ServerRestartBanner";
import { appConfig } from "./appConfig";
import { IdentityAwareSidebarDataProvider } from "./hooks/useSidebarData";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { APP_QUERY_DEFAULTS } from "./lib/queryRetry";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.tsx";
import { PageLoading } from "./components/PageLoading";
import { ThemeProvider } from "./components/theme/ThemeProvider";
import { TooltipProvider } from "./components/ui/tooltip";
import { ImageLightboxProvider } from "./components/ImageLightbox";
import { RunnerHealthProvider } from "./hooks/RunnerHealthProvider";
import { QueueFlushProvider } from "./hooks/QueueFlushProvider";
import { prefetchSessionHostChain } from "./hooks/useSession";
import { SessionUpdatesProvider } from "./hooks/SessionUpdatesProvider";
import { getBasePath } from "./lib/basePath";
import {
  applyDocumentBranding,
  readDocumentBrandDefaults,
  resolveBranding,
  useBrandOverride,
} from "./lib/branding";
import { resolveServerInfo, type ServerInfo } from "./lib/capabilities";
import { CapabilitiesProvider } from "./lib/CapabilitiesContext";
import { ExtensionProvider } from "./extensions/ExtensionProvider";
import { createBootServerInfo, withBootTimeout } from "./lib/bootCapabilities";
import { isLoginRedirectPending, resolveIdentity, setSessionHostResolver } from "./lib/identity";
import { hideNativeChatTerminalBar } from "./lib/nativeChatTerminalBar";
import { applyDesktopAppAttribute } from "./lib/desktopAppLayout";
import { applyWindowLayoutAttribute } from "./workbench/layoutViewport";
import { applyOverscrollLockAttribute } from "./workbench/overscrollLock";
import { applyMacElectronShellAttribute } from "./lib/nativeBridge";
import { applyMobileAppTargetAttribute } from "./lib/mobileAppTargets";
import { initNativeInsets } from "./lib/nativeInsets";
import { initBrowserTelemetry } from "./lib/telemetry";
import {
  applyStoredUiFontSize,
  applyUiFontFamily,
  readUiFontFamily,
} from "./lib/uiFontPreferences";
import { migrateLegacyProjectFolderPagination } from "./lib/projectFolderPaginationPreferences";
import { applyThemePalette, readThemePalette } from "./lib/themePalette";
import { applyCustomTheme, readCustomTheme } from "./lib/customTheme";
import { applyBootProductThemes, applyServerProductTheme } from "./theme/productTheme";
import { applyBootProductConfigs, applyServerProductConfig } from "./product/productConfig";
import { themeService } from "./theme/themeService";
import { initChatStore } from "./store/chatStore";
import { railViews } from "./shell/railViews";
import {
  standaloneWorkbenchScope,
  useActivateWorkbenchOnUse,
  useStandaloneWorkbenchActivation,
} from "./workbench/workbenchScope";
import { startExtensionHost } from "./vscodeExtensions/extensionHost";
import { followThemePaletteChanges } from "./store/themePalette";
import "katex/dist/katex.min.css";
import "streamdown/styles.css";
import "./index.css";
import "./theme/variants.css";

// Start tracing before any request fires so fetch/XHR are patched in time
// and a trace begins in the browser. No-op unless a collector endpoint is
// configured (VITE_OTEL_EXPORTER_OTLP_ENDPOINT).
initBrowserTelemetry();

// Single client at module scope — shared across the whole app.
//
// `refetchOnWindowFocus: false` is intentional: window-focus auto-refetch
// is great for SaaS dashboards but noisy for chat. We can re-enable
// per-query later (e.g. the agents list, when we add it) by passing
// `refetchOnWindowFocus: true` on that specific `useQuery`.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: APP_QUERY_DEFAULTS,
  },
});

// Hand the QueryClient to the chat store so its actions can
// invalidate cached queries (e.g. the conversations list when a new
// conversation is created server-side).
initChatStore(queryClient);
// A chosen theme from a dev extension keeps its cached values until they load; marked
// before the built-ins start, which settles which themes exist.
const extensionThemesLoaded = import.meta.env.DEV ? themeService.beginLoading() : undefined;
// VS Code-style extensions. The built-ins (core tabs such as Changes) start here,
// before the first render, in every build.
startExtensionHost();
// Extensions from OMNIGENT_WEB_EXTENSION_DEV_PATHS join the same host. Dev server
// only: the guard drops the dev loader from production builds.
if (import.meta.env.DEV) {
  // A restored extension tab waits for the views those extensions contribute.
  const extensionViewsLoaded = railViews.beginLoading();
  void import("./vscodeExtensions/devLoader")
    .then(({ startDevExtensions }) => startDevExtensions())
    .finally(() => {
      extensionViewsLoaded();
      extensionThemesLoaded?.();
    });
  // The dev-only way to drive the theme service (the theming harness, the console).
  (window as unknown as { omnigentDevThemes?: unknown }).omnigentDevThemes = themeService;
}

// Let a host-scoped request resolve its session's routing host on demand,
// walking a hostless sub-agent child up to its host-bound ancestor (a cold
// /c/<child> open) before the request is keyed.
setSessionHostResolver((sessionId, options) =>
  prefetchSessionHostChain(queryClient, sessionId, options),
);

// Discover the current user identity from the server. Once resolved,
// all subsequent fetch calls include X-Forwarded-Email so session
// routes know who's making the request.
//
// Started here but AWAITED at the render gate below, alongside the
// /v1/info probe. The app's shell mounts ~8 queries (hosts, agents,
// conversations, projects, harnesses) with no auth gating of their own,
// so rendering before this settles fans them all out at once — logged
// out, every one 401s in parallel and the login redirect races the
// burst. Kicked off at module scope so it runs CONCURRENTLY with
// `resolveServerInfo()`; the gate waits on the slower of the two rather
// than chaining a second round-trip onto first paint.
const bootIdentity = resolveIdentity();

// Mirror the iOS shell's native bar footprints into the inset CSS variables.
// No-op off the iOS shell (the inset vars stay at their env()-only defaults).
initNativeInsets();

// Scope the macOS frameless-window CSS from <html> before first paint.
applyMacElectronShellAttribute();
// Keep the desktop layout in the desktop app, whatever its window width.
applyDesktopAppAttribute();
// The window's layout for the `md` / `max-md` variants (before the first render).
applyWindowLayoutAttribute();
applyMobileAppTargetAttribute();

// The Chat/Terminal switcher lives in the header (ViewModeToggle) on every
// shell; assert the iOS shell's legacy bottom pill hidden before the router
// mounts, so stale shell state (a page served before the pill's retirement)
// can never float it — on any route, chat or auth. No-op off the iOS shell.
hideNativeChatTerminalBar();

// Apply saved font preferences before first paint. Without a saved size, CSS
// keeps its viewport-specific default.
applyStoredUiFontSize();
applyUiFontFamily(readUiFontFamily());

// The standalone sidebar font size control was removed. Clear its legacy value
// so sidebar items follow the shared desktop interface size.
if (typeof window !== "undefined") {
  try {
    localStorage.removeItem("omnigent:sidebar-font-size");
  } catch {
    // localStorage access errors are non-fatal.
  }
}
migrateLegacyProjectFolderPagination();

// Apply the saved color palette (data-theme on <html>) before first paint too,
// so the app renders in the chosen theme rather than flashing the brand default.
applyCustomTheme(readCustomTheme());
applyThemePalette(readThemePalette());
// The build's product theme (web/product.json) and the server's last, before the theme
// first applies; the server's answer replaces its own.
applyBootProductThemes();
// The build's product settings and layout, and the server's last, before the first render.
applyBootProductConfigs();
// A contributed theme's last applied values, until its extension registers it.
themeService.applyCached();
// The floating panel is a second window on this origin; it follows a palette changed in another.
followThemePaletteChanges();

// Probe /v1/info BEFORE the first render so the route table knows
// whether to mount accounts routes. The probe is unauthed and the
// failure path resolves to "accounts off" — so even a stalled or
// missing server doesn't deadlock first paint. We add a small
// safety timeout (1.5s) so users on a flaky network still get
// something on screen.
const bootServerInfo = createBootServerInfo(resolveServerInfo());
// The server's product theme, below the build's.
void bootServerInfo.settled.then(applyServerProductTheme);
void bootServerInfo.settled.then(applyServerProductConfig);

// Same 1.5s safety net for the identity probe: a hung /v1/me must not
// deadlock first paint. On timeout we render anyway and the app degrades
// exactly as it did before this gate existed.
const bootIdentityGate = withBootTimeout<string | null>(bootIdentity, null);

// The title and favicon index.html ships, read before any branding replaces them.
const DOCUMENT_BRAND_DEFAULTS = readDocumentBrandDefaults();

function RootApp({ initialInfo }: { initialInfo: ServerInfo | "loading" }) {
  const [info, setInfo] = useState<ServerInfo | "loading">(initialInfo);
  // The window's commands start with the standalone app, and come back to it when it is used
  // after an embed.
  useStandaloneWorkbenchActivation();
  useActivateWorkbenchOnUse(standaloneWorkbenchScope);
  useEffect(() => {
    let alive = true;
    void bootServerInfo.settled.then((resolved) => {
      if (alive) setInfo(resolved);
    });
    return () => {
      alive = false;
    };
  }, []);
  const brandOverride = useBrandOverride();
  useEffect(() => {
    if (info === "loading") return;
    // The brand override (a theme's brand, M6) over the server's branding; what both
    // leave unset goes back to the page's own title and favicon.
    applyDocumentBranding(
      resolveBranding(info.branding ?? null, brandOverride),
      DOCUMENT_BRAND_DEFAULTS,
    );
  }, [info, brandOverride]);
  return (
    <CapabilitiesProvider info={info}>
      <QueryClientProvider client={queryClient}>
        <ExtensionProvider>
          <ThemeProvider>
            <ServerRestartBanner />
            <TooltipProvider>
              <ImageLightboxProvider>
                <BrowserRouter basename={getBasePath() || undefined}>
                  <IdentityAwareSidebarDataProvider config={appConfig.sidebar}>
                    <SessionUpdatesProvider>
                      <RunnerHealthProvider>
                        <QueueFlushProvider>
                          <App />
                        </QueueFlushProvider>
                      </RunnerHealthProvider>
                    </SessionUpdatesProvider>
                  </IdentityAwareSidebarDataProvider>
                </BrowserRouter>
              </ImageLightboxProvider>
            </TooltipProvider>
          </ThemeProvider>
        </ExtensionProvider>
      </QueryClientProvider>
    </CapabilitiesProvider>
  );
}

// Mount immediately so the shell renders before the server probes settle.
// The CapabilitiesProvider starts with "loading"; bootServerInfo.settled
// updates it once /v1/info returns (see RootApp's useEffect above).
// Marks the document as the standalone app's own (an embed's host page has no mark): the
// phone layout's overscroll lock in index.css keys on it, with the lock's own opt-in mark.
document.documentElement.setAttribute("data-omnigent-standalone", "");
applyOverscrollLockAttribute();
const root = createRoot(document.getElementById("root")!);
root.render(
  <StrictMode>
    <RootApp initialInfo="loading" />
  </StrictMode>,
);

// `/v1/me` came back 401 with a login page and we're already on our way
// there. Replace the shell to stop its queries firing against an invalid
// session mid-redirect. Header mode never lands here (no login page), so
// a proxy-less deploy is unaffected.
void bootIdentityGate.then(() => {
  if (isLoginRedirectPending()) root.render(<PageLoading label="Opening sign-in…" />);
});
