// A view container's title actions (`contributes.menus["viewContainer/title"]`, layout plan L3):
// the buttons extensions put in the side bar's header row or the rail's tab strip. Nothing is
// drawn while a container has none.

import { cn } from "@/lib/utils";
import { useViewContainers } from "@/workbench/viewContainers";
import { useWorkbenchScope } from "@/workbench/workbenchScope";
import { useMountContainerTitleActions } from "./railViews";
import { OverflowMenu } from "@/menus/MenuView";
import { ActionList, overflowEntries } from "./extensionViews/ExtensionRailView";

export function ViewContainerTitleActions({
  containerId,
  className,
}: {
  containerId: string;
  className?: string;
}) {
  const { titleActions } = useViewContainers();
  // The mount's own policy draws its actions; the window's store otherwise.
  const mountActions = useMountContainerTitleActions(containerId, useWorkbenchScope());
  const all = mountActions ?? titleActions.get(containerId) ?? [];
  // The header row has room for icon buttons only: an action without an icon draws the
  // generic one, its title its tooltip and name, never text over the host's buttons.
  const actions = all
    .filter((action) => action.group === "navigation")
    .map((action) => (action.icon === undefined ? { ...action, icon: "puzzle" } : action));
  const overflow = overflowEntries(all);
  if (actions.length === 0 && overflow.length === 0) return null;
  return (
    <div
      data-slot="view-container-actions"
      data-view-container={containerId}
      data-menu="viewContainer/title"
      className={cn("flex shrink-0 items-center gap-[2px]", className)}
    >
      <ActionList actions={actions} />
      <OverflowMenu menuId="viewContainer/title" entries={overflow} />
    </div>
  );
}
