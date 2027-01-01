import { lazy, Suspense } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogLoading,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import { exporting, exportRequest } from "./exportAction.ts";

const ExportForm = lazy(() => import("./ExportForm.tsx"));

export function ExportDialog() {
  const open = exportRequest.useValue();
  const busy = exporting.useValue();
  return (
    <Dialog open={open} onOpenChange={(next) => (next || !busy) && exportRequest.set(next)}>
      <DialogContent className="max-h-[calc(100%-2rem)] grid-rows-[auto_minmax(0,1fr)] sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Export</DialogTitle>
        </DialogHeader>
        {open && (
          <Suspense fallback={<DialogLoading className="h-80" />}>
            <ExportForm />
          </Suspense>
        )}
      </DialogContent>
    </Dialog>
  );
}
