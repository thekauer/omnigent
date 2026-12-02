// Runs `omnigent.session.*` for a cached session no row or header has mounted (menus plan MN5).
// The availability mirrors the row's menu: owner-only actions refuse for others, and the
// destructive ones open the same dialogs (their confirmation holds whoever calls).
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";

import { showToast } from "@/components/ui/toast";
import { useServerInfo } from "@/lib/CapabilitiesContext";
import { useNavigate } from "@/lib/routing";
import { isSingleUserMode } from "@/lib/capabilities";
import { canCreateAutomationFromSession } from "@/lib/automationFromSession";
import { isIndentedSibling, isSessionPinned } from "@/lib/sessionFamilies";
import { SidebarConfigContext } from "@/lib/sidebarConfig";
import { isSessionStoppable } from "@/lib/sessionStop";
import { canFlagUnread, isConversationMuted } from "@/lib/sessionMute";
import {
  type Conversation,
  findCachedConversationRow,
  PINNED_CONVERSATIONS_KEY,
  type PinnedConversationsResult,
  useAutomationsEnabled,
  useSetConversationMuted,
  useTogglePinnedConversation,
} from "@/hooks/useConversations";
import { useSessionRunnerOnline } from "@/hooks/RunnerHealthProvider";
import {
  useConversationReadState,
  markConversationRead,
  markConversationUnread,
} from "@/hooks/useUnseenConversations";
import { useViewerId } from "@/hooks/useViewerId";
import { isOwnedByViewer, isPinOrderUnit } from "@/shell/sidebarNav";
import { useWorkbenchScope } from "@/workbench/workbenchScope";
import {
  sessionForkRefusal,
  setSessionCommandHost,
  SURFACE_ONLY_SESSION_ACTIONS,
  type SessionActionName,
} from "@/workbench/sessionCommands";

import { downloadSessionTranscript } from "./sessionExport";
import { useSessionActions } from "./useSessionActions";

interface PendingAction {
  readonly requestId: number;
  readonly sessionId: string;
  readonly action: SessionActionName;
  readonly settle: (error?: Error) => void;
}

/**
 * Mounted once in each mount's app shell; installs the session command host of that mount while
 * mounted, so a run in one embed never opens its dialogs in another. Each request is its own
 * entry, so calls in one tick each run and settle; an entry leaves once its action has run and any
 * dialog it opened has closed.
 */
export function SessionCommandHost(): ReactNode {
  const queryClient = useQueryClient();
  const mount = useWorkbenchScope();
  const [entries, setEntries] = useState<readonly PendingAction[]>([]);
  const lastRequest = useRef(0);

  useEffect(
    () =>
      setSessionCommandHost(
        mount,
        (sessionId, action) =>
          new Promise<void>((resolve, reject) => {
            if (SURFACE_ONLY_SESSION_ACTIONS.has(action)) {
              reject(new Error(`omnigent.session.${action} needs the session's row or header`));
              return;
            }
            if (!findCachedConversationRow(queryClient, sessionId)) {
              reject(new Error(`omnigent.session.${action}: the session is not loaded here`));
              return;
            }
            lastRequest.current += 1;
            const requestId = lastRequest.current;
            setEntries((current) => [
              ...current,
              {
                requestId,
                sessionId,
                action,
                settle: (error) => (error ? reject(error) : resolve()),
              },
            ]);
          }),
      ),
    [queryClient, mount],
  );

  const finish = useCallback((requestId: number) => {
    setEntries((current) => current.filter((entry) => entry.requestId !== requestId));
  }, []);

  return (
    <>
      {entries.map((pending) => (
        <PendingSessionAction key={pending.requestId} pending={pending} onDone={finish} />
      ))}
    </>
  );
}

