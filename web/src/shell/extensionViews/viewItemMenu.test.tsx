import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ProductMenusPolicy } from "@/menus/productMenus";

import type { RailTreeNode, RailView } from "../railViews";
import { ViewItemRow, viewItemArgs } from "./viewItemMenu";

const view = { id: "acme.tree.view" } as RailView;
const node = {
  handle: "row-1",
  label: "Build",
  contextValue: "task",
  resourcePath: "ci/build.yml",
} as RailTreeNode;

describe("viewItemArgs", () => {
  it("passes the view id and the row's id, label, contextValue and resource", () => {
    expect(viewItemArgs(view, node)).toEqual({
      view: "acme.tree.view",
      item: { id: "row-1", label: "Build", contextValue: "task", resourceUri: "ci/build.yml" },
    });
  });

  it("gives null for a row without a context value or resource", () => {
    const plain = { ...node, contextValue: undefined, resourcePath: undefined } as RailTreeNode;
    expect(viewItemArgs(view, plain)).toMatchObject({
      item: { contextValue: null, resourceUri: null },
    });
  });
});

describe("ViewItemRow", () => {
  it("draws the row alone when no entry is contributed (stock)", () => {
    const product = new ProductMenusPolicy().get();
    const { container } = render(
      <ViewItemRow view={view} node={node} product={product}>
        <span data-testid="row">Build</span>
      </ViewItemRow>,
    );
    expect(container.querySelector('[data-testid="row"]')).not.toBeNull();
    expect(container.firstElementChild?.getAttribute("data-testid")).toBe("row");
    expect(container.querySelector(".group.relative")).toBeNull();
  });
});
