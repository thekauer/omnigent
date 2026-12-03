import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { confirmForCaller, resetHostConfirmationsForTests } from "@/workbench/hostConfirmation";
import { standaloneWorkbenchScope } from "@/workbench/workbenchScope";
import { HostConfirmationHost } from "./HostConfirmationHost";

const DELETE = {
  title: "Delete automation?",
  description: "“Nightly” will be deleted. This cannot be undone.",
  confirmLabel: "Delete automation",
  destructive: true,
};
const CALLER = { extensionId: "acme.rows" };

afterEach(() => {
  resetHostConfirmationsForTests();
});

describe("HostConfirmationHost", () => {
  it("draws nothing until an extension asks", () => {
    const { container } = render(<HostConfirmationHost />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId("host-confirmation")).toBeNull();
  });

  it("asks with the host's words and the extension's id, and resolves on Confirm", async () => {
    render(<HostConfirmationHost />);
    let asked!: Promise<void>;
    act(() => {
      asked = confirmForCaller(
        CALLER,
        "omnigent.automation.delete",
        DELETE,
        standaloneWorkbenchScope,
      );
    });
    expect(await screen.findByText("Delete automation?")).toBeInTheDocument();
    expect(screen.getByTestId("host-confirmation-caller")).toHaveTextContent("acme.rows");
    // One at a time: a second request while the dialog is open is refused.
    await expect(
      confirmForCaller(CALLER, "omnigent.grid.delete", DELETE, standaloneWorkbenchScope),
    ).rejects.toThrow(/another confirmation is open/);
    fireEvent.click(screen.getByTestId("host-confirmation-confirm"));
    await expect(asked).resolves.toBeUndefined();
    expect(screen.queryByTestId("host-confirmation")).toBeNull();
  });

  it("refuses on Cancel, and when it unmounts with a request open", async () => {
    const { unmount } = render(<HostConfirmationHost />);
    let asked!: Promise<void>;
    act(() => {
      asked = confirmForCaller(
        CALLER,
        "omnigent.automation.delete",
        DELETE,
        standaloneWorkbenchScope,
      );
    });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await expect(asked).rejects.toThrow(/cancelled/);
    resetHostConfirmationsForTests();
    act(() => {
      asked = confirmForCaller(
        CALLER,
        "omnigent.automation.delete",
        DELETE,
        standaloneWorkbenchScope,
      );
    });
    await screen.findByText("Delete automation?");
    unmount();
    await expect(asked).rejects.toThrow(/cancelled/);
  });
});
