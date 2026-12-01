import { afterEach, describe, expect, it } from "vitest";

import { configurationService } from "@/configuration/configurationService";
import {
  applyOverscrollLockAttribute,
  LOCK_OVERSCROLL_NAVIGATION_SETTING,
  OVERSCROLL_LOCK_ATTRIBUTE,
} from "./overscrollLock";

afterEach(() => {
  configurationService.update(LOCK_OVERSCROLL_NAVIGATION_SETTING, undefined, "memory");
  document.documentElement.removeAttribute(OVERSCROLL_LOCK_ATTRIBUTE);
});

describe("applyOverscrollLockAttribute", () => {
  it("leaves the document unmarked by default and follows the setting", () => {
    // The setting as the built-in omnigent.workbench registers it.
    const unregister = configurationService.registry.registerConfiguration({
      owner: "omnigent.workbench",
      properties: { [LOCK_OVERSCROLL_NAVIGATION_SETTING]: { type: "boolean", default: false } },
    });
    const stop = applyOverscrollLockAttribute();
    expect(document.documentElement.hasAttribute(OVERSCROLL_LOCK_ATTRIBUTE)).toBe(false);
    configurationService.update(LOCK_OVERSCROLL_NAVIGATION_SETTING, true, "memory");
    expect(document.documentElement.hasAttribute(OVERSCROLL_LOCK_ATTRIBUTE)).toBe(true);
    configurationService.update(LOCK_OVERSCROLL_NAVIGATION_SETTING, undefined, "memory");
    expect(document.documentElement.hasAttribute(OVERSCROLL_LOCK_ATTRIBUTE)).toBe(false);
    stop();
    unregister();
  });
});
