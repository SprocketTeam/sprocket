import { RiCloseLine } from "@remixicon/react";
import { AlertDialogCancel } from "@sprocket/ui/chrome/alert-dialog";
import { Hint } from "./Hint.tsx";

/** An alert's Cancel as the usual top-right ×, for dialogs whose footer is Save and Don't Save. */
export function CancelX({ disabled }: { disabled?: boolean }) {
  return (
    <Hint label="Cancel">
      <AlertDialogCancel
        variant="ghost"
        size="icon-sm"
        aria-label="Cancel"
        disabled={disabled}
        className="absolute top-2 right-2"
      >
        <RiCloseLine />
      </AlertDialogCancel>
    </Hint>
  );
}
