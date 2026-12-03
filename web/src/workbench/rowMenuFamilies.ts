// The row menus' command families (menus plan MN11): an automation, a saved workflow, a grid and an
// inbox suggestion each take their id, and each family's action names are its command suffixes.
// The actions that delete, run, create or change something without a dialog of their own confirm
// a third party's run in host UI (rule 10); edit, share, rename, create automation and workflow
// delete already open the host's dialog or inline editor.
import { Disposable } from "@/vscodeExtensions/base";
import type { CommandRegistry } from "@/vscodeExtensions/commands";
import { registerRowCommands, rowCommandFamily } from "@/workbench/rowCommands";

export type AutomationRowAction = (typeof AUTOMATION_ROW.names)[number];

/** The detail an automation row gives `pauseToggle`: what a run would do now. */
export const AUTOMATION_PAUSE = "pause";
export const AUTOMATION_RESUME = "resume";

export const AUTOMATION_ROW = rowCommandFamily(
  "omnigent.automation.",
  "automationId",
  ["runNow", "edit", "share", "clone", "pauseToggle", "delete"] as const,
  {
    runNow: (label) => ({
      title: "Run automation now?",
      description: `“${label}” will run now.`,
      confirmLabel: "Run now",
    }),
    clone: (label) => ({
      title: "Clone automation?",
      description: `A copy of “${label}” will be created.`,
      confirmLabel: "Clone",
    }),
    pauseToggle: (label, detail) =>
      detail === AUTOMATION_RESUME
        ? {
            title: "Resume automation?",
            description: `“${label}” will run on its schedule again.`,
            confirmLabel: "Resume",
          }
        : {
            title: "Pause automation?",
            description: `“${label}” will stop running until it is resumed.`,
            confirmLabel: "Pause",
          },
    delete: (label) => ({
      title: "Delete automation?",
      description: `“${label}” will be deleted. This cannot be undone.`,
      confirmLabel: "Delete automation",
      destructive: true,
    }),
  },
);

export const WORKFLOW_ROW = rowCommandFamily(
  "omnigent.workflow.",
  "workflowId",
  ["run", "createAutomation", "clone", "delete"] as const,
  {
    run: (label) => ({
      title: "Run workflow?",
      description: `A new session will run “${label}”.`,
      confirmLabel: "Run",
    }),
    clone: (label) => ({
      title: "Clone workflow?",
      description: `A copy of “${label}” will be created.`,
      confirmLabel: "Clone",
    }),
  },
);

export type WorkflowRowAction = (typeof WORKFLOW_ROW.names)[number];

export type GridRowAction = (typeof GRID_ROW.names)[number];

export const GRID_ROW = rowCommandFamily(
  "omnigent.grid.",
  "gridId",
  ["rename", "delete"] as const,
  {
    delete: (label) => ({
      title: "Delete grid?",
      description: `“${label}” will be deleted.`,
      confirmLabel: "Delete grid",
      destructive: true,
    }),
  },
);

/** The inbox dismiss reasons, by the suggestion resolution they record (`DISMISS_REASONS`). */
export const INBOX_DISMISS_REASONS = [
  "alreadyDone",
  "useful",
  "notRelevant",
  "incorrect",
  "notNow",
] as const;

export type InboxDismissAction = (typeof INBOX_DISMISS_REASONS)[number];

/** Each dismiss reason confirms a third party's run; the detail is the reason's label. */
const dismissConfirmation = (label: string, detail: string | undefined) => ({
  title: "Dismiss suggestion?",
  description:
    detail === undefined
      ? `“${label}” will be dismissed.`
      : `“${label}” will be dismissed as “${detail}”.`,
  confirmLabel: "Dismiss",
});

export const INBOX_ITEM_ROW = rowCommandFamily(
  "omnigent.inbox.dismiss.",
  "itemId",
  [...INBOX_DISMISS_REASONS] as const,
  Object.fromEntries(INBOX_DISMISS_REASONS.map((name) => [name, dismissConfirmation])),
);

/** Every row family's commands, registered with the host. */
export function registerRowMenuCommands(commands: CommandRegistry): Disposable {
  return Disposable.from(
    ...[AUTOMATION_ROW, WORKFLOW_ROW, GRID_ROW, INBOX_ITEM_ROW].map((family) =>
      registerRowCommands(commands, family),
    ),
  );
}
