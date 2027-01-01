import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import { useBlocker } from "@tanstack/react-router";
import { useState } from "react";
import { saveBeforeLeaving, unsavedFile, wouldLoseWork } from "./leave.ts";
import { CancelX } from "../../ui/CancelX.tsx";
import { inLesson } from "../../course/lessonSave.ts";
import { skipsLeavePrompt } from "../../devtools/keepWork.ts";

const shouldBlockFn = () => wouldLoseWork();
const promptsOnUnload = () => !(import.meta.env.DEV && skipsLeavePrompt()) && wouldLoseWork();

export function LeaveGuard() {
  const blocker = useBlocker({
    shouldBlockFn,
    enableBeforeUnload: promptsOnUnload,
    withResolver: true,
  });
  const [saving, setSaving] = useState(false);
  const blocked = blocker.status === "blocked";
  const fileBehind = unsavedFile();
  const saveAndLeave = async () => {
    setSaving(true);
    try {
      if (await saveBeforeLeaving()) blocker.proceed?.();
    } finally {
      setSaving(false);
    }
  };
  return (
    <AlertDialog open={blocked} onOpenChange={(open) => !open && !saving && blocker.reset?.()}>
      <AlertDialogContent>
        <CancelX disabled={saving} />
        <AlertDialogHeader>
          <AlertDialogTitle>Save changes before you leave?</AlertDialogTitle>
          <AlertDialogDescription>
            {fileBehind
              ? `Your latest changes aren't saved to ${fileBehind} yet.`
              : inLesson()
                ? "Your latest changes aren't in your account yet, and this browser couldn't keep them."
                : "Your latest changes couldn't be saved in this browser. Save them to a file to keep them."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction
            variant="outline"
            disabled={saving}
            onClick={() => blocker.proceed?.()}
          >
            Don't Save
          </AlertDialogAction>
          <AlertDialogAction disabled={saving} onClick={() => void saveAndLeave()}>
            Save
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
