import { pressesThroughBlockMenu } from "@sprocket/ui/blockly";

const POPUPS = ["autocomplete", "combobox", "menu", "popover", "select"]
  .map((part) => `[data-slot="${part}-content"]`)
  .join(",");

/** A block's fields and slots, which open an editor of their own on a press. */
const FIELDS = ".blocklyEditableField,.blocklyShadow,.sp_var,.sp-param-chip";

const PRESS = [
  "pointerdown",
  "mousedown",
  "touchstart",
  "pointerup",
  "mouseup",
  "touchend",
  "click",
];

// A press outside an open dropdown only closes it, like VS Code: it can't also press a button,
// start a drag or resize a panel. The whole press is stopped on `window`, before
// anything else hears it, and the popups are closed with a press of our own on <html>.
export function guardPopups() {
  let swallow = false;
  const onPress = (e: Event) => {
    if (!e.isTrusted) return;
    if (e.type === "pointerdown" && e instanceof PointerEvent) {
      const { button, altKey, target } = e;
      const el = target instanceof Element ? target : null;
      swallow =
        button === 0 &&
        [...document.querySelectorAll(`:is(${POPUPS})[data-open]`)].some(
          // One in a hidden view (React's Activity) can't close, so it mustn't swallow presses.
          (p) => p.checkVisibility() && covers(p, el),
        ) &&
        // Other menu buttons still switch menus, like moving along a menu bar.
        !el?.closest?.(`${POPUPS},[aria-haspopup],${FIELDS}`) &&
        // Option-click on a block opens the add-block menu there, replacing the open one.
        !(altKey && el?.closest?.(".injectionDiv")) &&
        // The block menu hands a press on the canvas through, so a block drags right away.
        !pressesThroughBlockMenu(e);
      if (swallow) dismiss();
    }
    // Keyboard clicks (detail 0) aren't part of a press.
    if (!swallow || (e.type === "click" && e instanceof MouseEvent && e.detail === 0)) return;
    e.stopImmediatePropagation();
    // Keeps focus in the popup, so closing it hands focus back to its trigger.
    if (e.type === "mousedown") e.preventDefault();
    if (e.type === "click") swallow = false;
  };
  for (const type of PRESS) window.addEventListener(type, onPress, true);
  return () => {
    for (const type of PRESS) window.removeEventListener(type, onPress, true);
  };
}

// Popups close on a press outside them. One around the popup, like a dialog, would take a press on
// <html> as outside it too, so the press goes on the dialog instead.
function dismiss() {
  const dialogs = document.querySelectorAll('[data-slot$="dialog-content"][data-open]');
  const under = [...dialogs].at(-1) ?? document.documentElement;
  under.dispatchEvent(
    new PointerEvent("pointerdown", { button: 0, pointerType: "mouse", bubbles: true }),
  );
}

// A dialog opened from a popup (a modal <dialog>, or one portaled after it) sits above it, so a
// press in that dialog isn't outside the popup.
function covers(popup: Element, target: Element | null) {
  const layer = target?.closest?.('dialog, [role="dialog"], [role="alertdialog"]');
  if (!layer || layer.contains(popup)) return true;
  if (layer.matches(":modal")) return false;
  return !!(layer.compareDocumentPosition(popup) & Node.DOCUMENT_POSITION_FOLLOWING);
}
