// Characterization of the composer's "+" menu as each caller draws it (menus plan MN8): the
// trigger and the opened menu's markup, in the chat page, the new chat dialog and the side chat,
// with a plan or goal active, with no saved workflows, and with or without projects. Captured
// from the code before the menu moved to the `chat/input` and `chat/input/add` menus; the same
// snapshots must hold after it.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ComposerAddMenu } from "./ComposerAddMenu";

const SAVED = [
  { id: "a".repeat(32), name: "Triage flaky tests", description: "Finds and fixes flaky tests." },
  { id: "b".repeat(32), name: "Release notes", description: "Drafts the release notes." },
];
const PROJECTS = [{ name: "alpha" }, { name: "beta" }];

/** The chat page's composer: goal and plan, side chat, and workflows through the dialog. */
const CHAT_PAGE: Partial<ComponentProps<typeof ComposerAddMenu>> = {
  disabled: false,
  attachDisabled: false,
  showGoal: true,
  showPlan: true,
  planActive: false,
  onGoal: vi.fn(),
  goalDisabled: false,
  goalDescription: "Set a goal for this session",
  onPlan: vi.fn(),
  planDisabled: false,
  onSideChat: vi.fn(),
  onWorkflow: vi.fn(),
  savedWorkflows: SAVED,
  onRunSavedWorkflow: vi.fn(),
  onOpen: vi.fn(),
  paletteSource: "composer:sess_chat",
  testIdPrefix: "composer",
};

/** The new chat dialog's composer: plan and projects, workflows, no goal or side chat. */
const NEW_CHAT: Partial<ComponentProps<typeof ComposerAddMenu>> = {
  disabled: false,
  testIdPrefix: "new-chat-landing",
  showGoal: true,
  showPlan: true,
  planLabel: "Enter Plan mode",
  planActive: false,
  onPlan: vi.fn(),
  projects: PROJECTS,
  onProjectSelect: vi.fn(),
  onWorkflow: vi.fn(),
  savedWorkflows: SAVED,
  onRunSavedWorkflow: vi.fn(),
  onOpen: vi.fn(),
};

/** The side chat's composer: attach only. */
const SIDE_CHAT: Partial<ComponentProps<typeof ComposerAddMenu>> = {
  disabled: false,
  showGoal: false,
  showPlan: false,
  planActive: false,
  testIdPrefix: "side-chat",
};

function renderCaller(props: Partial<ComponentProps<typeof ComposerAddMenu>>) {
  render(<ComposerAddMenu disabled={false} planActive={false} onAttach={vi.fn()} {...props} />);
}

/** Opens the menu and returns its normalized markup (Radix ids masked). */
function openMenu(prefix: string): void {
  fireEvent.pointerDown(screen.getByTestId(`${prefix}-attach`), { button: 0 });
}

function openedMarkup(prefix: string): string {
  return normalize(screen.getByTestId(`${prefix}-add-menu`).outerHTML);
}

function normalize(html: string): string {
  return html.replace(/radix-[\w:-]+/g, "radix-ID").replace(/:r[\w]+:/g, ":rID:");
}

function triggerMarkup(prefix: string): string {
  return normalize(screen.getByTestId(`${prefix}-attach`).outerHTML);
}

afterEach(cleanup);

describe("characterization: the composer's + menu per caller", () => {
  it("the chat page, idle", () => {
    renderCaller({ ...CHAT_PAGE, onAttach: vi.fn() });
    expect(triggerMarkup("composer")).toMatchSnapshot("chat page trigger");
    openMenu("composer");
    expect(openedMarkup("composer")).toMatchSnapshot("chat page idle");
  });

  it("the chat page with plan and goal active", () => {
    renderCaller({ ...CHAT_PAGE, onAttach: vi.fn(), planActive: true, goalActive: true });
    openMenu("composer");
    expect(openedMarkup("composer")).toMatchSnapshot("chat page plan and goal active");
  });

  it("the chat page with no saved workflows", () => {
    renderCaller({ ...CHAT_PAGE, onAttach: vi.fn(), savedWorkflows: [] });
    openMenu("composer");
    expect(openedMarkup("composer")).toMatchSnapshot("chat page no workflows");
  });

  it("the chat page with attach, goal and plan unavailable", () => {
    renderCaller({
      ...CHAT_PAGE,
      onAttach: vi.fn(),
      attachDisabled: true,
      goalDisabled: true,
      planDisabled: true,
      onSideChat: undefined,
      onGoal: undefined,
      planUnavailableReason: "This harness does not support plan mode",
    });
    openMenu("composer");
    expect(openedMarkup("composer")).toMatchSnapshot("chat page unavailable");
  });

  it("the new chat dialog with projects", () => {
    renderCaller({ ...NEW_CHAT, onAttach: vi.fn() });
    openMenu("new-chat-landing");
    expect(openedMarkup("new-chat-landing")).toMatchSnapshot("new chat with projects");
  });

  it("the new chat dialog with no projects, the projects list opened", () => {
    renderCaller({ ...NEW_CHAT, onAttach: vi.fn(), projects: [] });
    openMenu("new-chat-landing");
    fireEvent.click(screen.getByText("Work in a project"));
    expect(openedMarkup("new-chat-landing")).toMatchSnapshot("new chat no projects list");
  });

  it("the new chat dialog with the workflows list opened", () => {
    renderCaller({ ...NEW_CHAT, onAttach: vi.fn(), planActive: true });
    openMenu("new-chat-landing");
    fireEvent.click(screen.getByTestId("composer-workflow-action"));
    expect(openedMarkup("new-chat-landing")).toMatchSnapshot("new chat workflows list");
  });

  it("the side chat", () => {
    renderCaller({ ...SIDE_CHAT, onAttach: vi.fn() });
    openMenu("side-chat");
    expect(openedMarkup("side-chat")).toMatchSnapshot("side chat");
  });
});
