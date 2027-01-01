import { useEffect, useRef } from "react";
import { type SceneNode } from "../../../project/model.ts";
import { focusControl } from "../runner.ts";
import { currentSurfaces, focusApp } from "../../shell/surfaces.ts";
import { hideCursor } from "../cursor.ts";
import {
  boxBeside,
  controlShown,
  focusLost,
  isArrow,
  rememberElement,
  type ArrowKey,
  type Control,
} from "./focusTrail.ts";

// Tab goes round the game's shown controls in order, and the arrows go to the one that way. Neither
// goes out to the studio.
/** False when there's nowhere else to go, so the game can have the key. */
function moveFocus(from: HTMLElement, to: ArrowKey | 1 | -1): boolean {
  const scope =
    from.closest<HTMLElement>("[data-dialog-open]") ??
    currentSurfaces().find((s) => s.contains(from)) ??
    from.ownerDocument.body;
  const all = [...scope.querySelectorAll<HTMLElement>("[data-focusable]")].filter(
    (el) => el === from || (!el.matches(":disabled") && el.getClientRects().length > 0),
  );
  const at = all.indexOf(from);
  const next =
    typeof to === "number"
      ? all[(at + to + all.length) % all.length]
      : all[
          boxBeside(
            from.getBoundingClientRect(),
            all.map((el) => el.getBoundingClientRect()),
            to,
          )
        ];
  if (!next || next === from) return false;
  // Playing with the keyboard: the cursor goes until the mouse moves.
  hideCursor();
  next.focus({ preventScroll: true });
  return true;
}

/**
 * Keyboard focus for a running control, like Godot's: the session hears it move, and `hasFocus`
 * set by a script (or grabFocus) moves the page's focus here.
 */
export function useGameFocus(
  node: SceneNode,
  group: string,
  on: boolean,
  hasFocus: boolean,
  arrows: boolean | "vertical",
  preview: boolean,
) {
  const ref = useRef<HTMLElement | null>(null);
  const holding = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const control: Control = { key: `${group}|${node.id}`, el, pointed: false };
    const hidden = controlShown(control);
    let spaceHere = false;
    // On the element itself: the game's key hats listen above it and would hear these too.
    const key = (e: KeyboardEvent) => {
      // A key held since before the button had the focus doesn't press it.
      if (arrows === true && e.repeat && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        if (!control.pointed) e.stopPropagation();
        return;
      }
      if (e.key === " ") spaceHere = true;
      // Clicked, not reached with the keyboard: the arrows and Space still play the game.
      if (arrows === true && control.pointed && (e.key === " " || e.key.startsWith("Arrow"))) {
        focusApp(true);
        if (e.key === " ") e.preventDefault();
        return;
      }
      const vertical = e.key === "ArrowUp" || e.key === "ArrowDown";
      const to =
        e.key === "Tab"
          ? e.shiftKey
            ? -1
            : 1
          : arrows && (vertical || arrows === true)
            ? isArrow(e.key) && e.key
            : undefined;
      if (to) {
        const moved = moveFocus(el, to);
        if (moved || e.key === "Tab") {
          e.preventDefault();
          e.stopPropagation();
        }
      } else if (arrows === true && (e.key === "Enter" || e.key === " ")) e.stopPropagation();
    };
    const keyUp = (e: KeyboardEvent) => {
      if (arrows === true && e.key === " " && !spaceHere) e.preventDefault();
      spaceHere = false;
    };
    const down = () => (control.pointed = true);
    const left = () => (control.pointed = false);
    el.addEventListener("keydown", key);
    el.addEventListener("keyup", keyUp);
    el.addEventListener("pointerdown", down);
    el.addEventListener("blur", left);
    return () => {
      hidden();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("blur", left);
      el.removeEventListener("keydown", key);
      el.removeEventListener("keyup", keyUp);
      // Other copies of the game (a hidden panel, a transition) draw this control too; only the one
      // holding focus gives it up, and not when it's only re-running.
      if (!holding.current || el.ownerDocument.activeElement === el) return;
      holding.current = false;
      focusControl(node.name, group, false, node.id);
      // Focus left with the control; the game's keys only reach its surface.
      queueMicrotask(() => focusApp());
      focusLost(control);
    };
  }, [on, arrows, node.name, node.id, group]);
  useEffect(() => {
    const el = ref.current;
    const now = el?.ownerDocument.activeElement;
    if (!on || !hasFocus || !el || !now || now === el) return;
    // The Game and Scene views can both draw it: the one being typed in keeps the focus.
    const viewOf = (at: Element) => currentSurfaces().find((s) => s.contains(at));
    const other = now.closest("[data-node]")?.getAttribute("data-node") === node.id;
    if (other && viewOf(now) !== viewOf(el)) return;
    rememberElement(now);
    el.focus({ preventScroll: true });
  }, [on, hasFocus, node.id]);
  return {
    ref: on
      ? (el: HTMLElement | null) => {
          ref.current = el;
        }
      : undefined,
    "data-focusable": on ? "" : undefined,
    // Running, the ring is the browser's :focus-visible; this shows it while editing.
    "data-focused": (preview && hasFocus) || undefined,
    onFocus: on
      ? () => {
          holding.current = true;
          focusControl(node.name, group, true, node.id);
        }
      : undefined,
    // Leaving the window isn't leaving the control.
    onBlur: on
      ? () => {
          if (!(ref.current?.ownerDocument ?? document).hasFocus()) return;
          holding.current = false;
          focusControl(node.name, group, false, node.id);
        }
      : undefined,
  };
}

export const FOCUSABLE = ["Clickable", "TextField", "Range", "Picker"] as const;
