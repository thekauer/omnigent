import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { standaloneWorkbenchScope } from "@/workbench/workbenchScope";
import { checkQuickPickItems, extensionQuickPicks } from "@/vscodeExtensions/quickPick";
import { ExtensionQuickPick } from "./ExtensionQuickPick";

afterEach(() => {
  extensionQuickPicks.close(undefined);
  cleanup();
});

function openPick(
  items: unknown[],
  options: { matchOnDescription?: boolean; matchOnDetail?: boolean; title?: string } = {},
) {
  return extensionQuickPicks.open({
    extensionId: "pub.ext",
    extensionName: "Pub Tools",
    title: options.title,
    placeHolder: undefined,
    matchOnDescription: options.matchOnDescription ?? false,
    matchOnDetail: options.matchOnDetail ?? false,
    entries: Promise.resolve(checkQuickPickItems(items)),
    scopeId: standaloneWorkbenchScope.id,
  });
}

describe("ExtensionQuickPick", () => {
  it("draws nothing until a pick opens", () => {
    render(<ExtensionQuickPick />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("names the extension as the heading, lists the items, and resolves the one picked", async () => {
    const picked = openPick([
      { label: "Alpha" },
      { label: "Beta", description: "second one", detail: "2 KB" },
    ]);
    render(<ExtensionQuickPick />);
    await screen.findByText("Alpha");
    expect(document.querySelector('[data-slot="quick-pick-heading"]')).toHaveTextContent(
      "Pub Tools",
    );
    fireEvent.click(await screen.findByText("Beta"));
    await expect(picked).resolves.toMatchObject({ label: "Beta" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("resolves undefined on Escape", async () => {
    const picked = openPick([{ label: "Alpha" }]);
    render(<ExtensionQuickPick />);
    await screen.findByText("Alpha");
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
    await expect(picked).resolves.toBeUndefined();
  });

  it("matches the description only when the pick asks for it", async () => {
    openPick([{ label: "Alpha", description: "zebra" }]);
    render(<ExtensionQuickPick />);
    await screen.findByText("Alpha");
    const query = screen.getByRole("combobox");
    fireEvent.change(query, { target: { value: "zebra" } });
    expect(await screen.findByText("No matching items")).toBeInTheDocument();
    cleanup();
    extensionQuickPicks.close(undefined);
    openPick([{ label: "Alpha", description: "zebra" }], { matchOnDescription: true });
    render(<ExtensionQuickPick />);
    await screen.findByText("Alpha");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "zebra" } });
    await waitFor(() => expect(screen.queryByText("No matching items")).toBeNull());
  });
});
