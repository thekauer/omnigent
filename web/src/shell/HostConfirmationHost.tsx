// The host's confirmation dialog for a third party's run of a built-in command (menus plan rule
// 10, `workbench/hostConfirmation.ts`). Mounted once per mount; it draws nothing until an extension
// asks, so a window without extensions never shows it.
import { type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  type HostConfirmationOpener,
  type HostConfirmationRequest,
  setHostConfirmation,
} from "@/workbench/hostConfirmation";
import { useWorkbenchScope } from "@/workbench/workbenchScope";

interface Pending {
  readonly request: HostConfirmationRequest;
  readonly settle: (confirmed: boolean) => void;
}

export function HostConfirmationHost(): ReactNode {
  const mount = useWorkbenchScope();
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);

  const settle = (confirmed: boolean) => {
    const entry = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    entry?.settle(confirmed);
  };

  useEffect(() => {
    // One at a time: a second request while one is open is refused, so no request queues up.
    const open: HostConfirmationOpener = (request) => {
      if (pendingRef.current !== null) {
        return Promise.reject(new Error("another confirmation is open"));
      }
      return new Promise<boolean>((resolve) => {
        const entry: Pending = { request, settle: resolve };
        pendingRef.current = entry;
        setPending(entry);
      });
    };
    const remove = setHostConfirmation(mount, () => open);
    return () => {
      remove();
      // A dialog that goes with its mount answers no.
      const entry = pendingRef.current;
      pendingRef.current = null;
      entry?.settle(false);
    };
  }, [mount]);

  if (pending === null) return null;
  const { request } = pending;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) settle(false);
      }}
    >
      <DialogContent data-testid="host-confirmation">
        <DialogHeader>
          <DialogTitle>{request.title}</DialogTitle>
          <DialogDescription className="break-words">{request.description}</DialogDescription>
        </DialogHeader>
        <p className="text-ui text-muted-foreground" data-testid="host-confirmation-caller">
          Requested by the extension{" "}
          <span className="font-medium break-all">{request.extensionId}</span>.
        </p>
        <DialogFooter className="border-t-0 bg-transparent">
          <Button variant="ghost" onClick={() => settle(false)}>
            Cancel
          </Button>
          <Button
            variant={request.destructive === true ? "destructive" : "default"}
            data-testid="host-confirmation-confirm"
            onClick={() => settle(true)}
          >
            {request.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
