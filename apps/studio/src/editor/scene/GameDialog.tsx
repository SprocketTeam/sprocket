import { cn } from "@sprocket/ui/lib/utils";
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { DialogFocusContext } from "./dialogFocus.ts";

/**
 * A running Dialog: the whole app view dimmed behind it, Escape and a click outside to close
 * when it's dismissible, and the focus moved in on open and given back on close. `fixed` here is
 * measured from the app's view (its surface keeps `contain: layout`), or the window when exported.
 */
export function GameDialog({
  backdrop,
  dismissible,
  onDismiss,
  className,
  children,
  ...box
}: {
  backdrop: string;
  dismissible: boolean;
  onDismiss: () => void;
  className?: string;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  const layer = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Read before anything inside it can take the focus, as a script's grabFocus does.
  const focus = useContext(DialogFocusContext);
  const [opener] = useState(() => (focus ? focus.opener : document.activeElement));
  const dismiss = useRef(onDismiss);
  useLayoutEffect(() => {
    dismiss.current = onDismiss;
  });

  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    // Its first heading names it for screen readers.
    const title = el.querySelector("h1, h2, h3");
    if (title) {
      title.id ||= `${titleId}-title`;
      el.firstElementChild?.setAttribute("aria-labelledby", title.id);
    }
    const before = (
      opener?.ownerDocument === el.ownerDocument ? opener : el.ownerDocument.activeElement
    ) as HTMLElement | null;
    // A script's grabFocus inside it has already run (children's effects come first).
    if (focus?.opening() !== false && !el.contains(el.ownerDocument.activeElement))
      el.querySelector<HTMLElement>("[data-focusable]")?.focus({ preventScroll: true });
    // On the layer itself: the game's key hats listen above it and would hear Escape too.
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (dismissible) dismiss.current();
    };
    el.addEventListener("keydown", key);
    return () => {
      el.removeEventListener("keydown", key);
      // After the controls inside have let go of the focus, unless a script put it somewhere.
      setTimeout(() => {
        if (focus?.open()) return;
        const now = el.ownerDocument.activeElement;
        if (before?.isConnected && !now?.matches("[data-focusable]"))
          before.focus({ preventScroll: true });
      });
    };
  }, [dismissible, titleId, opener, focus]);

  return (
    <div
      ref={layer}
      data-dialog-open=""
      className="fixed inset-0 z-[900] flex items-center justify-center overflow-auto p-4"
      style={{ background: backdrop }}
      onPointerDown={(e) => {
        if (dismissible && e.target === e.currentTarget) dismiss.current();
      }}
    >
      <div {...box} role="dialog" aria-modal="true" className={cn("flex flex-col", className)}>
        {children}
      </div>
    </div>
  );
}
