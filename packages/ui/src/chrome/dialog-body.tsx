import * as React from "react";
import { RiLoader4Line } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";

const Open = React.createContext(true);
const Wait = React.createContext<((change: 1 | -1) => void) | null>(null);

interface OpenProps<Details> {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: Details) => void;
}

/** Whether a dialog is open, for `useDialogBody`, even when nobody controls it. */
export function useDialogOpen<Details extends { canceled: boolean }>({
  open: controlled,
  defaultOpen,
  onOpenChange,
}: OpenProps<Details>) {
  const [own, setOwn] = React.useState(defaultOpen ?? false);
  return {
    open: controlled ?? own,
    onOpenChange: (next: boolean, details: Details) => {
      onOpenChange?.(next, details);
      if (!details.canceled) setOwn(next);
    },
  };
}

export const DialogOpenProvider = Open.Provider;

/** The content from while it was open, so nothing leaves it before it finishes animating out. */
function useKeptWhileClosing(children: React.ReactNode) {
  const open = React.useContext(Open);
  const [kept, setKept] = React.useState(children);
  if (open && kept !== children) setKept(children);
  return open ? children : kept;
}

/** The dialog stays invisible while a `<DialogLoading>` in it shows, then animates in at its full size. */
export function useDialogBody(children: React.ReactNode) {
  const open = React.useContext(Open);
  const [wasOpen, setWasOpen] = React.useState(open);
  const [loading, setLoading] = React.useState(0);
  const [shown, setShown] = React.useState(false);
  const count = React.useRef(0);
  // Each time it opens, it waits again.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setShown(false);
  }
  const wait = React.useCallback((change: 1 | -1) => {
    count.current += change;
    setLoading(count.current);
  }, []);
  const settle = React.useCallback(() => {
    if (!count.current) setShown(true);
  }, []);
  const body = useKeptWhileClosing(children);
  return {
    // Once it's on screen, loading something else never hides it again.
    waiting: open && loading > 0 && !shown,
    body: (
      <Wait.Provider value={wait}>
        {body}
        <Settle loading={loading} settle={settle} />
      </Wait.Provider>
    ),
  };
}

// After the content, so that a DialogLoading in it has counted itself by now.
function Settle({ loading, settle }: { loading: number; settle: () => void }) {
  React.useLayoutEffect(settle, [loading, settle]);
  return null;
}

/** Put this where a dialog's first content goes while it loads. */
export function DialogLoading({ className }: { className?: string }) {
  const wait = React.useContext(Wait);
  React.useLayoutEffect(() => {
    wait?.(1);
    return () => wait?.(-1);
  }, [wait]);
  return (
    <div className={cn("flex h-20 items-center justify-center", className)}>
      <RiLoader4Line className="size-5 animate-spin text-muted-fg" aria-label="Loading" />
    </div>
  );
}

/** Shows over the backdrop when the wait is long enough to notice. */
export function DialogWaiting() {
  return (
    <div
      data-slot="dialog-waiting"
      aria-hidden
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center text-white"
    >
      <RiLoader4Line className="size-6 animate-spin" />
    </div>
  );
}
