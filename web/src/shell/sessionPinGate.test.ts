// The pin command's refusal: the cap and a saving pin write (the row's menu item's rules).
import { describe, expect, it } from "vitest";

import { pinRefusalOf } from "./sessionPinGate";

describe("pinRefusalOf", () => {
  it("refuses a new pin once the cap is reached, as the row's menu does", () => {
    expect(pinRefusalOf({ pinned: false, atPinCap: true, pinSaving: false })).toBe(
      "Pin limit reached",
    );
  });

  it("allows an unpin at the cap, and a pin below it", () => {
    expect(pinRefusalOf({ pinned: true, atPinCap: true, pinSaving: false })).toBeUndefined();
    expect(pinRefusalOf({ pinned: false, atPinCap: false, pinSaving: false })).toBeUndefined();
  });

  it("refuses while a pin write is saving, whatever the state", () => {
    expect(pinRefusalOf({ pinned: true, atPinCap: false, pinSaving: true })).toMatch(/saving/);
  });
});
