// The icon allowlist: names, the fallback, and the GitHub mark drawn like a lucide icon.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { isRailViewIconName, railViewIcon } from "./railViewIcons";

afterEach(cleanup);

describe("railViewIcons", () => {
  it("allows the listed names only", () => {
    expect(isRailViewIconName("github")).toBe(true);
    expect(isRailViewIconName("git-pull-request")).toBe(true);
    expect(isRailViewIconName("GitHub")).toBe(false);
    expect(isRailViewIconName("toString")).toBe(false);
    expect(railViewIcon("nope")).toBeUndefined();
  });

  it("draws the host's GitHub mark with the host's class, in currentColor, with no text", () => {
    const Icon = railViewIcon("github")!;
    const { container } = render(<Icon className="size-3.5 shrink-0" aria-hidden />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("class")).toBe("size-3.5 shrink-0");
    expect(svg.getAttribute("fill")).toBe("currentColor");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.querySelector("path")?.getAttribute("d")).toMatch(/^M12 \.297c-6\.63/);
    expect(svg.textContent).toBe("");
  });
});
