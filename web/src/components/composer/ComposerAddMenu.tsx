import {
  Fragment,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  FolderIcon,
  LightbulbIcon,
  MessagesSquareIcon,
  PaperclipIcon,
  PlusIcon,
  TargetIcon,
  WorkflowIcon,
} from "lucide-react";
import chatManifest from "@/builtinExtensions/omnigent.chat/package.json";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { offersSavedWorkflows, WorkflowPicker } from "@/components/composer/WorkflowPicker";
import type { SavedWorkflow, WorkflowPagination } from "@/hooks/useSavedWorkflows";
import {
  type BuiltInMenuSource,
  disabledEntries,
  resolveBuiltInMenu,
  thirdPartyEntries,
  useMountProductMenus,
} from "@/menus/builtInMenuList";
import { MENU_BUNDLES, MenuEntries, useAltKey } from "@/menus/MenuView";
import { COMPOSER_LABELS, MenuIds, RUN_WORKFLOW_SUBMENU } from "@/menus/menuItems";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import { ToolbarItems } from "@/menus/ToolbarItems";
import {
  AVAILABLE,
  type CommandAvailability,
  isCommandAvailable,
  isCommandListed,
} from "@/store/paletteCommands";
import { setChatInputActions, type ChatInputActions } from "@/workbench/chatCommands";
import { useWorkbenchScope } from "@/workbench/workbenchScope";
import {
  ADD_MENU_UNAVAILABLE,
  type ComposerAddActionId,
  composerAddAction,
  composerAddActions,
  composerAddContextKeys,
  refusalOf,
} from "./composerAddActions";
import { useComposerAddPaletteCommands } from "./useComposerAddPaletteCommands";

const EMPTY_PROJECTS: readonly { name: string }[] = [];
const EMPTY_WORKFLOWS: readonly SavedWorkflow[] = [];

const CHAT_SOURCE: BuiltInMenuSource = {
  extensionId: "omnigent.chat",
  contributes: chatManifest.contributes,
};

/** The "+" menu's sections: a heading, and whether its items sit in a gap-free column. */
const SECTIONS: Readonly<Record<string, { heading: string; column: boolean }>> = {
  "a-add": { heading: COMPOSER_LABELS.add, column: false },
  "b-session": { heading: COMPOSER_LABELS.session, column: true },
};

function ActionText({ label, description }: { label: string; description: string }) {
  // A description that doesn't fit beside the label wraps onto the clipped
  // second line, so narrow menus hide it instead of cutting it off.
  return (
    <span className="flex h-lh min-w-0 flex-wrap items-center gap-x-2 overflow-hidden">
      <span className="min-w-0 truncate">{label}</span>
      <span className="text-xs leading-4 text-muted-foreground">{description}</span>
    </span>
  );
}