function PendingSessionAction({
  pending,
  onDone,
}: {
  pending: PendingAction;
  onDone: (requestId: number) => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const conversation = findCachedConversationRow(queryClient, pending.sessionId);
  useEffect(() => {
    if (conversation) return;
    pending.settle(new Error(`omnigent.session.${pending.action}: the session is not loaded here`));
    onDone(pending.requestId);
  }, [conversation, pending, onDone]);
  if (!conversation) return null;
  return <HostedSessionAction conversation={conversation} pending={pending} onDone={onDone} />;
}

function HostedSessionAction({
  conversation,
  pending,
  onDone,
}: {
  conversation: Conversation;
  pending: PendingAction;
  onDone: (requestId: number) => void;
}): ReactNode {
  const serverInfo = useServerInfo();
  const viewerId = useViewerId();
  const queryClient = useQueryClient();
  const automationsEnabled = useAutomationsEnabled();
  const runnerOnline = useSessionRunnerOnline(conversation.id);
  const setMuted = useSetConversationMuted();
  const togglePinned = useTogglePinnedConversation();
  const readState = useConversationReadState(
    conversation.id,
    conversation.updated_at,
    conversation.status,
  );
  const navigate = useNavigate();
  const pinCap = useContext(SidebarConfigContext).pinCap;
  const actions = useSessionActions({
    conversation,
    label: conversation.title ?? conversation.id,
    viewerId,
    serverInfo,
    componentIdPrefix: "session.command",
  });

  const isOwner = isOwnedByViewer(conversation, viewerId);
  const isSingleUser = isSingleUserMode(serverInfo);
  const sharingOff = serverInfo !== "loading" && serverInfo.sharing_mode === "off";
  const isArchived = conversation.archived === true;
  const canStop =
    isSessionStoppable({
      labels: conversation.labels,
      hostId: conversation.host_id,
      runnerId: conversation.runner_id,
    }) && runnerOnline !== false;

  // The latest action body, run once per request; the dialog opens after this render.
  const runRef = useRef<() => void>(() => undefined);
  runRef.current = () => {
    let refusal: string | undefined;
    switch (pending.action) {
      case "pin": {
        // The row's cap: a new pin is refused once the pinned list is full.
        const pinned = isSessionPinned(conversation);
        const pinnedCount =
          queryClient
            .getQueryData<PinnedConversationsResult>(PINNED_CONVERSATIONS_KEY)
            ?.conversations.filter(isPinOrderUnit).length ?? 0;
        if (isArchived || isIndentedSibling(conversation)) refusal = "Session can't be pinned";
        else if (!pinned && pinnedCount >= pinCap) refusal = "Pin limit reached";
        else togglePinned.mutate({ id: conversation.id, pinned: !pinned });
        break;
      }
      case "addNestedAgent":
        // The row's rule: an owner's session that isn't archived, on a server with sibling sessions.
        if (!isOwner || isArchived || serverInfo === "loading" || !serverInfo.sibling_sessions)
          refusal = "Add nested agent isn't available here";
        else navigate(`/?sibling=${encodeURIComponent(conversation.id)}`);
        break;
      case "export":
        void downloadSessionTranscript(conversation.id).catch(() => {
          showToast("Export failed");
        });
        break;
      case "mute":
        if (serverInfo === "loading" || serverInfo.session_mute !== true)
          refusal = "Muting is unavailable";
        else setMuted.mutate({ id: conversation.id, muted: !isConversationMuted(conversation) });
        break;
      case "markUnread":
        if (!canFlagUnread(conversation) || readState.unseen) refusal = "Already unread";
        else markConversationUnread(conversation.id, conversation.updated_at);
        break;
      case "markRead":
        if (!readState.unseen) refusal = "Already read";
        else markConversationRead(conversation.id, conversation.updated_at);
        break;
      case "share":
        if (!isOwner || isSingleUser || sharingOff) refusal = "Only the owner can share";
        else actions.setShareOpen(true);
        break;
      case "fork":
        refusal = sessionForkRefusal(queryClient, conversation.id);
        if (!refusal) actions.setForkOpen(true);
        break;
      case "createAutomation":
        if (
          !canCreateAutomationFromSession({
            info: serverInfo,
            automationsEnabled,
            conversation,
            isOwner,
          })
        )
          refusal = "Automation can't be created from this session";
        else actions.setAutomationOpen(true);
        break;
      case "archive":
        if (!isOwner) refusal = "Only the owner can archive";
        else void actions.runArchive();
        break;
      case "stop":
        if (!isOwner || !canStop) refusal = "Only the owner can stop a running session";
        else actions.setStopOpen(true);
        break;
      case "delete":
        if (!isOwner && !isSingleUser) refusal = "Only the owner can delete";
        else actions.setDeleteOpen(true);
        break;
      case "leave":
        if (isOwner || isSingleUser) refusal = "Only a viewer can leave";
        else actions.setLeaveOpen(true);
        break;
      default:
        refusal = "Not available here";
    }
    pending.settle(
      refusal ? new Error(`omnigent.session.${pending.action}: ${refusal}`) : undefined,
    );
  };
  // Runs once per request (StrictMode runs effects twice), then waits for its dialogs to close.
  const ran = useRef(false);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    runRef.current();
    setChecked(true);
  }, [pending.requestId]);
  useEffect(() => {
    if (checked && !actions.dialogsOpen) onDone(pending.requestId);
  }, [checked, actions.dialogsOpen, onDone, pending.requestId]);

  return actions.dialogs;
}
