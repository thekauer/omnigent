import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CornerUpLeftIcon, MessageSquarePlusIcon, MessagesSquareIcon } from "lucide-react";
import chatManifest from "@/builtinExtensions/omnigent.chat/package.json";
import { Button } from "@/components/ui/button";
import {
  resolveBuiltInMenu,
  type BuiltInMenuSource,
  useMountProductMenus,
} from "@/menus/builtInMenuList";
import { MenuIds, SELECTION_LABELS } from "@/menus/menuItems";
import { ToolbarItems } from "@/menus/ToolbarItems";
import { useOverlayRoot, useWorkbenchScope } from "@/workbench/workbenchScope";
import {
  chatCommandId,
  type SelectionActions,
  setSelectionActions,
} from "@/workbench/chatCommands";

const CHAT_SOURCE: BuiltInMenuSource = {
  extensionId: "omnigent.chat",
  contributes: chatManifest.contributes,
};

const POPUP_BUTTON_CLASS =
  "gap-1 shadow-md hover:bg-secondary hover:brightness-95 dark:hover:brightness-110";

export function SelectionPopup({
  containerRef,
  sessionId = null,
  onReply,
  onAskInSideChat,
}: {
  containerRef: React.RefObject<HTMLElement | null>;
  /** The session the selection is in; its `omnigent.chat.reply` and side chat commands use it. */
  sessionId?: string | null;
  onReply: (text: string) => void;
  // Present only when the session's harness supports side chat; renders the
  // "Ask in side chat" action beside Reply.
  onAskInSideChat?: (text: string) => void;
}) {
  const overlayRoot = useOverlayRoot();
  const [popup, setPopup] = useState<{ x: number; y: number; text: string } | null>(null);

  const updatePopup = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setPopup(null);
      return;
    }

    const text = sel.toString().trim();
    if (!text) {
      setPopup(null);
      return;
    }

    // Scope to the conversation container - ignore selections in the composer.
    const container = containerRef.current;
    if (!container) {
      setPopup(null);
      return;
    }
    const anchor = sel.anchorNode;
    if (!anchor || !container.contains(anchor)) {
      setPopup(null);
      return;
    }

    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    // Position the button just above the selection, horizontally centered.
    setPopup({ x: rect.left + rect.width / 2, y: rect.top, text });
  }, [containerRef]);

  useEffect(() => {
    document.addEventListener("mouseup", updatePopup);
    document.addEventListener("selectionchange", updatePopup);
    return () => {
      document.removeEventListener("mouseup", updatePopup);
      document.removeEventListener("selectionchange", updatePopup);
    };
  }, [updatePopup]);

  // An action runs on the text it was given, then clears the selection and the popup.
  const dismiss = useCallback(() => {
    window.getSelection()?.removeAllRanges();
    setPopup(null);
  }, []);
  const reply = useCallback(
    (text: string) => {
      onReply(text);
      dismiss();
    },
    [dismiss, onReply],
  );
  const askInSideChat = useCallback(
    (text: string) => {
      onAskInSideChat?.(text);
      dismiss();
    },
    [dismiss, onAskInSideChat],
  );

  // The popup offers its actions while it is shown, to the session's commands.
  const actions: SelectionActions = popup
    ? { reply, ...(onAskInSideChat ? { askInSideChat } : {}) }
    : {};
  const latestActions = useRef(actions);
  latestActions.current = actions;
  // The offer is for the text shown, so a command on other text is refused.
  const offeredText = popup?.text ?? null;
  const mount = useWorkbenchScope().id;
  const mountProduct = useMountProductMenus();
  useLayoutEffect(() => {
    if (sessionId === null || offeredText === null) return undefined;
    return setSelectionActions(sessionId, offeredText, () => latestActions.current, mount);
  }, [sessionId, offeredText, mount]);

  if (!popup) return null;

  const items = resolveBuiltInMenu(
    MenuIds.chatSelection,
    CHAT_SOURCE,
    { "omnigent.chat.canAskInSideChat": Boolean(onAskInSideChat) },
    mountProduct,
  );

  // Panel containment changes the fixed-position origin; use the viewport.
  return createPortal(
    <div
      style={{
        position: "fixed",
        // Translate left by 50% to center the button over the midpoint of the
        // selection, and up by 100% + 6px to sit just above the selection rect.
        left: popup.x,
        top: popup.y,
        transform: "translate(-50%, calc(-100% - 6px))",
        zIndex: 50,
      }}
    >
      <ToolbarItems
        menuId={MenuIds.chatSelection}
        items={items}
        args={{ sessionId, text: popup.text }}
        overrides={{ "omnigent.chat.canAskInSideChat": Boolean(onAskInSideChat) }}
        overflowLabel={SELECTION_LABELS.moreActions}
        contributable={sessionId !== null}
        keepSelection
        renderBuiltIn={(item) => {
          switch (item.id) {
            case chatCommandId("reply"):
              return (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  // Override shared-variant translucent hover - this button floats over text.
                  className={POPUP_BUTTON_CLASS}
                  onMouseDown={(e) => {
                    // Prevent the mousedown from clearing the selection before we read it.
                    e.preventDefault();
                  }}
                  onClick={() => reply(popup.text)}
                >
                  <CornerUpLeftIcon className="size-3.5" />
                  {SELECTION_LABELS.reply}
                </Button>
              );
            case chatCommandId("askInSideChat"):
              return onAskInSideChat ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className={POPUP_BUTTON_CLASS}
                  onMouseDown={(e) => {
                    e.preventDefault();
                  }}
                  onClick={() => askInSideChat(popup.text)}
                >
                  <MessagesSquareIcon className="size-3.5" />
                  {SELECTION_LABELS.askInSideChat}
                </Button>
              ) : null;
            default:
              return null;
          }
        }}
      />
    </div>,
    overlayRoot ?? document.body,
  );
}

