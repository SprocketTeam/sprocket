import * as React from "react";
import { useDialogMove } from "@sprocket/ui/hooks/use-dialog-move";
import { usePopupContainer } from "@sprocket/ui/lib/portal";
import * as DialogPrimitive from "@ui-sdk/react/dialog";
import {
  DialogOpenProvider,
  DialogWaiting,
  useDialogBody,
  useDialogOpen,
} from "@sprocket/ui/chrome/dialog-body";
import { cn } from "@sprocket/ui/lib/utils";

import { Button } from "@sprocket/ui/chrome/button";
import { RiCloseLine } from "@remixicon/react";

function Dialog({ ...props }: React.ComponentProps<typeof DialogPrimitive.Dialog>) {
  const { open, onOpenChange } = useDialogOpen(props);
  return (
    <DialogOpenProvider value={open}>
      <DialogPrimitive.Dialog
        container={usePopupContainer()}
        {...props}
        onOpenChange={onOpenChange}
      />
    </DialogOpenProvider>
  );
}

function DialogTrigger({ ...props }: React.ComponentProps<typeof DialogPrimitive.DialogTrigger>) {
  return <DialogPrimitive.DialogTrigger {...props} />;
}

function DialogClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.DialogClose>) {
  return <DialogPrimitive.DialogClose {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogBackdrop>) {
  return (
    <DialogPrimitive.DialogBackdrop
      className={cn(
        "motion-backdrop fixed inset-0 isolate z-50 bg-black/80 supports-backdrop-filter:backdrop-blur-xs",
        className,
      )}
      {...props}
    />
  );
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  size = "default",
  overlay = true,
  movable = false,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogContent> & {
  showCloseButton?: boolean;
  /** Leave it out when the page behind stays usable, with `modal={false}` on the Dialog. */
  overlay?: boolean;
  /** It can be dragged, for a dialog that leaves the page behind it usable. */
  movable?: boolean;
  size?: "default" | "large";
}) {
  const { waiting, body } = useDialogBody(children as React.ReactNode);
  const move = useDialogMove(movable);
  return (
    <>
      {overlay && <DialogOverlay>{waiting && <DialogWaiting />}</DialogOverlay>}
      <DialogPrimitive.DialogContent
        data-waiting={waiting || undefined}
        data-size={size}
        className={cn(
          "group/dialog motion-dialog fixed top-1/2 left-1/2 overflow-visible grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-xs/relaxed text-popover-fg ring-1 ring-fg/10 outline-none sm:max-w-sm",
          size === "large" &&
            "h-[min(46rem,calc(100%-4rem))] max-w-[calc(100%-4rem)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden p-0 sm:max-w-[min(64rem,calc(100%-4rem))]",
          movable && "cursor-drag touch-none shadow-lg select-none",
          className,
        )}
        {...move}
        {...props}
      >
        {body}
        {showCloseButton && (
          <DialogPrimitive.DialogClose
            render={<Button variant="ghost" className="absolute top-2 right-2" size="icon-sm" />}
          >
            <RiCloseLine />
            <span className="sr-only">Close</span>
          </DialogPrimitive.DialogClose>
        )}
      </DialogPrimitive.DialogContent>
    </>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn(
        "flex flex-col gap-1 group-data-[size=large]/dialog:border-b group-data-[size=large]/dialog:px-4 group-data-[size=large]/dialog:pt-4 group-data-[size=large]/dialog:pr-12 group-data-[size=large]/dialog:pb-3",
        className,
      )}
      {...props}
    />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end group-data-[size=large]/dialog:border-t group-data-[size=large]/dialog:px-4 group-data-[size=large]/dialog:py-3",
        className,
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.DialogClose render={<Button variant="outline" />}>
          Close
        </DialogPrimitive.DialogClose>
      )}
    </div>
  );
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogTitle>) {
  return (
    <DialogPrimitive.DialogTitle className={cn("text-sm font-medium", className)} {...props} />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogDescription>) {
  return (
    <DialogPrimitive.DialogDescription
      className={cn(
        "text-xs/relaxed text-muted-fg *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-fg",
        className,
      )}
      {...props}
    />
  );
}

export { DialogLoading } from "@sprocket/ui/chrome/dialog-body";
export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogTitle,
  DialogTrigger,
};
