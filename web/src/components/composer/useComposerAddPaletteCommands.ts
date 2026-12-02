// With quick_pick_palette on, ⌘K runs the composer's Add menu actions: the same
// availability and handlers as the menu's items, under "Composer".

import {
  LightbulbIcon,
  type LucideIcon,
  MessagesSquareIcon,
  PaperclipIcon,
  TargetIcon,
} from "lucide-react";
import { useMemo, useRef } from "react";

import { showToast } from "@/components/ui/toast";
import { useMountProductMenus } from "@/menus/builtInMenuList";
import { productHidesCommand } from "@/menus/productMenuRules";
import { useQuickPickPaletteCommands } from "@/shell/screenCommands/useQuickPickPaletteCommands";
import type { PaletteCommand } from "@/store/paletteCommands";
import { currentExtensionHost } from "@/vscodeExtensions/extensionHost";
import { chatCommandId } from "@/workbench/chatCommands";

import type { ComposerAddAction, ComposerAddActionId } from "./composerAddActions";

const ICONS: Record<ComposerAddActionId, LucideIcon> = {
  attach: PaperclipIcon,
  "side-chat": MessagesSquareIcon,
  goal: TargetIcon,
  plan: LightbulbIcon,
};

const KEYWORDS: Record<ComposerAddActionId, string[]> = {
  attach: ["upload", "file", "image", "add"],
  "side-chat": ["btw", "aside", "question", "fork"],
  goal: ["objective", "target"],
  plan: ["planning", "mode", "toggle"],
};

// They open a file picker, a dialog or the side chat, which should get focus once ⌘K closes.
const MOVES_FOCUS = new Set<ComposerAddActionId>(["attach", "side-chat", "goal"]);

// The built-in command each action runs (`omnigent.chat.*`, registered by `registerChatCommands`).
const COMMAND_OF: Record<ComposerAddActionId, string> = {
  attach: chatCommandId("attach"),
  "side-chat": chatCommandId("newSideChat"),
  goal: chatCommandId("setGoal"),
  plan: chatCommandId("togglePlanMode"),
};

export type ComposerAddHandlers = Partial<Record<ComposerAddActionId, () => void>>;

const NO_COMMANDS: PaletteCommand[] = [];

/** The heading the composer's ⌘K rows share. */
export const COMPOSER_PALETTE_HEADING = "Composer";

/**
 * Offers `actions` under `source` while the menu is mounted; no source offers none. A row runs its
 * `omnigent.chat.*` command with the composer's `args`, so the product's `hiddenCommands` and
 * `replace` apply as they do to the menu; a row the product hides is not listed.
 */
export function useComposerAddPaletteCommands(
  source: string | undefined,
  actions: readonly ComposerAddAction[],
  handlers: ComposerAddHandlers,
  args: object = {},
): void {
  const latest = useRef(handlers);
  latest.current = handlers;
  const product = useMountProductMenus();
  const signature = JSON.stringify(actions);
  const argsSignature = JSON.stringify(args);
  const commands = useMemo<PaletteCommand[]>(
    () =>
      source === undefined
        ? NO_COMMANDS
        : actions
            .filter((action) => !productHidesCommand(product, COMMAND_OF[action.id]))
            .map((action) => ({
              id: `${source}.${action.id}`,
              label: action.label,
              icon: ICONS[action.id],
              keywords: KEYWORDS[action.id],
              availability: action.availability,
              movesFocus: MOVES_FOCUS.has(action.id),
              run: () => runAction(action.id, COMMAND_OF[action.id], args, latest.current),
            })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the signatures cover `actions` and `args`.
    [source, signature, argsSignature, product],
  );
  useQuickPickPaletteCommands(source ?? "composer", COMPOSER_PALETTE_HEADING, commands);
}

/**
 * Runs an action's command through the window's command registry, which applies the product's
 * gate (a replacement runs in its place); without an extension host, the menu's handler runs.
 */
function runAction(
  id: ComposerAddActionId,
  command: string,
  args: object,
  handlers: ComposerAddHandlers,
): void {
  const host = currentExtensionHost();
  if (!host) {
    handlers[id]?.();
    return;
  }
  host.commands
    .execute(command, [args], () => {})
    .catch((error: unknown) => {
      showToast(error instanceof Error ? error.message : String(error));
    });
}
