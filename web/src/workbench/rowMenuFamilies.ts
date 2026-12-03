// The row menus' command families (menus plan MN11): an automation, a saved workflow, a grid and an
// inbox suggestion each take their id, and each family's action names are its command suffixes.
import { Disposable } from "@/vscodeExtensions/base";
import type { CommandRegistry } from "@/vscodeExtensions/commands";
import { registerRowCommands, rowCommandFamily } from "@/workbench/rowCommands";

export type AutomationRowAction = (typeof AUTOMATION_ROW.names)[number];

export const AUTOMATION_ROW = rowCommandFamily("omnigent.automation.", "automationId", [
  "runNow",
  "edit",
  "share",
  "clone",
  "pauseToggle",
  "delete",
] as const);

export const WORKFLOW_ROW = rowCommandFamily("omnigent.workflow.", "workflowId", [
  "run",
  "createAutomation",
  "clone",
  "delete",
] as const);

export type WorkflowRowAction = (typeof WORKFLOW_ROW.names)[number];

export type GridRowAction = (typeof GRID_ROW.names)[number];

export const GRID_ROW = rowCommandFamily("omnigent.grid.", "gridId", ["rename", "delete"] as const);

/** The inbox dismiss reasons, by the suggestion resolution they record (`DISMISS_REASONS`). */
export const INBOX_DISMISS_REASONS = [
  "alreadyDone",
  "useful",
  "notRelevant",
  "incorrect",
  "notNow",
] as const;

export type InboxDismissAction = (typeof INBOX_DISMISS_REASONS)[number];

export const INBOX_ITEM_ROW = rowCommandFamily("omnigent.inbox.dismiss.", "itemId", [
  ...INBOX_DISMISS_REASONS,
] as const);

/** Every row family's commands, registered with the host. */
export function registerRowMenuCommands(commands: CommandRegistry): Disposable {
  return Disposable.from(
    ...[AUTOMATION_ROW, WORKFLOW_ROW, GRID_ROW, INBOX_ITEM_ROW].map((family) =>
      registerRowCommands(commands, family),
    ),
  );
}
