import { afterEach, describe, expect, it, vi } from "vitest";
import { readSessionWorkspaceState } from "@/lib/sessionWorkspaceState";
import {
  EMPTY_WORKSPACE_STATE,
  WorkspaceBridge,
  type WorkspaceBridgeState,
} from "@/shell/workspaceBridge";
import { getExtensionApi } from "./apiRegistry";
import { ExtensionHost } from "./host";
import { hostServices } from "./testServices";
import { WorkspaceService } from "./workspaceService";

const flush = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

afterEach(() => localStorage.clear());

/** An active workspace source on `bridge`, as the shell registers one (see workspaceApi.test). */
function sourceOn(bridge: WorkspaceBridge) {
  const source = bridge.createSource();
  source.setActive(true);
  let state: WorkspaceBridgeState = EMPTY_WORKSPACE_STATE;
  const publish = (sessionId: string | null, owner?: boolean) => {
    state = { ...state, sessionId, changedFiles: [], owner };
    source.update(state);
  };
  return { publish };
}

describe("workspace.viewRoot and setViewRoot", () => {
  it("are kept per chat session and follow the session on screen", async () => {
    const bridge = new WorkspaceBridge();
    const { publish } = sourceOn(bridge);
    const service = new WorkspaceService(bridge);
    const events: (string | undefined)[] = [];
    service.onDidChangeViewRoot((value) => events.push(value));
    publish("s1", true);
    await flush();
    expect(service.viewRoot).toBeUndefined();
    expect(await service.setViewRoot("universe/apps/")).toBe(true);
    expect(service.viewRoot).toBe("universe/apps");
    expect(events).toEqual(["universe/apps"]);
    // Stored under the session, in the host's session state.
    expect(readSessionWorkspaceState("s1")).toEqual({ viewRoot: "universe/apps" });
    publish("s2", true);
    await flush();
    expect(service.viewRoot).toBeUndefined();
    expect(events).toEqual(["universe/apps", undefined]);
    publish("s1", true);
    await flush();
    expect(service.viewRoot).toBe("universe/apps");
    expect(events.at(-1)).toBe("universe/apps");
    service.dispose();
  });

  it("clears with an empty path or undefined, and fires once per change", async () => {
    const bridge = new WorkspaceBridge();
    const { publish } = sourceOn(bridge);
    const service = new WorkspaceService(bridge);
    const events: (string | undefined)[] = [];
    service.onDidChangeViewRoot((value) => events.push(value));
    publish("s1", true);
    await flush();
    await service.setViewRoot("universe");
    await service.setViewRoot("universe");
    expect(events).toEqual(["universe"]);
    expect(await service.setViewRoot("")).toBe(true);
    expect(service.viewRoot).toBeUndefined();
    expect(await service.setViewRoot(undefined)).toBe(true);
    expect(events).toEqual(["universe", undefined]);
    expect(readSessionWorkspaceState("s1")).toEqual({});
    service.dispose();
  });

  it("refuses a path that is not workspace-relative, without changing anything", async () => {
    const bridge = new WorkspaceBridge();
    const { publish } = sourceOn(bridge);
    const service = new WorkspaceService(bridge);
    const refused: string[] = [];
    publish("s1", true);
    await flush();
    await service.setViewRoot("universe", () => {});
    const bad = ["/etc", "../up", "a/../b", "a\\b", "a/%2e%2e", "x".repeat(1025), 7];
    const results = await Promise.all(
      bad.map((path) => service.setViewRoot(path as string, (m) => refused.push(m))),
    );
    expect(results).toEqual(bad.map(() => false));
    expect(refused).toHaveLength(bad.length);
    expect(service.viewRoot).toBe("universe");
    service.dispose();
  });

  it("refuses for a session the viewer does not own, or with none on screen", async () => {
    const bridge = new WorkspaceBridge();
    const { publish } = sourceOn(bridge);
    const service = new WorkspaceService(bridge);
    const refused: string[] = [];
    // Not known yet: refused.
    publish("s1", undefined);
    await flush();
    expect(await service.setViewRoot("universe", (m) => refused.push(m))).toBe(false);
    // A collaborator: refused.
    publish("s1", false);
    await flush();
    expect(await service.setViewRoot("universe", (m) => refused.push(m))).toBe(false);
    expect(readSessionWorkspaceState("s1")).toEqual({});
    // No session on screen: refused.
    publish(null, true);
    await flush();
    expect(await service.setViewRoot("universe", (m) => refused.push(m))).toBe(false);
    expect(refused.some((m) => m.includes("owner"))).toBe(true);
    expect(refused.some((m) => m.includes("no session"))).toBe(true);
    service.dispose();
  });

  it("reach an extension through the API, and are refused after its deactivation", async () => {
    const bridge = new WorkspaceBridge();
    const { publish } = sourceOn(bridge);
    const workspace = new WorkspaceService(bridge);
    const seen: (string | undefined)[] = [];
    const error = vi.fn();
    const host = new ExtensionHost({
      services: hostServices({ workspace }),
      importModule: () =>
        Promise.resolve({
          activate: () => {
            const api = getExtensionApi("pub.ext");
            api.workspace.onDidChangeViewRoot((value) => seen.push(value));
          },
        }),
      console: { error, warn: vi.fn(), info: vi.fn() },
    });
    await host.start([
      { id: "pub.ext", version: "1.0.0", activationEvents: ["*"], entryUrl: "/ext.js" },
    ]);
    publish("s1", true);
    await flush();
    const api = getExtensionApi("pub.ext");
    expect(api.workspace.viewRoot).toBeUndefined();
    expect(await api.workspace.setViewRoot("universe/apps")).toBe(true);
    expect(api.workspace.viewRoot).toBe("universe/apps");
    expect(seen).toEqual(["universe/apps"]);
    expect(await api.workspace.setViewRoot("/etc")).toBe(false);
    expect(error.mock.calls[0][0]).toContain("pub.ext: setViewRoot refused a path (absolute)");
    await host.deactivate("pub.ext");
    expect(await api.workspace.setViewRoot("universe")).toBe(false);
    expect(workspace.viewRoot).toBe("universe/apps");
    workspace.dispose();
  });
});
