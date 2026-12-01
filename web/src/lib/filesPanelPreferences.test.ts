import { afterEach, describe, expect, it } from "vitest";

import filesManifest from "@/builtinExtensions/omnigent.files/package.json";
import { SettingsStore } from "@/configuration/settingsStore";
import { SETTINGS_STORAGE_KEY } from "@/configuration/settingsDocument";
import {
  DEFAULT_FILES_SHOW_HIDDEN,
  DEFAULT_FILES_SORT_ORDER,
  FILES_SHOW_HIDDEN_SETTING,
  FILES_SORT_ORDER_SETTING,
  filesSortOrder,
  LEGACY_FILES_PANEL_STORAGE_KEY,
  readDeviceFilesSortOrder,
  writeDeviceFilesSortOrder,
} from "./filesPanelPreferences";

afterEach(() => {
  localStorage.clear();
});

describe("filesPanelPreferences", () => {
  it("registers its settings with the defaults the panel falls back to", () => {
    const properties = filesManifest.contributes.configuration.properties;
    expect(properties[FILES_SORT_ORDER_SETTING].default).toBe(DEFAULT_FILES_SORT_ORDER);
    expect(DEFAULT_FILES_SORT_ORDER).toBe("alpha");
    expect(properties[FILES_SORT_ORDER_SETTING].enum).toEqual(["alpha", "recent", "size", "type"]);
    expect(properties[FILES_SHOW_HIDDEN_SETTING].default).toBe(DEFAULT_FILES_SHOW_HIDDEN);
  });

  it("reads a sort name, and nothing else", () => {
    expect(filesSortOrder("recent")).toBe("recent");
    expect(filesSortOrder("bogus")).toBeUndefined();
    expect(filesSortOrder(3)).toBeUndefined();
  });

  it("keeps the sort on this device, under the upstream key", () => {
    expect(readDeviceFilesSortOrder()).toBeUndefined();
    writeDeviceFilesSortOrder("size");
    expect(localStorage.getItem(LEGACY_FILES_PANEL_STORAGE_KEY)).toBe('{"sort":"size"}');
    expect(readDeviceFilesSortOrder()).toBe("size");
    for (const raw of ["}{not json", "[1]", '{"sort":"bogus"}', '{"sort":1}']) {
      localStorage.setItem(LEGACY_FILES_PANEL_STORAGE_KEY, raw);
      expect(readDeviceFilesSortOrder()).toBeUndefined();
    }
  });

  it("is not carried into the settings document: no document is written for it", () => {
    localStorage.setItem(LEGACY_FILES_PANEL_STORAGE_KEY, JSON.stringify({ sort: "recent" }));
    const store = new SettingsStore();
    expect(store.read().values[FILES_SORT_ORDER_SETTING]).toBeUndefined();
    expect(localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(LEGACY_FILES_PANEL_STORAGE_KEY)).toBe('{"sort":"recent"}');
  });
});
