// Every bar is its own dockview with its own active group, so only the area that last took a press or focus keeps bright tab text and the High Contrast frame.
// Floating windows sit in the float layer, outside the editor dock, so they count as an area of their own.
const AREAS = ".dv-dockview, .sp-float-layer, [data-side-bar]";

export function trackDockFocus(): () => void {
  const mark = (event: Event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const area = target.closest(AREAS);
    if (!area && target.closest("[popover], [role=menu], [role=dialog]")) return;
    // A press on a canvas doesn't make dockview activate that group, so the pressed one is marked too.
    const group = area?.matches(".sp-float-layer") ? target.closest(".dv-groupview") : null;
    for (const el of document.querySelectorAll(".sp-float-layer .dv-groupview"))
      el.toggleAttribute("data-pressed", el === group);
    for (const el of document.querySelectorAll(AREAS)) {
      el.toggleAttribute("data-blurred", el !== area);
      el.toggleAttribute("data-active", el === area);
    }
  };
  document.addEventListener("pointerdown", mark, true);
  document.addEventListener("focusin", mark, true);
  return () => {
    document.removeEventListener("pointerdown", mark, true);
    document.removeEventListener("focusin", mark, true);
  };
}
