import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  closeSettingsJsonEditor,
  openSettingsJsonEditor,
  useSettingsJsonEditorOpen,
} from "./settingsJsonEditor";
import {
  activateWorkbenchScope,
  createWorkbenchScope,
  releaseWorkbenchScope,
  standaloneWorkbenchScope,
} from "@/workbench/workbenchScope";

afterEach(() => {
  closeSettingsJsonEditor();
});

describe("the settings JSON editor's open state", () => {
  it("is open in the mount that asked, and in no other", () => {
    const { result: first } = renderHook(() => useSettingsJsonEditorOpen("workbench-a"));
    const { result: second } = renderHook(() => useSettingsJsonEditorOpen("workbench-b"));

    act(() => openSettingsJsonEditor("workbench-a"));

    expect(first.current).toBe(true);
    expect(second.current).toBe(false);
    act(() => closeSettingsJsonEditor());
    expect(first.current).toBe(false);
  });

  it("opens in the active mount by default, the window's when no mount is", () => {
    const embed = createWorkbenchScope("/settings-json-default");
    try {
      act(() => openSettingsJsonEditor());
      const { result: standalone } = renderHook(() =>
        useSettingsJsonEditorOpen(standaloneWorkbenchScope.id),
      );
      expect(standalone.current).toBe(true);

      act(() => closeSettingsJsonEditor());
      activateWorkbenchScope(embed);
      act(() => openSettingsJsonEditor());
      const { result: inEmbed } = renderHook(() => useSettingsJsonEditorOpen(embed.id));
      const { result: inWindow } = renderHook(() =>
        useSettingsJsonEditorOpen(standaloneWorkbenchScope.id),
      );
      expect(inEmbed.current).toBe(true);
      expect(inWindow.current).toBe(false);
    } finally {
      releaseWorkbenchScope(embed);
    }
  });
});
