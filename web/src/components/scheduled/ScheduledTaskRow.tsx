// One row in the Tasks list, rendered as a CARD (border + subtle background +
// rounded corners + internal padding; the list stacks these with a gap). Layout:
// bold task title on line 1 (+ a small "Paused" pill when paused), a single
// muted subline on line 2 with the human-readable schedule summary ("Weekdays
// at 8:00 AM") followed by the next-run time ("· Next run in 3 hours") when
// armed.
//
// The next-run time is derived from the scheduler's authoritative `nextRunAt`
// (an ISO string the server computes): we only FORMAT the delta from that
// instant (a full-words "in N hours / days" label), never recompute WHICH
// instant is next on the client — so the "no client countdown" rule (a
// client-recomputed instant can't match the server anchor for INTERVAL>1 rules)
// is not violated. Paused rows are NOT dimmed — the title stays fully legible
// and the pill is the sole paused signal. A hover-revealed ellipsis (⋯) action
// menu (Run now / Edit / Share / Clone / Pause or Resume / Delete) sits on the right;
// right-clicking the card opens the same actions as a context menu. On an
// automation shared with the viewer the subline names its owner, and every
// action shows disabled with a tooltip saying only the owner can take it.

import {
  type ComponentProps,
  type ComponentType,
  type ReactNode,
  useId,
  useMemo,
  useState,
} from "react";
import {
  BuiltInMenuRows,
  type BuiltInMenuSource,
  resolveBuiltInMenu,
  useMountProductMenus,
} from "@/menus/builtInMenuList";
import { MenuIds } from "@/menus/menuItems";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import automationsManifest from "@/builtinExtensions/omnigent.automations/package.json";
import {
  AUTOMATION_PAUSE,
  AUTOMATION_RESUME,
  AUTOMATION_ROW,
  type AutomationRowAction,
} from "@/workbench/rowMenuFamilies";
import { type RowActions, useRowActions } from "@/workbench/rowCommands";
import {
  CirclePlayIcon,
  CopyIcon,
  MoreHorizontalIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  ShareIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import { useServerInfo } from "@/lib/CapabilitiesContext";
import { isFeatureEnabled } from "@/lib/capabilities";
import { useNavigate } from "@/lib/routing";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { describeSchedule, formatNextRunAt } from "@/lib/scheduleText";
import { isTriggerPrompt } from "./triggerTemplates";
import { automationOwnerName, isSharedWithViewer, OWNER_ONLY_REASONS } from "./ownerOnlyActions";
import { useOmnigentAnalytics } from "@/lib/analytics";
import {
  FACTORY_WATCHER_SETTINGS_MESSAGE,
  FactoryWatcherProvider,
  useFactoryWatcher,
} from "@/hooks/useFactoryWatcher";
import type { ScheduledTask } from "@/lib/scheduledTasksApi";

export function ScheduledTaskRow(props: ComponentProps<typeof ScheduledTaskRowContent>) {
  return (
    <FactoryWatcherProvider task={props.task}>
      <ScheduledTaskRowContent {...props} />
    </FactoryWatcherProvider>
  );
}

function ScheduledTaskRowContent({
  task,
  now,
  onEdit,
  onPauseToggle,
  onRunNow,
  onDelete,
  onShare,
  shareDisabledReason,
  onClone,
  busy,
  hideActions = false,
}: {
  task: ScheduledTask;
  // The current wall-clock time, supplied by the parent's shared `useNow` ticker
  // so the relative next-run label ("in 3 hours") re-renders and stays fresh as
  // time passes. Passed in (not read here) to keep the row a pure function of
  // props — one ticker for the whole list, and deterministic in tests.
  now: Date;
  onEdit: (task: ScheduledTask) => void;
  onPauseToggle: (task: ScheduledTask) => void;
  onRunNow: (task: ScheduledTask) => void;
  /** Omitted, the menu has no Delete. */
  onDelete?: (task: ScheduledTask) => void;
  /** Offers Share when set: the viewer owns the task and the server can share automations. */
  onShare?: (task: ScheduledTask) => void;
  /** Shows Share disabled with this reason, e.g. while the server turns sharing off. */
  shareDisabledReason?: string;
  /** Offers Clone when set: the server can copy an automation under a new ID. */
  onClone?: (task: ScheduledTask) => void;
  busy: boolean;
  /** Drops the ⋯ and right-click menus, for a viewer who may take none of the actions. */
  hideActions?: boolean;
}) {
  const navigate = useNavigate();
  const { trackClick } = useOmnigentAnalytics();
  const watcher = useFactoryWatcher();
  const info = useServerInfo();
  const detailPageEnabled = isFeatureEnabled(info, "automations_v2");
  const triggerMode = task.sessionMode === "continue" && isTriggerPrompt(task.prompt);
  const [menuOpen, setMenuOpen] = useState(false);
  const failureLabelId = useId();
  const failed = task.lastRunStatus === "failed";
  const paused = task.state === "paused";
  const readOnly = isSharedWithViewer(task);
  // Subtitle: the schedule summary, plus the SERVER's next-run time when armed
  // (active tasks only — a paused task has null nextRunAt). We only format the
  // delta from the server value against the ticking `now`; we never recompute
  // WHICH instant is next on the client.
  const scheduleSummary = useMemo(
    () => describeSchedule(task.rrule, task.timezone),
    [task.rrule, task.timezone],
  );
  const nextRun = useMemo(() => formatNextRunAt(task.nextRunAt, now), [task.nextRunAt, now]);

  // Navigate to the task's detail page from the card BODY. The ⋯ menu (trigger
  // + portalled content) stops propagation so opening / using it never also
  // navigates. Rendered as a real <button> so keyboard (Enter/Space) and focus
  // come for free; the ⋯ trigger is a sibling, not a descendant, so there's no
  // nested-interactive-element (button-in-button) violation.
  function handleNavigate() {
    navigate(`/tasks/${task.id}`);
  }

  const body = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-[15px] font-semibold">{task.name}</span>
        {failed && (
          <span
            id={failureLabelId}
            role="img"
            aria-label="Last run failed"
            title="Last run failed"
            className="relative z-10 shrink-0 text-status-red"
            data-testid="task-failed-warning"
          >
            <TriangleAlertIcon className="size-4" aria-hidden="true" />
          </span>
        )}
        {paused && (
          <span
            data-testid="task-paused-pill"
            className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
          >
            Paused
          </span>
        )}
      </span>
      <span className="truncate text-ui text-muted-foreground/80" data-testid="task-schedule-line">
        {readOnly && (
          <>
            <span data-testid="task-owner">Shared by {automationOwnerName(task)}</span>
            {" · "}
          </>
        )}
        {triggerMode ? "Runs when new items match" : scheduleSummary}
        {!triggerMode && nextRun && (
          <>
            {" · "}
            <span data-testid="task-next-run">Next run {nextRun}</span>
          </>
        )}
      </span>
    </>
  );

  // Each action's closure, offered to the automation commands while the row is mounted (menus plan
  // MN11); an action the menu shows disabled is not offered.
  const automationActions: RowActions<AutomationRowAction> = {
    runNow:
      readOnly || triggerMode || !watcher.canRun
        ? undefined
        : () => {
            trackClick("tasks.scheduled.run_now", "button");
            onRunNow(task);
          },
    edit: readOnly || watcher.restricted
      ? undefined
      : () => {
          trackClick("tasks.scheduled.edit", "button");
          onEdit(task);
        },
    share:
      readOnly || watcher.restricted || !onShare || shareDisabledReason
        ? undefined
        : () => {
            trackClick("tasks.scheduled.share", "button");
            onShare(task);
          },
    clone:
      readOnly || watcher.restricted || !onClone
        ? undefined
        : () => {
            trackClick("tasks.scheduled.clone", "button");
            onClone(task);
          },
    pauseToggle: readOnly || watcher.restricted
      ? undefined
      : () => {
          trackClick("tasks.scheduled.pause_resume", "button");
          onPauseToggle(task);
        },
    delete:
      readOnly || watcher.restricted || !onDelete
        ? undefined
        : () => {
            trackClick("tasks.scheduled.delete", "button");
            onDelete?.(task);
          },
  };
  useRowActions(AUTOMATION_ROW, task.id, automationActions, {
    label: task.name,
    details: { pauseToggle: paused ? AUTOMATION_RESUME : AUTOMATION_PAUSE },
  });

  const menuItemProps = {
    task,
    paused,
    triggerMode,
    readOnly,
    shareOffered: onShare !== undefined,
    cloneOffered: onClone !== undefined,
    deleteOffered: onDelete !== undefined,
    shareDisabledReason,
    actions: automationActions,
    watcherRestricted: watcher.restricted,
    watcherCanRun: watcher.canRun,
    onOpenWatcher: () => navigate(`/tasks/${encodeURIComponent(task.id)}`),
  };

  const card = (
    <div
      data-testid="scheduled-task-row"
      data-state={task.state}
      className={cn(
        // Card chrome — matching the app's card vocabulary (`rounded-xl border
        // border-border bg-card`, see InboxPage rows / the Card component): a
        // visible border, subtle card background, rounded corners, and internal
        // padding. The list container (TasksPage) stacks these with a `gap` so
        // there is vertical spacing between cards. `group relative` lets the
        // absolutely-positioned ⋯ trigger hover-reveal; `pr-12` keeps the text
        // clear of the inset button, whose `right-3` matches the card's `px-4`
        // inset so the two edges are symmetric. A subtle `hover:bg-muted/40`
        // keeps the full-card hover affordance. Paused rows are NOT dimmed — the
        // title must stay legible (AA); the "Paused" pill is the sole signal.
        "group relative flex items-center gap-3 rounded-xl border border-border bg-card py-3 pl-4 transition-colors hover:bg-muted/40",
        !hideActions && "pr-12",
      )}
    >
      {/* Stretch the body's hit area across the card while keeping the menu
          trigger above it. */}
      {detailPageEnabled ? (
        <button
          type="button"
          data-testid="task-row-open"
          onClick={handleNavigate}
          aria-label={`Open ${task.name}`}
          aria-describedby={failed ? failureLabelId : undefined}
          className="flex min-w-0 flex-1 cursor-pointer flex-col text-left after:absolute after:inset-0 after:content-['']"
        >
          {body}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col">{body}</div>
      )}

      {/* Hover-revealed ellipsis menu, mirroring the sidebar conversation-row
          action button: absolute-positioned on the right, hidden until the row
          is hovered / focused, and kept surfaced while the menu is open via
          `aria-expanded`. */}
      {!hideActions && (
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${task.name}`}
            data-testid="task-row-menu"
            disabled={busy}
            // Sit above the body's hit area; don't bubble into card navigation.
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className={cn(
              "-translate-y-1/2 absolute top-1/2 right-3 z-10 transition-opacity",
              "md:opacity-0 md:group-hover:opacity-100 md:group-has-[:focus-visible]:opacity-100",
              "md:aria-expanded:opacity-100",
            )}
          >
            <MoreHorizontalIcon className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        {/* The menu content portals to the body, so a click inside it can't
            bubble to the card; guard anyway for the rare non-portalled path and
            to keep item selection from triggering navigation. */}
        <DropdownMenuContent
          align="end"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <TaskMenuItems Item={DropdownMenuItem} family="dropdown" {...menuItemProps} />
        </DropdownMenuContent>
      </DropdownMenu>
      )}
    </div>
  );

  // Right-clicking the card opens the same actions in place of the browser menu.
  if (hideActions) return card;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild disabled={busy}>
        {card}
      </ContextMenuTrigger>
      <ContextMenuContent
        className="min-w-40"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <TaskMenuItems Item={ContextMenuItem} family="context" {...menuItemProps} />
      </ContextMenuContent>
    </ContextMenu>
  );
}

// Item props shared by the dropdown and context-menu item primitives.
interface TaskMenuItemProps {
  children?: ReactNode;
  variant?: "default" | "destructive";
  disabled?: boolean;
  onSelect?: (event: Event) => void;
  "data-testid"?: string;
}

// A menu action shown but disabled, with a tooltip saying why. Disabled items
// take no pointer events, so the wrapper owns the hover.
function DisabledTaskMenuItem({
  Item,
  reason,
  testId,
  children,
}: {
  Item: ComponentType<TaskMenuItemProps>;
  reason: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div>
          <Item disabled data-testid={testId}>
            {children}
          </Item>
        </div>
      </TooltipTrigger>
      <TooltipContent side="left">{reason}</TooltipContent>
    </Tooltip>
  );
}

// The action list, drawn from `automation/context` (omnigent.automations) under both the ⋯ dropdown
// and the card's right-click menu. A row's actions it can't run show disabled, with the reason.
const AUTOMATION_SOURCE: BuiltInMenuSource = {
  extensionId: "omnigent.automations",
  contributes: automationsManifest.contributes,
};

const AUTOMATION_OWNER_REASON: Record<AutomationRowAction, string> = {
  runNow: OWNER_ONLY_REASONS.runNow,
  edit: OWNER_ONLY_REASONS.edit,
  share: OWNER_ONLY_REASONS.share,
  clone: OWNER_ONLY_REASONS.clone,
  pauseToggle: OWNER_ONLY_REASONS.pause,
  delete: OWNER_ONLY_REASONS.delete,
};

/** The owner-only reason for an action a shared automation shows disabled. */
function ownerOnlyReasonOf(name: AutomationRowAction, paused: boolean): string {
  if (name === "pauseToggle" && paused) return OWNER_ONLY_REASONS.resume;
  return AUTOMATION_OWNER_REASON[name];
}

function TaskMenuItems({
  Item,
  family,
  task,
  paused,
  triggerMode,
  readOnly,
  shareOffered,
  cloneOffered,
  deleteOffered,
  shareDisabledReason,
  actions,
  watcherRestricted,
  watcherCanRun,
  onOpenWatcher,
}: {
  Item: ComponentType<TaskMenuItemProps>;
  family: "dropdown" | "context";
  task: ScheduledTask;
  paused: boolean;
  triggerMode: boolean;
  /** The automation is shared with the viewer, so every action is the owner's. */
  readOnly: boolean;
  /** The row was given Share and Clone (the viewer owns it, and the server can do them). */
  shareOffered: boolean;
  cloneOffered: boolean;
  /** The page passed `onDelete`; without it the menu has no Delete. */
  deleteOffered: boolean;
  shareDisabledReason?: string;
  actions: RowActions<AutomationRowAction>;
  /** The factory watcher restricts this automation's actions; the menu says why. */
  watcherRestricted: boolean;
  watcherCanRun: boolean;
  onOpenWatcher: () => void;
}) {
  const product = useMountProductMenus();
  const keys = {
    "omnigent.automation.triggerMode": triggerMode,
    "omnigent.automation.readOnly": readOnly,
    // A shared automation shows Share and Clone disabled, as the owner-only actions do.
    "omnigent.automation.shareShown": readOnly || shareOffered,
    "omnigent.automation.shareBlocked": shareDisabledReason !== undefined,
    "omnigent.automation.cloneShown": cloneOffered,
    "omnigent.automation.deleteShown": deleteOffered,
    "omnigent.automation.paused": paused,
  };
  const items = resolveBuiltInMenu(MenuIds.automationContext, AUTOMATION_SOURCE, keys, product);
  const renderBuiltIn = (item: ResolvedMenuItem): ReactNode => {
    const name = item.id.slice(AUTOMATION_ROW.prefix.length) as AutomationRowAction;
    const testId = AUTOMATION_TEST_IDS[name];
    const content = automationContent(name, paused);
    const runBlocked = name === "runNow" && !watcherCanRun;
    if (!item.enabled || watcherRestricted || runBlocked) {
      const reason = watcherRestricted
        ? FACTORY_WATCHER_SETTINGS_MESSAGE
        : readOnly || runBlocked
          ? ownerOnlyReasonOf(name, paused)
          : name === "share"
            ? shareDisabledReason
            : undefined;
      if (reason === undefined) {
        return (
          <Item disabled data-testid={testId}>
            {content}
          </Item>
        );
      }
      return (
        <DisabledTaskMenuItem Item={Item} reason={reason} testId={testId}>
          {content}
        </DisabledTaskMenuItem>
      );
    }
    return (
      <Item
        variant={name === "delete" ? "destructive" : undefined}
        onSelect={() => void actions[name]?.()}
        data-testid={testId}
      >
        {content}
      </Item>
    );
  };
  return (
    <>
      {watcherRestricted && <Item onSelect={onOpenWatcher}>Open watcher</Item>}
      <BuiltInMenuRows
        menuId={MenuIds.automationContext}
        items={items}
        args={{ automationId: task.id }}
        overrides={keys}
        family={family}
        renderBuiltIn={renderBuiltIn}
      />
    </>
  );
}

const AUTOMATION_TEST_IDS: Record<AutomationRowAction, string> = {
  runNow: "task-run-now",
  edit: "task-edit",
  share: "task-share",
  clone: "task-clone",
  pauseToggle: "task-pause-toggle",
  delete: "task-delete",
};

function automationContent(name: AutomationRowAction, paused: boolean): ReactNode {
  switch (name) {
    case "runNow":
      return (
        <>
          <PlayIcon className="size-4" />
          Run now
        </>
      );
    case "edit":
      return (
        <>
          <PencilIcon className="size-4" />
          Edit
        </>
      );
    case "share":
      return (
        <>
          <ShareIcon className="size-4" />
          Share
        </>
      );
    case "clone":
      return (
        <>
          <CopyIcon className="size-4" />
          Clone
        </>
      );
    case "pauseToggle":
      return paused ? (
        <>
          <CirclePlayIcon className="size-4" />
          Resume
        </>
      ) : (
        <>
          <PauseIcon className="size-4" />
          Pause
        </>
      );
    case "delete":
      return (
        <>
          <Trash2Icon className="size-4" />
          Delete
        </>
      );
  }
}
