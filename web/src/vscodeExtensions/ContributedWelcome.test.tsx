import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RailViewRegistry } from "@/shell/railViews";
import { ContextKeyService } from "./contextKeys";
import { ContributedWelcome } from "./ContributedWelcome";
import { parseContributions } from "./contributions";
import { KeybindingService } from "./keybindings";
import { ViewsService } from "./viewsService";

afterEach(() => {
  cleanup();
});

describe("ContributedWelcome", () => {
  it("draws nothing in a stock window (no welcome contributed)", () => {
    const { container } = render(<ContributedWelcome hostId="omnigent.newSession.landing" />);
    expect(container.innerHTML).toBe("");
  });

  it("draws the contributed lines, with links that run the extension's command", () => {
    const executeCommand = vi.fn(() => Promise.resolve(undefined));
    const contextKeys = new ContextKeyService();
    const views = new ViewsService({
      registry: new RailViewRegistry(),
      contextKeys,
      executeCommand,
      keybindings: new KeybindingService({
        contextKeys,
        executeCommand: vi.fn(() => Promise.resolve(undefined)),
        logError: vi.fn(),
        target: new EventTarget() as unknown as Window,
      }),
      showError: vi.fn(),
    });
    const { contributions } = parseContributions("acme.welcome", {
      commands: [
        { command: "acme.welcome.about", title: "About" },
        { command: "acme.welcome.start", title: "Start" },
      ],
      viewsWelcome: [
        {
          view: "omnigent.newSession.landing",
          contents:
            "Welcome to [Acme](command:acme.welcome.about)\n[Start a project](command:acme.welcome.start)",
        },
      ],
    });
    views.addExtension("acme.welcome", contributions, {});
    views.extensionSettled("acme.welcome");

    render(<ContributedWelcome hostId="omnigent.newSession.landing" />);
    const wrap = screen.getByTestId("host-welcome");
    expect(wrap.getAttribute("data-host-welcome")).toBe("omnigent.newSession.landing");
    expect(wrap.textContent).toContain("Welcome to Acme");

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Acme" }));
    });
    expect(executeCommand).toHaveBeenLastCalledWith("acme.welcome.about", [], {
      extensionId: "acme.welcome",
    });
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Start a project" }));
    });
    expect(executeCommand).toHaveBeenLastCalledWith("acme.welcome.start", [], {
      extensionId: "acme.welcome",
    });
  });

  it("draws nothing for another host's id", () => {
    const { container } = render(<ContributedWelcome hostId="omnigent.chat.empty" />);
    expect(container.innerHTML).toBe("");
  });
});
