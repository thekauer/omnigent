import { afterEach, describe, expect, it } from "vitest";
import {
  normalizeWorkspacePanelDefault,
  readDefaultWorkspacePanelOpen,
  readWorkspacePanelDefault,
  WORKSPACE_PANEL_DEFAULT,
  writeDefaultWorkspacePanelOpen,
  writeWorkspacePanelDefault,
} from "./workspacePanelPreferences";
import { SETTINGS_STORAGE_KEY } from "@/configuration/settingsDocument";
import { LAYOUT_SLOTS, layoutState, LayoutStateStore } from "@/workbench/layoutState";
import { configurationService } from "@/configuration/configurationService";

const STORAGE_KEY = "omnigent:default-workspace-panel";

afterEach(() => {
  localStorage.clear();
  layoutState.reset();
});

describe("workspacePanelPreferences — read/write", () => {
  it("returns collapsed when nothing is stored", () => {
    expect(readWorkspacePanelDefault()).toBe(WORKSPACE_PANEL_DEFAULT);
    expect(readDefaultWorkspacePanelOpen()).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("records the rail's visibility from the collapse/expand toggle in the layout state", () => {
    writeDefaultWorkspacePanelOpen(false);
    expect(readDefaultWorkspacePanelOpen()).toBe(false);
    expect(layoutState.get(LAYOUT_SLOTS.auxiliaryBarLastVisibility)).toBeUndefined();

    writeDefaultWorkspacePanelOpen(true);
    expect(readDefaultWorkspacePanelOpen()).toBe(true);
    expect(layoutState.get(LAYOUT_SLOTS.auxiliaryBarLastVisibility)).toBe("open");
    // The settings JSON is the user's intent: a toggle doesn't write it.
    expect(localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();
  });

  it("keeps Appearance's choice and the last toggle in upstream's key, writing no settings JSON", () => {
    writeWorkspacePanelDefault("open");
    expect(readWorkspacePanelDefault()).toBe("open");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("open");
    expect(localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem("omnigent:layout-state")).toBeNull();
    // Back to the default: the key goes, as upstream.
    writeDefaultWorkspacePanelOpen(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(readWorkspacePanelDefault()).toBe("collapsed");
  });

  it("reads upstream's key as it was left", () => {
    localStorage.setItem(STORAGE_KEY, "open");
    expect(readDefaultWorkspacePanelOpen()).toBe(true);
    expect(layoutState.get(LAYOUT_SLOTS.auxiliaryBarLastVisibility)).toBe("open");
  });

  it("follows a change of the intent over the last toggle", () => {
    writeDefaultWorkspacePanelOpen(true);
    expect(readWorkspacePanelDefault()).toBe("open");
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        text: '{ "workbench.secondarySideBar.defaultVisibility": "hidden" }',
        values: {},
      }),
    );
    configurationService.reload();
    expect(layoutState.get(LAYOUT_SLOTS.auxiliaryBarLastVisibility)).toBeUndefined();
    expect(readWorkspacePanelDefault()).toBe("collapsed");
  });
});

describe("workspacePanelPreferences: per mount", () => {
  it("keeps the rail's last state in the mount's own layout state", () => {
    const embed = new LayoutStateStore();
    embed.setScope("embed:/panel-test#own");
    writeDefaultWorkspacePanelOpen(true, embed);
    expect(readDefaultWorkspacePanelOpen(embed)).toBe(true);
    // The standalone app's state is not the embed's.
    expect(layoutState.get(LAYOUT_SLOTS.auxiliaryBarLastVisibility)).toBeUndefined();
    expect(readDefaultWorkspacePanelOpen()).toBe(false);
  });
});

describe("normalizeWorkspacePanelDefault", () => {
  it("passes through valid values", () => {
    expect(normalizeWorkspacePanelDefault("open")).toBe("open");
    expect(normalizeWorkspacePanelDefault("collapsed")).toBe("collapsed");
  });

  it("maps unknown, null, and garbage to collapsed", () => {
    expect(normalizeWorkspacePanelDefault("closed")).toBe("collapsed");
    expect(normalizeWorkspacePanelDefault("bogus")).toBe("collapsed");
    expect(normalizeWorkspacePanelDefault(null)).toBe("collapsed");
    expect(normalizeWorkspacePanelDefault(undefined)).toBe("collapsed");
  });
});
