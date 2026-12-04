import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionHeaderItems } from "./SessionHeaderItems";
import { SessionHeaderItemAlignment, SessionHeaderItemRegistry } from "./sessionHeaderItems";

// Counts loads of the lazy module (the real one, over a NumberFlow stand-in).
const loads = vi.hoisted(() => ({ count: 0 }));
vi.mock("./AnimatedHeaderNumber", async (importOriginal) => {
  loads.count += 1;
  return importOriginal();
});
// NumberFlow's element only upgrades in a browser build; under vitest, stand in a plain
// element with the props it was given.
vi.mock("@number-flow/react", () => ({
  default: ({
    value,
    format,
    prefix,
    suffix,
    animated,
    ...rest
  }: {
    value: number;
    format?: Intl.NumberFormatOptions;
    prefix?: string;
    suffix?: string;
    animated?: boolean;
  }) => (
    <span
      {...rest}
      data-number-flow=""
      data-animated={String(animated)}
      data-value={value}
      data-prefix={prefix}
      data-suffix={suffix}
      data-format={JSON.stringify(format)}
    />
  ),
}));

const USD = {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
} as const;
const TEST_ID = "session-header-item-pub.ext.cost";

type ChangeListener = (event: { matches: boolean }) => void;

/** A `prefers-reduced-motion` query the test can flip. */
function stubReducedMotion(initial: boolean) {
  let matches = initial;
  const listeners = new Set<ChangeListener>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("prefers-reduced-motion") ? matches : false;
    },
    media: query,
    addEventListener: (_: string, listener: ChangeListener) => listeners.add(listener),
    removeEventListener: (_: string, listener: ChangeListener) => listeners.delete(listener),
  }));
  return (next: boolean) => {
    matches = next;
    for (const listener of [...listeners]) listener({ matches });
  };
}

function setup() {
  const registry = new SessionHeaderItemRegistry();
  const item = registry.create("pub.ext", "cost", SessionHeaderItemAlignment.Right, 1);
  item.text = "$1.23";
  item.show();
  const view = render(<SessionHeaderItems registry={registry} />);
  return { registry, item, view };
}

/** The NumberFlow stand-in inside the item, once the lazy chunk has loaded. */
async function numberFlow(): Promise<HTMLElement> {
  let element: HTMLElement | null = null;
  await waitFor(() => {
    element = screen.getByTestId(TEST_ID).querySelector<HTMLElement>("[data-number-flow]");
    expect(element).not.toBeNull();
  });
  return element!;
}

beforeEach(() => {
  stubReducedMotion(false);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SessionHeaderItems", () => {
  it("renders a text-only item as plain text and never loads the animated number", async () => {
    setup();
    const label = screen.getByTestId(TEST_ID);
    expect(label.textContent).toBe("$1.23");
    expect(label.children).toHaveLength(0);
    expect(label.hasAttribute("data-animated-number")).toBe(false);
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
    });
    // The first test in the file: nothing has imported the module yet.
    expect(loads.count).toBe(0);
  });

  it("shows the text first, then the animated number, with the text as the label", async () => {
    const { item } = setup();
    act(() => {
      item.number = { value: 1.23, format: USD };
    });
    const label = screen.getByTestId(TEST_ID);
    expect(label.hasAttribute("data-animated-number")).toBe(true);
    expect(label.className).toContain("tabular-nums");
    const element = await numberFlow();
    expect(element.getAttribute("aria-hidden")).toBe("true");
    expect(element.dataset.animated).toBe("true");
    // One accessible text: the item's own, never the fallback or NumberFlow's value.
    expect(label.querySelector(".sr-only")!.textContent).toBe("$1.23");
    expect(screen.getByText("$1.23")).toBe(label.querySelector(".sr-only"));
    expect(element.dataset.value).toBe("1.23");
    expect(JSON.parse(element.dataset.format!)).toEqual(USD);
    expect(label.querySelector('span[aria-hidden="true"]:not([data-number-flow])')).toBeNull();
    expect(loads.count).toBeGreaterThan(0);
  });

  it("draws the fallback text while the chunk loads", () => {
    const { item } = setup();
    act(() => {
      item.number = { value: 1.23, format: USD };
    });
    const label = screen.getByTestId(TEST_ID);
    // Suspense's fallback or, when the chunk is already cached, the number itself.
    const fallback = label.querySelector('span[aria-hidden="true"]');
    const flow = label.querySelector("[data-number-flow]");
    expect(fallback?.textContent === "$1.23" || flow !== null).toBe(true);
  });

  it("follows a value change and goes back to text when the number is cleared", async () => {
    const { item } = setup();
    act(() => {
      item.number = { value: 0.41, format: USD };
      item.text = "$0.41";
    });
    await numberFlow();
    act(() => {
      item.number = { value: 0.57, format: USD };
      item.text = "$0.57";
    });
    const element = await numberFlow();
    await waitFor(() => expect(element.dataset.value).toBe("0.57"));
    act(() => {
      item.number = undefined;
    });
    const label = screen.getByTestId(TEST_ID);
    expect(label.querySelector("[data-number-flow]")).toBeNull();
    expect(label.textContent).toBe("$0.57");
  });

  it("does not animate under reduced motion, and stops when it is turned on", async () => {
    const setReducedMotion = stubReducedMotion(true);
    const { item } = setup();
    act(() => {
      item.number = { value: 1.23, format: USD };
    });
    expect((await numberFlow()).dataset.animated).toBe("false");
    act(() => setReducedMotion(false));
    expect((await numberFlow()).dataset.animated).toBe("true");
    act(() => setReducedMotion(true));
    expect((await numberFlow()).dataset.animated).toBe("false");
  });

  it("passes the prefix and suffix through", async () => {
    const { item } = setup();
    act(() => {
      item.text = "<$0.01";
      item.number = { value: 0.01, format: USD, prefix: "<" };
    });
    const element = await numberFlow();
    expect(element.dataset.prefix).toBe("<");
    expect(element.dataset.suffix).toBeUndefined();
    expect(screen.getByTestId(TEST_ID).querySelector(".sr-only")!.textContent).toBe("<$0.01");
  });

  it("draws the text for a number the host refused", () => {
    const { item } = setup();
    act(() => {
      item.number = { value: Number.NaN };
    });
    const label = screen.getByTestId(TEST_ID);
    expect(label.textContent).toBe("$1.23");
    expect(label.hasAttribute("data-animated-number")).toBe(false);
  });
});
