// Characterization of the message hover toolbars and the error notice's actions (menus plan MN7):
// the markup, order, labels, disabled states and DOM attributes of each toolbar, captured from the
// code before its items move to the `chat/message/title` menu. The snapshots must stay equal.
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";

import { EditSentMessageContext } from "@/components/chat/editSentMessage";
import { ErrorBanner } from "@/components/blocks/StatusBlocks";
import type { Bubble } from "@/lib/renderItems";
import { ForkDialogContextProvider } from "@/shell/ForkDialogContext";

import { BubbleView } from "./chatBubbleParts";

afterEach(() => cleanup());

function userBubble(
  overrides: Partial<Extract<Bubble, { kind: "user" }>> = {},
): Extract<Bubble, { kind: "user" }> {
  return {
    kind: "user",
    itemId: "user_toolbar",
    content: [{ type: "input_text", text: "Summarize the release notes" }],
    createdAtS: 1_700_000_000,
    ...overrides,
  };
}

function assistantBubble(
  overrides: Partial<Extract<Bubble, { kind: "assistant" }>> = {},
): Extract<Bubble, { kind: "assistant" }> {
  return {
    kind: "assistant",
    responseId: "resp_toolbar",
    stableId: "toolbar_assistant",
    lifecycle: "completed",
    error: null,
    items: [{ kind: "text", itemId: "toolbar_text", text: "Here are the notes.", final: true }],
    createdAtS: 1_700_000_000,
    ...overrides,
  };
}

/** The toolbar: the element holding the link action's button, with its id and markup. */
function toolbarHtml(): string {
  const link = screen.getByTestId("copy-message-link");
  const toolbar = link.closest("div[id]");
  expect(toolbar).not.toBeNull();
  return toolbar!.outerHTML;
}

const FORK_AVAILABLE = { canFork: true, openForkDialog: () => {} };
const FORK_DISABLED = {
  canFork: true,
  disabledReason: "Forking this sandbox session is not supported yet.",
  openForkDialog: () => {},
};
const NOOP = () => {};
const QUERY_CLIENT = new QueryClient();

describe("message toolbars (characterization)", () => {
  it("user message: Copy, Edit and resend, Copy link", () => {
    render(
      <QueryClientProvider client={QUERY_CLIENT}>
        <EditSentMessageContext.Provider value={NOOP}>
          <BubbleView bubble={userBubble()} isLastAssistant={false} />
        </EditSentMessageContext.Provider>
      </QueryClientProvider>,
    );
    expect(toolbarHtml()).toMatchSnapshot();
  });

  it("user message without an edit handler: Copy, Copy link", () => {
    render(
      <QueryClientProvider client={QUERY_CLIENT}>
        <BubbleView bubble={userBubble()} isLastAssistant={false} />
      </QueryClientProvider>,
    );
    expect(toolbarHtml()).toMatchSnapshot();
  });

  it("pending user message: Copy, Copy link disabled, no edit before the server accepts it", () => {
    render(
      <QueryClientProvider client={QUERY_CLIENT}>
        <EditSentMessageContext.Provider value={NOOP}>
          <BubbleView
            bubble={userBubble({ pending: true, accepted: false })}
            isLastAssistant={false}
          />
        </EditSentMessageContext.Provider>
      </QueryClientProvider>,
    );
    expect(toolbarHtml()).toMatchSnapshot();
  });

  it("assistant message with fork available: Copy, Fork from here, Copy link", () => {
    render(
      <QueryClientProvider client={QUERY_CLIENT}>
        <ForkDialogContextProvider value={FORK_AVAILABLE}>
          <BubbleView bubble={assistantBubble()} isLastAssistant={false} />
        </ForkDialogContextProvider>
      </QueryClientProvider>,
    );
    expect(toolbarHtml()).toMatchSnapshot();
  });

  it("assistant message with fork disabled: Fork from here greyed with its reason", () => {
    render(
      <QueryClientProvider client={QUERY_CLIENT}>
        <ForkDialogContextProvider value={FORK_DISABLED}>
          <BubbleView bubble={assistantBubble()} isLastAssistant={false} />
        </ForkDialogContextProvider>
      </QueryClientProvider>,
    );
    expect(toolbarHtml()).toMatchSnapshot();
  });

  it("assistant message without a fork dialog: Copy, Copy link", () => {
    render(
      <QueryClientProvider client={QUERY_CLIENT}>
        <BubbleView bubble={assistantBubble()} isLastAssistant={false} />
      </QueryClientProvider>,
    );
    expect(toolbarHtml()).toMatchSnapshot();
  });

  it("streaming assistant message: no Fork from here", () => {
    render(
      <QueryClientProvider client={QUERY_CLIENT}>
        <ForkDialogContextProvider value={FORK_AVAILABLE}>
          <BubbleView
            bubble={assistantBubble({ lifecycle: "streaming" })}
            isLastAssistant={false}
          />
        </ForkDialogContextProvider>
      </QueryClientProvider>,
    );
    expect(toolbarHtml()).toMatchSnapshot();
  });
});

describe("error notice actions (characterization)", () => {
  it("a retryable error: the Retry button in its header row", () => {
    const { container } = render(
      <ErrorBanner
        message="API Error: Request rejected (429): workspace input tokens per minute rate limit"
        source="execution"
        code="rate_limit_exceeded"
        onRetry={async () => {}}
      />,
    );
    expect(container.innerHTML).toMatchSnapshot();
  });

  it("a workspace that is gone: the Continue in another directory fork action", () => {
    const { container } = render(
      <QueryClientProvider client={QUERY_CLIENT}>
        <ForkDialogContextProvider value={FORK_AVAILABLE}>
          <ErrorBanner
            message="The workspace is missing."
            source="execution"
            code="workspace_missing"
            onRetry={async () => {}}
          />
        </ForkDialogContextProvider>
      </QueryClientProvider>,
    );
    expect(container.innerHTML).toMatchSnapshot();
  });
});
