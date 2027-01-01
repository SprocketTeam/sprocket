import { RiCloseLine } from "@remixicon/react";
import { plural } from "@sprocket/lang";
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
import { Kbd } from "@sprocket/ui/chrome/kbd";
import { finishCleanUp, unusedRequest } from "../../blocks/arrange.ts";
import { useKept } from "../../ui/useKept.ts";

export function UnusedBlocksDialog() {
  const unused = unusedRequest.useValue();
  const shown = useKept(unused);
  const hats = shown?.hats.length ?? 0;
  const reporters = shown?.reporters.length ?? 0;
  const parts = [
    hats && plural(hats, "empty hat block"),
    reporters && plural(reporters, "loose reporter"),
  ].filter(Boolean);
  const total = hats + reporters;
  const finish = (remove: boolean) => {
    if (unused) finishCleanUp(unused, remove);
    unusedRequest.set(null);
  };
  return (
    <AlertDialog open={!!unused} onOpenChange={(open) => !open && unusedRequest.set(null)}>
      <AlertDialogContent>
        <AlertDialogCancel variant="ghost" size="icon-sm" className="absolute top-2 right-2">
          <RiCloseLine />
          <span className="sr-only">Close</span>
        </AlertDialogCancel>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete unused blocks?</AlertDialogTitle>
          <AlertDialogDescription>
            {parts.join(" and ")} {total === 1 ? "doesn't" : "don't"} do anything. Delete{" "}
            {total === 1 ? "it" : "them"} before cleaning up? Selecting "Keep Them" or "Delete" will
            continue the cleanup process.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="sm:items-center">
          <span className="flex items-center gap-1.5 text-xs text-muted-fg max-sm:hidden sm:mr-auto">
            <Kbd>Esc</Kbd>
            Stop
          </span>
          <AlertDialogAction variant="outline" onClick={() => finish(false)}>
            Keep Them
          </AlertDialogAction>
          <AlertDialogAction variant="destructive" onClick={() => finish(true)}>
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
