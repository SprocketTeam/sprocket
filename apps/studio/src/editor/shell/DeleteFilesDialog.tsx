import { ConfirmDialog } from "../../ui/ConfirmDialog.tsx";
import { useKept } from "../../ui/useKept.ts";
import { deleteRequest } from "./deleteFiles.ts";

/** Asks about a deletion, for people who turned on Confirm Before Deleting. */
export function DeleteFilesDialog() {
  const request = deleteRequest.useValue();
  const shown = useKept(request);
  return (
    <ConfirmDialog
      open={!!request}
      onOpenChange={(open) => !open && deleteRequest.set(null)}
      title={shown?.title ?? ""}
      description={shown?.description}
      action="Delete"
      onConfirm={() => {
        request?.run();
        deleteRequest.set(null);
      }}
    />
  );
}
