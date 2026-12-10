import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { workspaceBridge } from "@/shell/workspaceBridge";
import { ComposerItemAlignment, composerItems } from "@/vscodeExtensions/composerItems";
import {
  ComposerItemsSlot,
  useComposerItemsView,
  useFoldedComposerItems,
} from "./ComposerItemsSlot";

const run = vi.fn();
vi.mock("@/vscodeExtensions/composerItemCommands", () => ({
  composerItemProvenance: (id: string) => `Name of ${id}`,
  runComposerItemCommand: (...args: unknown[]) => run(...args),
}));

/** The bar's slots as ChatPage draws them around a stand-in pull request chip. */
function Bar({ owner = true, sessionId = "s1" }: { owner?: boolean; sessionId?: string | null }) {
  const view = useComposerItemsView({ sessionId, owner, hostTexts: ["my-repo", "main"] });
  return (
    <div data-testid="bar">
      <span>workspace</span>
      <ComposerItemsSlot view={view} slot="before" />
      <span data-testid="pr-chip">#1</span>
      <ComposerItemsSlot view={view} slot="after" />
      <div>
        <ComposerItemsSlot view={view} slot="right" />
        <span>ring</span>
      </div>
    </div>
  );
}

// Layout in jsdom: the free room is `room`; each item is 100 px, a summary 30 (20 icon only).
let room = 1000;
let observers: ResizeObserverCallback[] = [];
class FakeResizeObserver {
  private readonly callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    observers.push(callback);
  }
  observe() {}
  disconnect() {
    observers = observers.filter((callback) => callback !== this.callback);
  }
  unobserve() {}
}
function resize(next: number) {
  room = next;
  act(() => {
    for (const callback of [...observers]) callback([], {} as ResizeObserver);
  });
}

/** The action row's slot before the model picker, as ChatPage draws it. */
function Picker({ sessionId = "s1" }: { sessionId?: string | null }) {
  const view = useComposerItemsView({ sessionId, owner: true, hostTexts: [] });
  return (
    <div data-testid="picker-row">
      <ComposerItemsSlot view={view} slot="modelPicker" />
      <span>picker</span>
    </div>
  );
}

/** The drawn items' texts (not the off-screen measuring copies). */
function drawn(): string[] {
  return [...document.querySelectorAll("[data-composer-item]")].map(
    (chip) => chip.textContent ?? "",
  );
}
async function drawnNow(): Promise<string[]> {
  await waitFor(() => expect(drawn().length).toBeGreaterThan(0));
  return drawn();
}

const disposers: (() => void)[] = [];
function item(
  id: string,
  options: {
    text: string;
    priority?: number;
    group?: string;
    alignment?: number;
    tooltip?: unknown;
    command?: string;
  },
) {
  const handle = composerItems.create(
    "acme.tools",
    id,
    options.alignment ?? ComposerItemAlignment.Left,
    options.priority ?? 0,
  );
  handle.text = options.text;
  handle.icon = "ticket";
  if (options.group) handle.group = options.group;
  if (options.tooltip) handle.tooltip = options.tooltip as string;
  if (options.command) handle.command = options.command;
  handle.show();
  disposers.push(() => handle.dispose());
  return handle;
}

