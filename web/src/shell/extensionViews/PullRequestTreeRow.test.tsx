// A pull request tree row: the state its URL reads for the session, and the Pull Requests
// tab it opens on a click.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reveal = vi.hoisted(() => vi.fn());
const read = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock("../revealPullRequest", () => ({ revealPullRequest: reveal }));
vi.mock("@/hooks/usePullRequests", () => ({
  usePullRequestInfo: () => read.current,
  normalizePullRequestInfo: (raw: unknown) => raw,
}));

import { PullRequestTreeRow } from "./PullRequestTreeRow";

const URL_ = "https://4.gitspoke.cloud.databricks.com/acme/app/pull/12";
const pr = (state: string, is_draft = false) => ({
  url: URL_,
  state,
  is_draft,
  title: "Add the thing",
});

beforeEach(() => {
  reveal.mockReset();
});
afterEach(cleanup);

function renderRow() {
  return render(<PullRequestTreeRow sessionId="s1" label="acme/app #12" url={URL_} depth={0} />);
}

describe("PullRequestTreeRow", () => {
  it.each([
    ["OPEN", false, "Open"],
    ["OPEN", true, "Draft"],
    ["MERGED", false, "Merged"],
    ["CLOSED", false, "Closed"],
  ])("draws %s (draft %s) as %s with its identity and title", (state, isDraft, badge) => {
    read.current = { isLoading: false, error: null, data: { pr: pr(state, isDraft) } };
    renderRow();
    expect(screen.getByText("acme/app #12")).toBeTruthy();
    expect(screen.getByText("Add the thing")).toBeTruthy();
    expect(screen.getByLabelText(`Pull request status: ${badge}`)).toBeTruthy();
  });

  it("says it is loading until the read answers, and when it cannot be read", () => {
    read.current = { isLoading: true, error: null, data: undefined };
    const { unmount } = renderRow();
    expect(screen.getByText("Loading…")).toBeTruthy();
    unmount();
    read.current = { isLoading: false, error: new Error("offline"), data: undefined };
    renderRow();
    expect(screen.getByText("Status unavailable")).toBeTruthy();
  });

  it("shows the Pull Requests tab for its URL on a click", () => {
    read.current = { isLoading: false, error: null, data: { pr: pr("OPEN") } };
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /acme\/app #12/ }));
    expect(reveal).toHaveBeenCalledWith("s1", URL_);
  });
});
