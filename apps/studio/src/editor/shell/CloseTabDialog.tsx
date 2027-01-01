import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import { useState } from "react";
import { closeRequest, settleClose } from "./closeGuard.ts";
import { CancelX } from "../../ui/CancelX.tsx";
import { useKept } from "../../ui/useKept.ts";

/** Save, Don't Save or Cancel before closing a tab with changes. */
export function CloseTabDialog() {
  const request = closeRequest.useValue();
  const [saving, setSaving] = useState(false);
  const guard = request?.guard;
  const shown = useKept(request)?.guard;
  const label = shown?.saveLabel ?? "Save";
  const keep = async () => {
    if (!guard) return;
    setSaving(true);
    try {
      settleClose(await guard.save());
    } finally {
      setSaving(false);
    }
  };
  return (
    <AlertDialog open={!!request} onOpenChange={(open) => !open && !saving && settleClose(false)}>
      <AlertDialogContent size="sm">
        <CancelX disabled={saving} />
        <AlertDialogHeader>
          <AlertDialogTitle>
            {label} changes to {shown?.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Your changes will be lost if you don't {label.toLowerCase()} them. ESC to cancel.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction
            variant="outline"
            disabled={saving}
            onClick={() => {
              guard?.discard();
              settleClose(true);
            }}
          >
            Don't {label}
          </AlertDialogAction>
          <AlertDialogAction disabled={saving} onClick={() => void keep()}>
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
