// The host empty states' contributed welcome (menus plan MN12): drawn only while an extension
// contributes one for the host id, so a stock window draws nothing here. Lines are plain text, and
// a line of a command link alone is a button (`welcomeContents.ts` parses and caps them).
import { Fragment, useCallback, useMemo, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { useProductMenus } from "@/menus/productMenus";
import { useWorkbenchScope } from "@/workbench/workbenchScope";
import { contributedHostWelcome, type HostWelcomeId, type WelcomeLine } from "./welcomeContents";

/** The lines of one welcome: inline text and links, or a line that is only a command link, a button. */
export function WelcomeLines({
  lines,
  run,
  buttonClassName,
  buttonVariant,
}: {
  lines: readonly WelcomeLine[];
  run: (command: string) => void;
  buttonClassName?: string;
  /** The button's variant; the app's default when unset. */
  buttonVariant?: "default" | "outline";
}) {
  return (
    <>
      {lines.map((line) =>
        line.button ? (
          <Button
            key={line.id}
            type="button"
            size="sm"
            variant={buttonVariant}
            className={buttonClassName}
            data-testid="host-welcome-button"
            data-command={line.button.command}
            onClick={() => run(line.button!.command)}
          >
            {line.button.text}
          </Button>
        ) : (
          <p key={line.id} className="break-words">
            {line.parts.map((part) =>
              part.command === undefined ? (
                <Fragment key={part.id}>{part.text}</Fragment>
              ) : (
                <button
                  key={part.id}
                  type="button"
                  className="cursor-pointer text-foreground underline"
                  data-testid="host-welcome-link"
                  data-command={part.command}
                  onClick={() => run(part.command!)}
                >
                  {part.text}
                </button>
              ),
            )}
          </p>
        ),
      )}
    </>
  );
}

/** The welcome an extension contributed for `hostId` under this mount's product policy. */
export function ContributedWelcome({ hostId }: { hostId: HostWelcomeId }) {
  const product = useProductMenus(useWorkbenchScope().productMenus);
  const subscribe = useCallback(
    (listener: () => void) => contributedHostWelcome.subscribe(listener),
    [],
  );
  const read = useCallback(() => contributedHostWelcome.snapshotFor(product), [product]);
  const snapshot = useSyncExternalStore(subscribe, read, read);
  const blocks = useMemo(
    () => snapshot.filter((block) => block.hostId === hostId),
    [snapshot, hostId],
  );
  if (blocks.length === 0) return null;
  return (
    <div
      data-slot="host-welcome"
      data-host-welcome={hostId}
      data-testid="host-welcome"
      className="flex w-full flex-col items-center gap-2 text-center text-sm text-muted-foreground"
    >
      {blocks.map((block) => (
        <WelcomeLines key={block.key} lines={block.lines} run={block.run} buttonVariant="outline" />
      ))}
    </div>
  );
}