beforeEach(() => {
  room = 1000;
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.spyOn(workspaceBridge, "getState").mockReturnValue({
    ...workspaceBridge.getState(),
    sessionId: "s1",
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.dataset.composerItemsSlot === "after" ? room : 0;
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.dataset.measureItem) return 100;
    if (this.dataset.measureSummary) return this.dataset.iconOnly === "true" ? 20 : 30;
    return 0;
  });
  disposers.push(
    composerItems.registerGroups("acme.tools", [
      { id: "acme.tools.links", extensionId: "acme.tools", label: "Artifacts", icon: "paperclip" },
    ]),
  );
});

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  run.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("composer items", () => {
  it("adds nothing to the bar without items", () => {
    const { getByTestId } = render(<Bar />);
    expect(getByTestId("bar").innerHTML).toBe(
      '<span>workspace</span><span data-testid="pr-chip">#1</span><div><span>ring</span></div>',
    );
  });

  it("draws only for the session on screen and its owner", async () => {
    item("jira", { text: "ABC-1" });
    const { rerender, container } = render(<Bar owner={false} />);
    expect(container.querySelector("[data-composer-items-slot]")).toBeNull();
    rerender(<Bar sessionId="other" />);
    expect(container.querySelector("[data-composer-items-slot]")).toBeNull();
    rerender(<Bar sessionId={null} />);
    expect(container.querySelector("[data-composer-items-slot]")).toBeNull();
    rerender(<Bar />);
    expect(await drawnNow()).toEqual(["ABC-1"]);
  });

  it("draws a before-the-picker item in its own slot, out of the bar's room", async () => {
    item("cost", { text: "$1.23", alignment: ComposerItemAlignment.BeforeModelPicker });
    item("jira", { text: "ABC-1" });
    const { getByTestId } = render(
      <>
        <Bar />
        <Picker />
      </>,
    );
    await waitFor(() => expect(drawn()).toContain("$1.23"));
    const slot = document.querySelector('[data-composer-items-slot="modelPicker"]');
    expect(slot?.textContent).toBe("$1.23");
    // The item is before the picker, and not planned in the bar.
    expect(getByTestId("picker-row").firstElementChild).toBe(slot);
    expect(getByTestId("bar").querySelector('[data-composer-item="acme.tools:cost"]')).toBeNull();
    expect(
      getByTestId("bar").querySelector('[data-composer-item="acme.tools:jira"]'),
    ).not.toBeNull();
  });

  it("draws a number in the item with its text as the accessible label", async () => {
    const handle = item("cost", {
      text: "$1.23",
      alignment: ComposerItemAlignment.BeforeModelPicker,
    });
    handle.number = { value: 1.234, format: { style: "currency", currency: "USD" } };
    render(<Picker />);
    const chip = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-composer-item="acme.tools:cost"]');
      expect(found).not.toBeNull();
      return found!;
    });
    expect(chip.getAttribute("aria-label")).toBe("$1.23");
    expect(chip.querySelector(".sr-only")?.textContent).toBe("$1.23");
  });

  it("leaves out an item that reads like the host's branch or folder", async () => {
    item("x", { text: "Main" });
    item("y", { text: "ABC-2" });
    render(<Bar />);
    expect(await drawnNow()).toEqual(["ABC-2"]);
  });

  it("orders items around the pull request chip and to the right", async () => {
    item("after", { text: "AFTER-1" });
    item("before", { text: "BEFORE-1", priority: 5000 });
    item("right", { text: "RIGHT-1", alignment: ComposerItemAlignment.Right });
    const { getByTestId } = render(<Bar />);
    await drawnNow();
    const order = [
      ...getByTestId("bar").querySelectorAll("[data-composer-item], [data-testid=pr-chip]"),
    ];
    expect(order.map((element) => element.textContent)).toEqual([
      "BEFORE-1",
      "#1",
      "AFTER-1",
      "RIGHT-1",
    ]);
  });

  it("collapses a group into its summary when the room shrinks, and back", async () => {
    item("jira", { text: "ABC-1", group: "acme.tools.links", priority: 2 });
    item("safe", { text: "flag.one", group: "acme.tools.links", priority: 1 });
    item("cost", { text: "Cost 3" });
    render(<Bar />);
    expect(await drawnNow()).toEqual(["ABC-1", "flag.one", "Cost 3"]);
    resize(150);
    const summary = await screen.findByRole("button", { name: "Artifacts (2)" });
    expect(summary.textContent).toBe("2");
    expect(drawn()).toEqual(["Cost 3"]);
    resize(25);
    await waitFor(() => expect(drawn()).toEqual([]));
    expect(screen.getByRole("button", { name: "Artifacts (2)" }).textContent).toBe("");
    resize(1000);
    await waitFor(() => expect(drawn()).toEqual(["ABC-1", "flag.one", "Cost 3"]));
  });

  it("lists the collapsed items in the summary, with the extension's name and arrow keys", async () => {
    item("jira", {
      text: "ABC-1",
      group: "acme.tools.links",
      tooltip: { rows: [{ label: "ABC-1 In Progress", command: "acme.tools.open" }] } as never,
    });
    item("safe", { text: "flag.one", group: "acme.tools.links", command: "acme.tools.flags" });
    render(<Bar />);
    await drawnNow();
    resize(40);
    fireEvent.click(await screen.findByRole("button", { name: "Artifacts (2)" }));
    const list = await screen.findByTestId("composer-items-summary-list");
    expect(list.textContent).toContain("ABC-1 In Progress");
    expect(list.textContent).toContain("Name of acme.tools");
    const rows = [...list.querySelectorAll<HTMLButtonElement>("[data-composer-item-row]")];
    expect(rows.map((row) => row.textContent)).toEqual(["ABC-1", "ABC-1 In Progress", "flag.one"]);
    rows[1]!.focus();
    fireEvent.keyDown(rows[1]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[2]);
    fireEvent.click(rows[1]!);
    expect(run).toHaveBeenCalledWith(expect.anything(), "acme.tools", {
      command: "acme.tools.open",
      arguments: [],
    });
  });

  it("opens an item's list tooltip from a click when it has no command", async () => {
    item("jira", {
      text: "Jira 2",
      tooltip: { title: "Tickets", rows: [{ label: "A-1" }, { label: "B-2" }] } as never,
    });
    render(<Bar />);
    fireEvent.click(await screen.findByRole("button", { name: "Jira 2" }));
    const list = await screen.findByTestId("composer-item-list");
    expect(list.textContent).toContain("Tickets");
    expect(list.textContent).toContain("B-2");
    expect(list.textContent).toContain("Name of acme.tools");
  });

  it("folds into the phone menu as one row per group, then lone items", () => {
    item("jira", { text: "ABC-1", group: "acme.tools.links", priority: 2 });
    item("safe", { text: "flag.one", group: "acme.tools.links", priority: 2 });
    item("cost", { text: "Cost 3", command: "acme.tools.cost" });
    const { result, rerender } = renderHook(
      (props: { owner: boolean; enabled: boolean }) =>
        useFoldedComposerItems({ sessionId: "s1", ...props }),
      { initialProps: { owner: true, enabled: true } },
    );
    expect(result.current.map((row) => [row.label, row.icon, row.items.length])).toEqual([
      ["Artifacts (2)", "paperclip", 2],
      ["Cost 3", "ticket", 1],
    ]);
    expect(result.current[1]?.command?.command).toBe("acme.tools.cost");
    rerender({ owner: false, enabled: true });
    expect(result.current).toEqual([]);
    rerender({ owner: true, enabled: false });
    expect(result.current).toEqual([]);
  });
});