export const ComposerAddMenu = memo(function ComposerAddMenu({
  disabled,
  onAttach,
  attachDisabled = false,
  onGoal,
  goalActive = false,
  goalDisabled = false,
  goalDescription = COMPOSER_LABELS.goalUnavailable,
  showGoal = true,
  showPlan = true,
  planDisabled = false,
  planLabel,
  planUnavailableReason = "This harness does not support plan mode",
  testIdPrefix = "composer",
  onPlan,
  planActive,
  onSideChat,
  onWorkflow,
  savedWorkflows = EMPTY_WORKFLOWS,
  workflowPagination,
  onRunSavedWorkflow,
  onOpen,
  projects = EMPTY_PROJECTS,
  onProjectSelect,
  paletteSource,
  sessionId,
}: {
  disabled: boolean;
  onAttach: () => void;
  attachDisabled?: boolean;
  onGoal?: () => void;
  goalActive?: boolean;
  goalDisabled?: boolean;
  goalDescription?: string;
  showGoal?: boolean;
  showPlan?: boolean;
  planDisabled?: boolean;
  planLabel?: string;
  planUnavailableReason?: string;
  testIdPrefix?: string;
  onPlan?: () => void;
  planActive: boolean;
  /** Start a new side chat (a fork of this conversation opened as a rail tab).
   *  Absent when the session can't host one. */
  onSideChat?: () => void;
  /** Open the "Run a workflow" dialog, once the menu has closed, with an optional
   *  description to start from. Absent when the agent has no `workflow` skill. */
  onWorkflow?: (description?: string) => void;
  /** The user's saved workflows; when any can run, Run a workflow lists them. */
  savedWorkflows?: readonly SavedWorkflow[];
  workflowPagination?: WorkflowPagination;
  /** Open the dialog that runs a saved workflow, once the menu has closed. */
  onRunSavedWorkflow?: (workflow: SavedWorkflow) => void;
  /** Called as the menu opens, e.g. to refresh the saved workflows. */
  onOpen?: () => void;
  projects?: readonly { name: string }[];
  onProjectSelect?: (name: string) => void;
  /** Where ⌘K offers these actions too, with quick_pick_palette on; one composer sets it. */
  paletteSource?: string;
  /** The session the composer is for: its menus' `{ sessionId }` args (absent for a new chat). */
  sessionId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [showProjects, setShowProjects] = useState(false);
  const [showWorkflows, setShowWorkflows] = useState(false);
  const listsSavedWorkflows =
    onRunSavedWorkflow !== undefined && offersSavedWorkflows(savedWorkflows, workflowPagination);
  // The items' availability, shared with ⌘K's composer commands.
  const actions = composerAddActions({
    attachDisabled,
    sideChat: onSideChat !== undefined,
    showGoal,
    goal: onGoal !== undefined,
    goalDisabled,
    goalActive,
    goalDescription,
    showPlan,
    plan: onPlan !== undefined,
    planDisabled,
    planActive,
    planUnavailableReason,
  });
  // The menus' args, which the ⌘K rows pass to the composer's commands as well.
  const menuArgs = typeof sessionId === "string" ? { sessionId } : {};
  useComposerAddPaletteCommands(
    paletteSource,
    actions,
    {
      attach: onAttach,
      "side-chat": onSideChat,
      goal: onGoal,
      plan: onPlan,
    },
    menuArgs,
  );
  // The menus' context keys, and the args third parties get.
  // `omnigent.chatInput.disabled` gates the third-party buttons beside the "+" as the host's are.
  const contextKeys = {
    ...composerAddContextKeys(actions, {
      planActive,
      goalActive,
      workflow: onWorkflow !== undefined,
      workflowList: listsSavedWorkflows,
      projects: onProjectSelect !== undefined,
    }),
    "omnigent.chatInput.disabled": disabled,
  };
  // The mount's product menus policy: its hides, replacements and locks apply to both menus.
  const product = useMountProductMenus();
  const addItems = resolveBuiltInMenu(MenuIds.chatInputAdd, CHAT_SOURCE, contextKeys, product);
  const toolbarItems = resolveBuiltInMenu(MenuIds.chatInput, CHAT_SOURCE, contextKeys, product);
  const altHeld = useAltKey();

  const pendingActionRef = useRef<(() => void) | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [geometry, setGeometry] = useState<{
    width?: number;
    alignOffset: number;
    sideOffset: number;
  }>({ width: 456, alignOffset: 0, sideOffset: 6 });
  const measure = useCallback(() => {
    const trigger = triggerRef.current;
    const composer = trigger?.closest<HTMLElement>("[data-composer-card]");
    if (!trigger || !composer) return;
    // A panel's card is its whole window, so the menu opens from the trigger at its own width.
    if (composer.dataset.composerAppearance === "panel") {
      setGeometry({ alignOffset: 0, sideOffset: 6 });
      return;
    }
    const triggerRect = trigger.getBoundingClientRect();
    const composerRect = composer.getBoundingClientRect();
    setGeometry({
      width: composerRect.width,
      alignOffset: composerRect.left - triggerRect.left,
      sideOffset: triggerRect.top - composerRect.top + 6,
    });
  }, []);
  useEffect(() => {
    if (!open) return;
    const composer = triggerRef.current?.closest("[data-composer-card]");
    if (!composer) return;
    const observer = new ResizeObserver(measure);
    observer.observe(composer);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [open, measure]);

  // Opens the menu on one of its lists, for the composer's commands.
  const openOn = (list: "projects" | "workflows") => {
    measure();
    onOpen?.();
    setShowProjects(list === "projects");
    setShowWorkflows(list === "workflows");
    setOpen(true);
  };
  // The composer's `omnigent.chat.*` commands, while it is drawn. Each runs while the "+" control
  // is enabled and its action available, and otherwise refuses with the reason the menu shows.
  const commandFor =
    (run: () => void, availability: CommandAvailability = AVAILABLE) =>
    () => {
      if (disabled) throw new Error(ADD_MENU_UNAVAILABLE);
      if (!isCommandAvailable(availability)) throw new Error(refusalOf(availability));
      run();
    };
  const actionCommand = (id: ComposerAddActionId, run: (() => void) | undefined) => {
    const { availability } = composerAddAction(actions, id);
    return run && isCommandListed(availability) ? commandFor(run, availability) : undefined;
  };
  const chatInputActions: ChatInputActions = {
    attach: actionCommand("attach", onAttach),
    newSideChat: actionCommand("side-chat", onSideChat),
    runWorkflow: onWorkflow
      ? commandFor(() => (listsSavedWorkflows ? openOn("workflows") : onWorkflow()))
      : undefined,
    setGoal: actionCommand("goal", onGoal),
    togglePlanMode: actionCommand("plan", onPlan),
    workInProject: onProjectSelect ? commandFor(() => openOn("projects")) : undefined,
  };
  const latestChatInputActions = useRef(chatInputActions);
  latestChatInputActions.current = chatInputActions;
  const mount = useWorkbenchScope().id;
  useLayoutEffect(
    () => setChatInputActions(sessionId ?? undefined, () => latestChatInputActions.current, mount),
    [sessionId, mount],
  );

  // A built-in item's markup, by its id; the built-in items keep their order and sections.
  const renderBuiltIn = (item: ResolvedMenuItem): ReactNode => {
    switch (item.id) {
      case "omnigent.chat.attach":
        return (
          <DropdownMenuItem
            className="mobile-touch-target"
            onSelect={onAttach}
            disabled={!item.enabled}
          >
            <span className="flex size-4 shrink-0 items-center justify-center">
              <PaperclipIcon className="size-3.5" />
            </span>
            <span>{COMPOSER_LABELS.attach}</span>
          </DropdownMenuItem>
        );
      case "omnigent.chat.newSideChat":
        return onSideChat ? (
          <DropdownMenuItem
            className="mobile-touch-target"
            data-testid="composer-side-chat-action"
            onSelect={() => {
              pendingActionRef.current = onSideChat;
            }}
          >
            <span className="flex size-4 shrink-0 items-center justify-center">
              <MessagesSquareIcon className="size-3.5" />
            </span>
            <ActionText
              label={COMPOSER_LABELS.sideChat}
              description="Ask without affecting this conversation"
            />
          </DropdownMenuItem>
        ) : null;
      case `builtInSubmenu:${RUN_WORKFLOW_SUBMENU}`:
      case "omnigent.chat.runWorkflow":
        return onWorkflow ? (
          <DropdownMenuItem
            className="mobile-touch-target"
            data-testid="composer-workflow-action"
            onSelect={(event) => {
              if (listsSavedWorkflows) {
                event.preventDefault();
                setShowWorkflows(true);
                return;
              }
              pendingActionRef.current = () => onWorkflow();
            }}
          >
            <span className="flex size-4 shrink-0 items-center justify-center">
              <WorkflowIcon className="size-3.5" />
            </span>
            <ActionText
              label={COMPOSER_LABELS.runWorkflow}
              description={
                listsSavedWorkflows
                  ? "Run a saved one, or describe a new one"
                  : "Describe it, and the agent plans and runs it"
              }
            />
          </DropdownMenuItem>
        ) : null;
      case "omnigent.chat.setGoal":
        return (
          <DropdownMenuItem
            className="mobile-touch-target"
            disabled={!item.enabled}
            title={!onGoal ? goalDescription : undefined}
            data-testid="composer-goal-action"
            data-active={goalActive || undefined}
            onSelect={() => {
              pendingActionRef.current = onGoal ?? null;
            }}
          >
            <span className="flex size-4 shrink-0 items-center justify-center">
              <TargetIcon className="size-3.5" />
            </span>
            <ActionText label={COMPOSER_LABELS.goal} description={goalDescription} />
          </DropdownMenuItem>
        );
      case "omnigent.chat.togglePlanMode":
        return (
          <DropdownMenuItem
            className="mobile-touch-target"
            data-testid="composer-plan-action"
            data-active={planActive || undefined}
            aria-label={planLabel}
            disabled={!item.enabled}
            onSelect={onPlan}
            title={onPlan ? undefined : planUnavailableReason}
          >
            <span className="flex size-4 shrink-0 items-center justify-center">
              <LightbulbIcon className="size-3.5" />
            </span>
            <ActionText
              label={COMPOSER_LABELS.plan}
              description={planActive ? "Plan mode is on" : "Turn plan mode on"}
            />
          </DropdownMenuItem>
        );
      case "omnigent.chat.workInProject":
        return onProjectSelect ? (
          <DropdownMenuItem
            className="mobile-touch-target"
            onSelect={(event) => {
              event.preventDefault();
              setShowProjects(true);
            }}
          >
            <span className="flex size-4 shrink-0 items-center justify-center">
              <FolderIcon className="size-3.5" />
            </span>
            <ActionText
              label={COMPOSER_LABELS.workInProject}
              description="Choose a project for this session"
            />
          </DropdownMenuItem>
        ) : null;
      default:
        return null;
    }
  };

  // The built-in items in their sections, then a third party's entries after a separator. A
  // built-in the product replaced draws in its place, running the replacement.
  const hostItems = addItems.filter(
    (candidate) => candidate.builtIn || candidate.replacesBuiltIn === true,
  );
  const groups: ResolvedMenuItem[][] = [];
  for (const item of hostItems) {
    const last = groups.at(-1);
    if (last && last[0]!.groupName === item.groupName) last.push(item);
    else groups.push([item]);
  }
  const sections: ReactNode[] = groups.map((group) => {
    const groupName = group[0]!.groupName;
    const section = SECTIONS[groupName];
    const rows = group.map((item) => (
      <Fragment key={item.id}>
        {item.builtIn ? (
          renderBuiltIn(item)
        ) : (
          <MenuEntries
            entries={disabledEntries(
              thirdPartyEntries(MenuIds.chatInputAdd, [item], menuArgs, contextKeys, product),
              disabled,
            )}
            bundle={MENU_BUNDLES.dropdown}
            altHeld={altHeld}
          />
        )}
      </Fragment>
    ));
    return (
      <div key={groupName} className="flex flex-col gap-0.5">
        {section && (
          <div className="px-2 py-1 text-xs leading-4 text-muted-foreground">{section.heading}</div>
        )}
        {section?.column ? <div className="flex flex-col gap-px">{rows}</div> : rows}
      </div>
    );
  });
  const contributed = addItems.filter((item) => !item.builtIn && item.replacesBuiltIn !== true);
  if (contributed.length > 0) {
    sections.push(
      <div key="contributed" className="flex flex-col gap-0.5">
        <MENU_BUNDLES.dropdown.Separator />
        <MenuEntries
          entries={disabledEntries(
            thirdPartyEntries(MenuIds.chatInputAdd, contributed, menuArgs, contextKeys, product),
            disabled,
          )}
          bundle={MENU_BUNDLES.dropdown}
          altHeld={altHeld}
        />
      </div>,
    );
  }

  const trigger = (
    <DropdownMenu
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          measure();
          onOpen?.();
        } else {
          setShowProjects(false);
          setShowWorkflows(false);
        }
        setOpen(nextOpen);
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          ref={triggerRef}
          type="button"
          size="icon"
          variant="ghost"
          className="size-8 mobile-touch-target rounded-lg data-[state=open]:bg-muted data-[state=open]:text-foreground md:size-7"
          disabled={disabled}
          aria-label={COMPOSER_LABELS.add}
          data-composer-action="add"
          title={COMPOSER_LABELS.add}
          data-testid={`${testIdPrefix}-attach`}
          componentId={`${testIdPrefix}.add_menu`}
        >
          <PlusIcon
            className="size-4"
            data-icon-size="16"
            data-testid={`${testIdPrefix}-attach-icon`}
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        onCloseAutoFocus={() => {
          const action = pendingActionRef.current;
          pendingActionRef.current = null;
          if (action !== null) {
            requestAnimationFrame(action);
          }
        }}
        side="top"
        align="start"
        alignOffset={geometry.alignOffset}
        sideOffset={geometry.sideOffset}
        collisionPadding={12}
        aria-label={COMPOSER_LABELS.add}
        className="composer-add-menu max-w-[calc(100vw-24px)] rounded-[var(--ui-radius-16)] max-md:p-1.5"
        style={{ width: geometry.width }}
        data-testid={`${testIdPrefix}-add-menu`}
      >
        {showProjects ? (
          <div className="flex flex-col gap-0.5">
            <div className="px-2 py-1 text-xs leading-4 text-muted-foreground">
              {COMPOSER_LABELS.chooseProject}
            </div>
            {projects.length === 0 && (
              <DropdownMenuItem className="mobile-touch-target" disabled>
                {COMPOSER_LABELS.noProjects}
              </DropdownMenuItem>
            )}
            {projects.map((project) => (
              <DropdownMenuItem
                className="mobile-touch-target"
                key={project.name}
                onSelect={() => onProjectSelect?.(project.name)}
              >
                <span className="flex size-4 shrink-0 items-center justify-center">
                  <FolderIcon className="size-3.5" />
                </span>
                <span className="min-w-0 truncate">{project.name}</span>
              </DropdownMenuItem>
            ))}
          </div>
        ) : showWorkflows ? (
          <WorkflowPicker
            workflows={savedWorkflows}
            pagination={workflowPagination}
            onSelect={(workflow) => {
              pendingActionRef.current = () => onRunSavedWorkflow?.(workflow);
            }}
            onDescribe={(description) => {
              pendingActionRef.current = () => onWorkflow?.(description);
            }}
          />
        ) : (
          <div className="flex flex-col gap-3">{sections}</div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  // The composer toolbar: the "+" control, then third parties' buttons beside it.
  return (
    <ToolbarItems
      menuId={MenuIds.chatInput}
      items={toolbarItems}
      args={menuArgs}
      overrides={contextKeys}
      renderBuiltIn={(item) => (item.id === "builtInItem:addMenu" ? trigger : null)}
      overflowLabel={COMPOSER_LABELS.moreActions}
      disabled={disabled}
    />
  );
});
