import { useEffect, useRef, type RefObject } from "react";

/** Whether a press in a panel moves focus to the panel. A press in one of its lists would close the list first. */
export const takesFocus = (target: EventTarget | null) =>
  target instanceof Element &&
  !target.closest("input, textarea, [role=combobox], [role=listbox], [role=menu], [role=dialog]");

const TOOLBAR_KEYS = /^(Arrow(Left|Right|Up|Down)|Home|End|Enter| )$/;

/**
 * Gives a panel its keys while it's in use: focus is in it, or was moved to the dock panel around
 * it, as Dockview does on a click. Call what it returns when a press or focus lands in the panel.
 * It listens in the window the panel is in, which can be one of its own. A toolbar reached with
 * the keyboard keeps the keys that work it; after a click, they stay the panel's.
 */
export function useEngagedKeys(
  root: RefObject<HTMLElement | null>,
  onKey: (e: KeyboardEvent) => void,
) {
  const latest = useRef(onKey);
  useEffect(() => {
    latest.current = onKey;
  });
  const leave = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => leave.current?.(), []);
  const tabbed = useRef(false);
  return (e?: { type: string }) => {
    const view = root.current?.ownerDocument.defaultView;
    if (!view || leave.current) return;
    // Focus that came without a press came from the keyboard.
    tabbed.current = e?.type === "focus";
    const press = (e: PointerEvent) => {
      tabbed.current = false;
      if (!root.current?.contains(e.target as Node)) leave.current?.();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Tab") tabbed.current = true;
      const inToolbar = e.target instanceof view.Element && e.target.closest("[role=toolbar]");
      if (tabbed.current && inToolbar && TOOLBAR_KEYS.test(e.key)) return;
      const active = view.document.activeElement;
      const el = root.current;
      if (el && active && (el.contains(active) || active.contains(el))) latest.current(e);
    };
    view.addEventListener("pointerdown", press, true);
    view.addEventListener("keydown", key, true);
    leave.current = () => {
      view.removeEventListener("pointerdown", press, true);
      view.removeEventListener("keydown", key, true);
      leave.current = undefined;
    };
  };
}
