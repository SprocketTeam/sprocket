// TanStack's source inspector draws with a z-index, and popups are in the browser's top layer, above
// every z-index. This puts the inspector's highlight and its label in the top layer too.

const ROOT = '[data-testid="tanstack_devtools"]';
const MARKS = `${ROOT} > div[style*="pointer-events: none"]`;

function raise(mark: HTMLElement) {
  if (mark.popover !== "manual") {
    mark.popover = "manual";
    // What the browser gives a popover, and the inspector doesn't set.
    Object.assign(mark.style, { margin: "0", border: "0", right: "auto", bottom: "auto" });
  }
  if (mark.matches(":popover-open")) mark.hidePopover();
  // Again each time, so it's above a popup that opened meanwhile.
  if (mark.style.position === "fixed") mark.showPopover();
}

export function raiseInspector() {
  const marks = new MutationObserver((changes) => {
    for (const mark of new Set(changes.map((change) => change.target)))
      if (mark instanceof HTMLElement && mark.matches(MARKS)) raise(mark);
  });
  const found = () => {
    const root = document.querySelector(ROOT);
    if (root) marks.observe(root, { attributes: true, attributeFilter: ["style"], subtree: true });
    return !!root;
  };
  const mounted = new MutationObserver(() => found() && mounted.disconnect());
  if (!found()) mounted.observe(document.body, { childList: true });
  return () => {
    marks.disconnect();
    mounted.disconnect();
  };
}
