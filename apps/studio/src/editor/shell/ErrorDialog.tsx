import { RiErrorWarningFill } from "@remixicon/react";
import { useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import { closeError, failures } from "./notifications.ts";

/** What went wrong with something the person just did, one at a time. The studio stays usable. */
export function ErrorDialog() {
  const failure = failures.useValue()[0];
  // Keeps its words while it fades out.
  const [last, setLast] = useState(failure);
  if (failure && failure !== last) setLast(failure);
  const shown = failure ?? last;
  const actions = shown?.actions ?? [];
  return (
    <Dialog modal={false} open={!!failure} onOpenChange={(open) => !open && closeError()}>
      <DialogContent overlay={false} movable showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RiErrorWarningFill className="size-5 shrink-0 text-destructive" />
            {shown?.title}
          </DialogTitle>
          {shown?.detail && (
            <DialogDescription className="cursor-text select-text">
              {shown.detail}
            </DialogDescription>
          )}
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            {actions.length ? "Close" : "OK"}
          </DialogClose>
          {actions.map((action) => (
            <Button
              key={action.label}
              onClick={() => {
                closeError();
                action.run();
              }}
            >
              {action.label}
            </Button>
          ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
