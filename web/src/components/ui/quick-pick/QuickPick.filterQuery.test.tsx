// `filterQuery`: the rows rank against it while the field shows what was typed, as ⌘K's `>`
// command mode does; unset, the field's text ranks them as before.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { QuickPickItem } from "./model";
import type { QuickPickSegment } from "./presentation";
import { QuickPick } from "./QuickPick";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const item = (id: string, label: string): QuickPickItem<string> => ({ id, label, value: id });
const commands: QuickPickSegment<string> = {
  sourceId: "commands",
  ranking: "client",
  fuzzyMatching: "words",
  items: [item("new", "New session"), item("settings", "Open settings")],
};

function Harness({ strip, onAccept }: { strip: boolean; onAccept: () => void }) {
  const [query, setQuery] = useState("");
  return (
    <QuickPick
      label="Command palette"
      segments={[commands]}
      emptyMessage="No results found"
      onAccept={onAccept}
      query={query}
      filterQuery={strip && query.startsWith(">") ? query.slice(1) : undefined}
      onQueryChange={setQuery}
    />
  );
}

const optionNames = () => screen.queryAllByRole("option").map((option) => option.textContent);

describe("QuickPick filterQuery", () => {
  it("ranks the rows by it, keeps the typed text in the field, and accepts its top row", () => {
    const onAccept = vi.fn();
    render(<Harness strip onAccept={onAccept} />);
    const input = screen.getByRole("combobox", { name: "Command palette" });
    fireEvent.change(input, { target: { value: ">sett" } });
    expect(input).toHaveValue(">sett");
    expect(optionNames()).toEqual(["Open settings"]);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onAccept).toHaveBeenCalledWith(
      expect.objectContaining({ id: "settings" }),
      expect.anything(),
    );
  });

  it("unset, ranks by the field's text as before", () => {
    render(<Harness strip={false} onAccept={vi.fn()} />);
    const input = screen.getByRole("combobox", { name: "Command palette" });
    fireEvent.change(input, { target: { value: ">sett" } });
    expect(optionNames()).toEqual([]);
    fireEvent.change(input, { target: { value: "sett" } });
    expect(optionNames()).toEqual(["Open settings"]);
  });
});
