import type { ComponentType, ReactNode } from "react";
import { ClockIcon, CopyIcon, MoreHorizontalIcon, PlayIcon, Trash2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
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
import type { SavedWorkflow } from "@/hooks/useSavedWorkflows";
import { useOmnigentAnalytics } from "@/lib/analytics";
import {
  BuiltInMenuRows,
  type BuiltInMenuSource,
  resolveBuiltInMenu,
  useMountProductMenus,
} from "@/menus/builtInMenuList";
import { MenuIds } from "@/menus/menuItems";
import type { ResolvedMenuItem } from "@/menus/menuRegistry";
import workflowsManifest from "@/builtinExtensions/omnigent.workflows/package.json";
import { WORKFLOW_ROW, type WorkflowRowAction } from "@/workbench/rowMenuFamilies";
import { type RowActions, useRowActions } from "@/workbench/rowCommands";
import { useNavigate } from "@/lib/routing";
import { cn } from "@/lib/utils";

export interface WorkflowRowProps {
  workflow: SavedWorkflow;
  onRun: (workflow: SavedWorkflow) => void;
  onCreateAutomation?: (workflow: SavedWorkflow) => void;
  onClone: (workflow: SavedWorkflow) => void;
  cloning?: boolean;
  /** Absent for a workflow shared with the user, which only its owner deletes. */
  onDelete?: (workflow: SavedWorkflow) => void;
}

/**
 * One saved workflow: its name and description, opening its page, with Run,
 * Create automation, Clone and Delete in a ⋯ menu and on right-click, like an
 * automation's row. A workflow shared with the user names its owner.
 */
export function WorkflowRow({
  workflow,
  onRun,
  onCreateAutomation,
  onClone,
  cloning,
  onDelete,
}: WorkflowRowProps) {
  const navigate = useNavigate();
  const { trackClick } = useOmnigentAnalytics();
  // Each action's closure, offered to the workflow commands while the row is mounted (menus plan
  // MN11); an action the menu shows disabled is not offered.
  const actions: RowActions<WorkflowRowAction> = {
    run: workflow.is_draft
      ? undefined
      : () => {
          trackClick("workflows.row.run", "button");
          onRun(workflow);
        },
    createAutomation:
      workflow.is_draft || !onCreateAutomation
        ? undefined
        : () => {
            trackClick("workflows.row.create_automation", "button");
            onCreateAutomation(workflow);
          },
    clone: cloning
      ? undefined
      : () => {
          trackClick("workflows.row.clone", "button");
          onClone(workflow);
        },
    delete: onDelete
      ? () => {
          trackClick("workflows.row.delete", "button");
          onDelete(workflow);
        }
      : undefined,
  };
  useRowActions(WORKFLOW_ROW, workflow.id, actions, { label: workflow.name });

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          data-testid="workflow-row"
          className="group relative flex items-center gap-3 rounded-xl border border-border bg-card py-3 pr-12 pl-4 transition-colors hover:bg-muted/40"
        >
          {/* The body's hit area stretches across the card, under the ⋯ trigger. */}
          <button
            type="button"
            data-testid="workflow-row-open"
            aria-label={`Open ${workflow.name}`}
            onClick={() => navigate(`/workflows/${encodeURIComponent(workflow.id)}`)}
            className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 text-left after:absolute after:inset-0 after:content-['']"
          >
            <span className="truncate text-[15px] font-semibold">{workflow.name}</span>
            {workflow.is_draft && (
              <span className="text-xs font-medium text-muted-foreground">
                Draft · No saved plan
              </span>
            )}
            {workflow.viewer_role === "viewer" && (
              <span
                className="text-xs font-medium text-muted-foreground"
                data-testid="workflow-row-owner"
              >
                Shared by {workflow.owner_display_name ?? "someone else"}
              </span>
            )}
            <span className="line-clamp-2 text-ui text-muted-foreground/80">
              {workflow.description}
            </span>
          </button>
          {/* Hidden until the row is hovered or focused on desktop, as on automation rows. */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${workflow.name}`}
                data-testid="workflow-row-menu"
                className={cn(
                  "-translate-y-1/2 absolute top-1/2 right-3 z-10 transition-opacity",
                  "md:opacity-0 md:group-hover:opacity-100 md:group-has-[:focus-visible]:opacity-100",
                  "md:aria-expanded:opacity-100",
                )}
              >
                <MoreHorizontalIcon className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <WorkflowMenuItems
                Item={DropdownMenuItem}
                family="dropdown"
                workflow={workflow}
                cloning={cloning}
                canCreateAutomation={onCreateAutomation !== undefined}
                canDelete={onDelete !== undefined}
                actions={actions}
              />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-40">
        <WorkflowMenuItems
          Item={ContextMenuItem}
          family="context"
          workflow={workflow}
          cloning={cloning}
          canCreateAutomation={onCreateAutomation !== undefined}
          canDelete={onDelete !== undefined}
          actions={actions}
        />
      </ContextMenuContent>
    </ContextMenu>
  );
}

// Item props shared by the dropdown and context-menu item primitives.
interface MenuItemProps {
  children?: ReactNode;
  variant?: "default" | "destructive";
  onSelect?: (event: Event) => void;
  disabled?: boolean;
  "data-testid"?: string;
}

// The workflow row's menu, drawn from `workflow/context` (omnigent.workflows) for both the ⋯ menu
// and the right-click menu.
const WORKFLOW_SOURCE: BuiltInMenuSource = {
  extensionId: "omnigent.workflows",
  contributes: workflowsManifest.contributes,
};

const WORKFLOW_TEST_IDS: Record<WorkflowRowAction, string> = {
  run: "workflow-run",
  createAutomation: "workflow-create-automation",
  clone: "workflow-clone",
  delete: "workflow-delete",
};

function WorkflowMenuItems({
  Item,
  family,
  workflow,
  cloning,
  canCreateAutomation,
  canDelete,
  actions,
}: {
  Item: ComponentType<MenuItemProps>;
  family: "dropdown" | "context";
  workflow: SavedWorkflow;
  cloning?: boolean;
  canCreateAutomation: boolean;
  canDelete: boolean;
  actions: RowActions<WorkflowRowAction>;
}) {
  const product = useMountProductMenus();
  const keys = {
    "omnigent.workflow.draft": workflow.is_draft === true,
    "omnigent.workflow.cloning": cloning === true,
    "omnigent.workflow.canCreateAutomation": canCreateAutomation,
    "omnigent.workflow.canDelete": canDelete,
  };
  const items = resolveBuiltInMenu(MenuIds.workflowContext, WORKFLOW_SOURCE, keys, product);
  const renderBuiltIn = (item: ResolvedMenuItem): ReactNode => {
    const name = item.id.slice(WORKFLOW_ROW.prefix.length) as WorkflowRowAction;
    return (
      <Item
        disabled={!item.enabled}
        variant={name === "delete" ? "destructive" : undefined}
        onSelect={() => void actions[name]?.()}
        data-testid={WORKFLOW_TEST_IDS[name]}
      >
        {workflowContent(name)}
      </Item>
    );
  };
  return (
    <BuiltInMenuRows
      menuId={MenuIds.workflowContext}
      items={items}
      args={{ workflowId: workflow.id }}
      overrides={keys}
      family={family}
      renderBuiltIn={renderBuiltIn}
    />
  );
}

function workflowContent(name: WorkflowRowAction): ReactNode {
  switch (name) {
    case "run":
      return (
        <>
          <PlayIcon className="size-4" />
          Run
        </>
      );
    case "createAutomation":
      return (
        <>
          <ClockIcon className="size-4" />
          Create automation
        </>
      );
    case "clone":
      return (
        <>
          <CopyIcon className="size-4" />
          Clone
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
