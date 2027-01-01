import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import { leaveRequest, saveBeforeLeaving, unsavedFile } from "../editor/projects/leave.ts";
import { useState } from "react";
import { CancelX } from "../ui/CancelX.tsx";
import { useKept } from "../ui/useKept.ts";

/** Save, Don't Save or Cancel before quitting, closing or reloading with work that isn't saved. */
export function QuitDialog() {
  const request = leaveRequest.useValue();
  const [saving, setSaving] = useState(false);
  const fileBehind = useKept(request ? unsavedFile() : null);
  const verb = useKept(request)?.verb ?? "Quit";
  const proceed = () => {
    leaveRequest.set(null);
    request?.proceed();
  };
  const saveFirst = async () => {
    setSaving(true);
    try {
      if (await saveBeforeLeaving()) proceed();
    } finally {
      setSaving(false);
    }
  };
  return (
    <AlertDialog
      open={!!request}
      onOpenChange={(open) => !open && !saving && leaveRequest.set(null)}
    >
      <AlertDialogContent size="sm">
        <CancelX disabled={saving} />
        <AlertDialogHeader>
          <AlertDialogTitle>Save changes before you {verb.toLowerCase()}?</AlertDialogTitle>
          <AlertDialogDescription>
            {fileBehind
              ? `Your latest changes aren't saved to ${fileBehind} yet.`
              : "Your latest changes couldn't be saved. Save them to a file to keep them."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction variant="outline" disabled={saving} onClick={proceed}>
            Don't Save
          </AlertDialogAction>
          <AlertDialogAction disabled={saving} onClick={() => void saveFirst()}>
            Save
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
