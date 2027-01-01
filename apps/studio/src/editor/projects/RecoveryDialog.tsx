import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import { Button } from "@sprocket/ui/chrome/button";
import {
  compareRecovery,
  discardRecovery,
  recoveryDialog,
  recoveryOffer,
  restoreRecovery,
} from "./recovery.ts";
import { clockTime } from "../../time.ts";
import { useKept } from "../../ui/useKept.ts";

export function RecoveryDialog() {
  const offer = recoveryOffer.useValue();
  const open = recoveryDialog.useValue();
  const shown = useKept(offer);
  return (
    <AlertDialog open={open && !!offer} onOpenChange={recoveryDialog.set}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Restore unsaved work?</AlertDialogTitle>
          <AlertDialogDescription>
            Saving didn't work earlier, so Sprocket kept a copy of this project from{" "}
            {shown ? clockTime(shown.time) : ""}. It has changes the saved version doesn't.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel variant="outline" onClick={discardRecovery}>
            Discard
          </AlertDialogCancel>
          <Button variant="outline" onClick={compareRecovery}>
            Compare
          </Button>
          <AlertDialogAction onClick={restoreRecovery}>Restore unsaved work</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
