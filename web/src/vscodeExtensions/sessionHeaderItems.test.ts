// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  MAX_HEADER_ITEM_TEXT_LENGTH,
  MAX_HEADER_NUMBER_AFFIX_LENGTH,
  MAX_HEADER_ITEM_TOOLTIP_LENGTH,
  SessionHeaderItemAlignment,
  SessionHeaderItemRegistry,
  boundText,
  checkHeaderNumber,
} from "./sessionHeaderItems";

const { Left, Right } = SessionHeaderItemAlignment;

function keys(registry: SessionHeaderItemRegistry): string[] {
  return registry.getSnapshot().map((item) => item.key);
}

describe("SessionHeaderItemRegistry", () => {
  it("shows an item only after show() and once it has text", () => {
    const registry = new SessionHeaderItemRegistry();
    const item = registry.create("pub.ext", "cost", Right, 1);
    expect(item.id).toBe("pub.ext.cost");
    item.show();
    expect(keys(registry)).toEqual([]);
    item.text = "$1.00";
    expect(registry.getSnapshot()).toEqual([
      expect.objectContaining({ key: "pub.ext.cost", text: "$1.00", tooltip: undefined }),
    ]);
  });

  it("publishes text and tooltip updates, hide, show and dispose", () => {
    const registry = new SessionHeaderItemRegistry();
    const listener = vi.fn();
    registry.subscribe(listener);
    const item = registry.create("pub.ext", "cost", undefined, undefined);
    item.text = "a";
    // Hidden: changes are not published.
    expect(listener).not.toHaveBeenCalled();
    item.show();
    item.tooltip = "Tip";
    expect(registry.getSnapshot()[0]).toMatchObject({ text: "a", tooltip: "Tip" });
    const before = registry.getSnapshot();
    item.text = "a";
    expect(registry.getSnapshot()).toBe(before);
    item.hide();
    expect(keys(registry)).toEqual([]);
    item.show();
    item.dispose();
    expect(keys(registry)).toEqual([]);
    const calls = listener.mock.calls.length;
    item.text = "after dispose";
    item.show();
    expect(listener).toHaveBeenCalledTimes(calls);
  });

  it("bounds text and tooltip length on the host side", () => {
    const registry = new SessionHeaderItemRegistry();
    const item = registry.create("pub.ext", "long", Left, 0);
    item.text = `${"x".repeat(100)}\nsecond line`;
    item.tooltip = "y".repeat(500);
    item.show();
    const [snapshot] = registry.getSnapshot();
    expect(Array.from(snapshot!.text)).toHaveLength(MAX_HEADER_ITEM_TEXT_LENGTH);
    expect(snapshot!.text.endsWith("…")).toBe(true);
    expect(snapshot!.tooltip).toHaveLength(MAX_HEADER_ITEM_TOOLTIP_LENGTH);
  });

  it("orders by alignment, then priority toward each edge, then id", () => {
    const registry = new SessionHeaderItemRegistry();
    const make = (id: string, alignment: number, priority?: number) => {
      const item = registry.create("pub.ext", id, alignment, priority);
      item.text = id;
      item.show();
    };
    make("rightLow", Right, 1);
    make("rightHigh", Right, 10);
    make("leftLow", Left, 1);
    make("leftHigh", Left, 10);
    make("rightB", Right, 5);
    make("rightA", Right, 5);
    // Left group: higher priority further left. Right group: higher priority
    // closer to the anchor on the right.
    expect(keys(registry)).toEqual([
      "pub.ext.leftHigh",
      "pub.ext.leftLow",
      "pub.ext.rightLow",
      "pub.ext.rightA",
      "pub.ext.rightB",
      "pub.ext.rightHigh",
    ]);
  });

  it("generates ids for the alignment overload and de-duplicates ids", () => {
    const registry = new SessionHeaderItemRegistry();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(registry.create("pub.ext", undefined, Left, 0).id).toBe("pub.ext.item1");
    registry.create("pub.ext", "same", Left, 0);
    expect(registry.create("pub.ext", "same", Left, 0).id).toBe("pub.ext.same#2");
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});

describe("session header item numbers", () => {
  const USD = {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  } as const;

  function shown(registry: SessionHeaderItemRegistry) {
    const item = registry.create("pub.ext", "cost", Right, 1);
    item.text = "$1.23";
    item.show();
    return item;
  }

  it("publishes a frozen copy with the allow-listed format only", () => {
    const registry = new SessionHeaderItemRegistry();
    const item = shown(registry);
    const format: Record<string, unknown> = { ...USD, roundingMode: "ceil", unit: "meter" };
    const input = { value: 1.23, format, prefix: "<", suffix: " total" };
    item.number = input as unknown as typeof item.number;
    const [snapshot] = registry.getSnapshot();
    expect(snapshot!.number).toEqual({ value: 1.23, format: USD, prefix: "<", suffix: " total" });
    expect(Object.isFrozen(snapshot!.number)).toBe(true);
    expect(Object.isFrozen(snapshot!.number!.format)).toBe(true);
    expect(snapshot!.number).not.toBe(input);
    expect(snapshot!.number!.format).not.toBe(format);
    // Later edits to the extension's objects change nothing.
    input.value = 9;
    format.currency = "EUR";
    expect(registry.getSnapshot()[0]!.number).toMatchObject({ value: 1.23, format: USD });
    expect(item.number).toBe(snapshot!.number);
    expect(snapshot!.text).toBe("$1.23");
  });

  it("does not republish an equal number and clears it with undefined", () => {
    const registry = new SessionHeaderItemRegistry();
    const item = shown(registry);
    item.number = { value: 1, format: { ...USD } };
    const before = registry.getSnapshot();
    item.number = { value: 1, format: { ...USD } };
    expect(registry.getSnapshot()).toBe(before);
    item.number = { value: 1, format: { ...USD, maximumFractionDigits: 3 } };
    expect(registry.getSnapshot()).not.toBe(before);
    item.number = undefined;
    expect(registry.getSnapshot()[0]!.number).toBeUndefined();
  });

  it("caps prefix and suffix and makes them single line", () => {
    const number = checkHeaderNumber({ value: 1, prefix: "a\nb", suffix: "x".repeat(20) });
    expect(number!.prefix).toBe("a b");
    expect(checkHeaderNumber({ value: 1, suffix: " left" })!.suffix).toBe(" left");
    expect(Array.from(number!.suffix!)).toHaveLength(MAX_HEADER_NUMBER_AFFIX_LENGTH);
    expect(checkHeaderNumber({ value: 1, prefix: "", suffix: null })).toMatchObject({
      prefix: undefined,
      suffix: undefined,
    });
    // Not a string (even one with no prototype, which String() would throw on): dropped.
    expect(checkHeaderNumber({ value: 1, prefix: Object.create(null), suffix: 5 })).toMatchObject({
      prefix: undefined,
      suffix: undefined,
    });
  });

  it.each([
    ["a non-finite value", { value: Number.NaN }],
    ["an infinite value", { value: Number.POSITIVE_INFINITY }],
    ["a string value", { value: "1" }],
    ["no object", 5],
    ["null", null],
    ["a format that is not an object", { value: 1, format: "USD" }],
    ["a format that is an array", { value: 1, format: ["USD"] }],
    [
      "an unknown currency (RangeError)",
      { value: 1, format: { style: "currency", currency: "ZZ" } },
    ],
    ["a currency style with no currency", { value: 1, format: { style: "currency" } }],
    ["fraction digits out of range", { value: 1, format: { maximumFractionDigits: 500 } }],
    ["a style outside the allow-list", { value: 1, format: { style: "unit", unit: "meter" } }],
    ["scientific notation", { value: 1, format: { notation: "scientific" } }],
    [
      "a non-primitive option",
      { value: 1, format: { currency: { toString: (): string => "USD" } } },
    ],
    ["output over the text cap", { value: 1e30, format: { useGrouping: true } }],
  ])("falls back to the text for %s", (_, input) => {
    expect(checkHeaderNumber(input)).toBeUndefined();
    const registry = new SessionHeaderItemRegistry();
    const item = shown(registry);
    item.number = input as typeof item.number;
    expect(registry.getSnapshot()[0]).toMatchObject({ text: "$1.23", number: undefined });
  });

  it("counts the prefix and suffix against the text cap", () => {
    const value = Number("9".repeat(23));
    expect(checkHeaderNumber({ value, format: { useGrouping: false } })).toBeDefined();
    expect(
      checkHeaderNumber({
        value,
        format: { useGrouping: false },
        prefix: "12345678",
        suffix: "12345678",
      }),
    ).toBeDefined();
    expect(
      checkHeaderNumber({
        value: Number("9".repeat(30)),
        format: { useGrouping: false },
        prefix: "12345678",
        suffix: "12345678",
      }),
    ).toBeUndefined();
  });

  it("ignores a locale the extension names (the host formats in its own)", () => {
    const number = checkHeaderNumber({ value: 1, format: { locale: "de-DE" } as never });
    expect(number!.format).toEqual({});
  });

  it("still needs text to show", () => {
    const registry = new SessionHeaderItemRegistry();
    const item = registry.create("pub.ext", "cost", Right, 1);
    item.number = { value: 1 };
    item.show();
    expect(registry.getSnapshot()).toEqual([]);
  });
});

describe("boundText", () => {
  it("counts code points, so an emoji is never split", () => {
    expect(boundText("\u{1F600}".repeat(3), 2)).toBe("\u{1F600}…");
    expect(boundText("  a  b ", 10)).toBe("a b");
  });
});