// Prevent the mousedown from clearing the selection before it is read.
function keepSelection(event: React.MouseEvent) {
  event.preventDefault();
}

/**
 * The popup's buttons on their own, for a selection tracked elsewhere, such as text selected
 * inside a sandboxed space frame. `position` is the selection's top center in viewport
 * coordinates.
 */
export function SelectionPopupActions({
  position,
  onReply,
  onAskInSideChat,
  onAddComment,
  note,
}: {
  position: { x: number; y: number };
  onReply: () => void;
  onAskInSideChat?: () => void;
  /** Comments on the selection, like a file's Add comment. */
  onAddComment?: () => void;
  /** A line under the actions, for example that the selection was shortened. */
  note?: string;
}) {
  const overlayRoot = useOverlayRoot();
  // Panel containment changes the fixed-position origin; use the viewport.
  return createPortal(
    <div
      style={{
        position: "fixed",
        // Translate left by 50% to center the buttons over the midpoint of the
        // selection, and up by 100% + 6px to sit just above the selection rect.
        left: position.x,
        top: position.y,
        transform: "translate(-50%, calc(-100% - 6px))",
        zIndex: 50,
      }}
    >
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className={POPUP_BUTTON_CLASS}
        onMouseDown={keepSelection}
        onClick={onReply}
      >
        <CornerUpLeftIcon className="size-3.5" />
        Reply
      </Button>
      {onAskInSideChat ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className={POPUP_BUTTON_CLASS}
          onMouseDown={keepSelection}
          onClick={onAskInSideChat}
        >
          <MessagesSquareIcon className="size-3.5" />
          Ask in side chat
        </Button>
      ) : null}
      {onAddComment ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className={POPUP_BUTTON_CLASS}
          onMouseDown={keepSelection}
          onClick={onAddComment}
        >
          <MessageSquarePlusIcon className="size-3.5" />
          Add comment
        </Button>
      ) : null}
      {note ? (
        <p className="mt-1 rounded-md bg-popover px-2 py-1 text-xs text-muted-foreground shadow-md">
          {note}
        </p>
      ) : null}
    </div>,
    overlayRoot ?? document.body,
  );
}
