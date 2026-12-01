// Look-alike titles (menus plan rule 5): the skeleton that matches a spoof to a built-in title,
// and the script check that refuses a title mixing scripts a reader can't tell apart.
import { describe, expect, it } from "vitest";
import { mixesScripts, titleSkeleton } from "./plainText";

describe("titleSkeleton", () => {
  it("maps the confusables it knows to the Latin letters they draw", () => {
    expect(titleSkeleton("Delete sessіon")).toBe(titleSkeleton("Delete session"));
    expect(titleSkeleton("Delete sessɩon")).toBe(titleSkeleton("Delete session"));
    expect(titleSkeleton("Delete sessıon")).toBe(titleSkeleton("Delete session"));
  });
});

describe("mixesScripts", () => {
  it("refuses Latin letters mixed with another script's (the look-alikes of whole scripts)", () => {
    expect(mixesScripts("Delete sessiօn")).toBe(true); // Armenian օ
    expect(mixesScripts("Delete sessioո")).toBe(true); // Armenian ո
    expect(mixesScripts("ꓓelete session")).toBe(true); // Lisu ꓓ
    expect(mixesScripts("Δelete session")).toBe(true); // Greek Δ
    expect(mixesScripts("Delete sessi०n")).toBe(true); // Devanagari ०
    expect(mixesScripts("Delete seᏚsion")).toBe(true); // Cherokee Ꮪ
  });

  it("accepts single-script titles, Latin with CJK, and common characters", () => {
    expect(mixesScripts("Delete session")).toBe(false);
    expect(mixesScripts("Удалить сессию")).toBe(false);
    expect(mixesScripts("セッションを削除 Delete")).toBe(false);
    expect(mixesScripts("Café 2 - 3 … ✓ 👍")).toBe(false);
  });
});

describe("titleSkeleton: single-script look-alikes", () => {
  it("maps Armenian, Lisu, Devanagari and Greek letters that read as Latin ones", () => {
    expect(titleSkeleton("օո")).toBe("on");
    expect(titleSkeleton("ꓓelete session")).toBe(titleSkeleton("Delete session"));
    expect(titleSkeleton("Delete sessi०n")).toBe(titleSkeleton("Delete session"));
    expect(titleSkeleton("Δelete")).toBe(titleSkeleton("Delete"));
  });
});
