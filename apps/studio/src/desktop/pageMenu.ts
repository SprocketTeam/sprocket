import { showSystemMenu } from "./systemMenu.ts";

// The webview's own right-click menu offers Reload and Inspect Element. Sprocket's menus
// handle their own clicks; text gets Cut/Copy/Paste, and anywhere else shows nothing.

const editable = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLElement &&
  (el.isContentEditable ||
    (el instanceof HTMLInputElement &&
      !["checkbox", "radio", "range", "button"].includes(el.type)) ||
    el instanceof HTMLTextAreaElement);

function textMenu(at: { x: number; y: number }, canEdit: boolean) {
  const kinds = canEdit
    ? (["Cut", "Copy", "Paste", "Separator", "SelectAll"] as const)
    : (["Copy"] as const);
  return showSystemMenu(async ({ Menu, PredefinedMenuItem }, made) => {
    const items = await Promise.all(kinds.map((item) => PredefinedMenuItem.new({ item })));
    made.push(...items);
    return Menu.new({ items });
  }, at);
}

export function installPageMenu() {
  const onMenu = (e: MouseEvent) => {
    if (e.defaultPrevented) return;
    e.preventDefault();
    const target =
      e.target instanceof Element ? e.target.closest("input, textarea, [contenteditable]") : null;
    const canEdit = editable(target);
    const selected = !!window.getSelection()?.toString();
    if (canEdit || selected) void textMenu({ x: e.clientX, y: e.clientY }, canEdit);
  };
  window.addEventListener("contextmenu", onMenu);
  return () => window.removeEventListener("contextmenu", onMenu);
}
