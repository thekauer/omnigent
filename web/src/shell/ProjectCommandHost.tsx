// Runs `omnigent.project.*` for a cached project no row has mounted (menus plan MN5). Rename needs
// the row's inline dialog and is refused here; the other actions open the same dialogs the row
// does, so a destructive one's confirmation holds whoever calls.
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { useNavigate } from "@/lib/routing";
import type { ProjectSummary } from "@/hooks/useConversations";
import {
  type ProjectActionName,
  SURFACE_ONLY_PROJECT_ACTIONS,
  setProjectCommandHost,
} from "@/workbench/projectCommands";

import { useWorkbenchScope } from "@/workbench/workbenchScope";

import { useProjectFolderMenu } from "./Sidebar";

interface PendingAction {
  readonly requestId: number;
  readonly projectId: string;
  readonly action: ProjectActionName;
  readonly settle: (error?: Error) => void;
}

/** The cached project with this id, from the sidebar's project list. */
function cachedProject(
  queryClient: ReturnType<typeof useQueryClient>,
  projectId: string,
): ProjectSummary | undefined {
  return queryClient
    .getQueryData<ProjectSummary[]>(["projects"])
    ?.find((project) => project.id === projectId);
}

/**
 * Mounted once in each mount's app shell; installs that mount's project command host while mounted,
 * so a run in one embed never opens its dialogs in another. Each request is its own entry, so calls
 * in one tick each run and settle; an entry leaves once its action has run and any dialog it
 * opened has closed.
 */
export function ProjectCommandHost(): ReactNode {
  const queryClient = useQueryClient();
  const mount = useWorkbenchScope();
  const [entries, setEntries] = useState<readonly PendingAction[]>([]);
  const lastRequest = useRef(0);

  useEffect(
    () =>
      setProjectCommandHost(
        mount,
        (projectId, action) =>
          new Promise<void>((resolve, reject) => {
            if (SURFACE_ONLY_PROJECT_ACTIONS.has(action)) {
              reject(new Error(`omnigent.project.${action} needs the project's row`));
              return;
            }
            if (!cachedProject(queryClient, projectId)) {
              reject(new Error(`omnigent.project.${action}: the project is not loaded here`));
              return;
            }
            lastRequest.current += 1;
            const requestId = lastRequest.current;
            setEntries((current) => [
              ...current,
              {
                requestId,
                projectId,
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
        <PendingProjectAction key={pending.requestId} pending={pending} onDone={finish} />
      ))}
    </>
  );
}

function PendingProjectAction({
  pending,
  onDone,
}: {
  pending: PendingAction;
  onDone: (requestId: number) => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const project = cachedProject(queryClient, pending.projectId);
  useEffect(() => {
    if (project) return;
    pending.settle(new Error(`omnigent.project.${pending.action}: the project is not loaded here`));
    onDone(pending.requestId);
  }, [project, pending, onDone]);
  if (!project) return null;
  return <HostedProjectAction project={project} pending={pending} onDone={onDone} />;
}

function HostedProjectAction({
  project,
  pending,
  onDone,
}: {
  project: ProjectSummary;
  pending: PendingAction;
  onDone: (requestId: number) => void;
}): ReactNode {
  const navigate = useNavigate();
  const { actions, dialogs, dialogsOpen } = useProjectFolderMenu(
    project.name,
    project.id,
    project.icon,
  );

  // The latest action body, run once per request; the dialog opens after this render.
  const runRef = useRef<() => void>(() => undefined);
  runRef.current = () => {
    let refusal: string | undefined;
    switch (pending.action) {
      case "newSession":
        navigate(`/?project=${encodeURIComponent(project.name)}`);
        break;
      case "openSettings":
        actions.openSettings();
        break;
      case "delete":
        actions.openDelete();
        break;
      default:
        refusal = "Not available here";
    }
    pending.settle(
      refusal ? new Error(`omnigent.project.${pending.action}: ${refusal}`) : undefined,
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
    if (checked && !dialogsOpen) onDone(pending.requestId);
  }, [checked, dialogsOpen, onDone, pending.requestId]);

  return dialogs;
}
