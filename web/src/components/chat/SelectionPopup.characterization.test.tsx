// Characterization of the selection popup (menus plan MN7): the Reply and Ask in side chat buttons,
// their order, labels, icons, classes and DOM attributes, captured from the code before its items
// move to the `chat/selection` menu. The snapshots must stay equal.
import { createRef } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SelectionPopup } from "./SelectionPopup";

afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
});

/** Selects the container's text and fires the event the popup listens for. */
function selectContainer(container: HTMLElement): void {
  const range = document.createRange();
  range.selectNodeContents(container);
  range.getBoundingClientRect = () => new DOMRect(10, 30, 80, 20);
  window.getSelection()!.addRange(range);
  fireEvent(document, new Event("selectionchange"));
}

/** The popup's floating wrapper, the element holding every action button. */
function popupHtml(): string {
  const reply = screen.getByRole("button", { name: /Reply/ });
  const wrapper = reply.parentElement;
  expect(wrapper).not.toBeNull();
  return wrapper!.outerHTML;
}

describe("selection popup (characterization)", () => {
  it("with a side chat: Reply, then Ask in side chat", () => {
    const containerRef = createRef<HTMLDivElement>();
    render(
      <>
        <div ref={containerRef}>Selected message</div>
        <SelectionPopup containerRef={containerRef} onReply={vi.fn()} onAskInSideChat={vi.fn()} />
      </>,
    );
    selectContainer(containerRef.current!);
    expect(popupHtml()).toMatchSnapshot();
  });

  it("without a side chat: Reply only", () => {
    const containerRef = createRef<HTMLDivElement>();
    render(
      <>
        <div ref={containerRef}>Selected message</div>
        <SelectionPopup containerRef={containerRef} onReply={vi.fn()} />
      </>,
    );
    selectContainer(containerRef.current!);
    expect(popupHtml()).toMatchSnapshot();
    expect(screen.queryByRole("button", { name: "Ask in side chat" })).toBeNull();
  });
});
