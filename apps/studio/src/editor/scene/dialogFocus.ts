import { createContext } from "react";

/** For a dialog that can be drawn again while it's open, as when its prefab changes. */
export interface DialogFocus {
  /** What had the focus before it first opened. */
  opener: Element | null;
  /** Whether it takes the focus: it has only now opened, or nothing else has it. */
  opening: () => boolean;
  /** Whether it's still open, so nothing gives the focus back. */
  open: () => boolean;
}

export const DialogFocusContext = createContext<DialogFocus | null>(null);
