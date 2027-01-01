import { useLayoutEffect, useState, type RefObject } from "react";

export type Rect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export const nodeAt = (root: HTMLElement, id: string) =>
  root.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`);

// What shows of a node: a Scroll or any clipping box it's in cuts it off.
function shownRect(node: HTMLElement, page: HTMLElement) {
  if (!node.getClientRects().length) return null;
  let { left, top, right, bottom } = node.getBoundingClientRect();
  for (let el = node.parentElement; el && el !== page; el = el.parentElement) {
    const style = getComputedStyle(el);
    const clipX = style.overflowX !== "visible";
    const clipY = style.overflowY !== "visible";
    if (!clipX && !clipY) continue;
    const box = el.getBoundingClientRect();
    if (clipX) [left, right] = [Math.max(left, box.left), Math.min(right, box.right)];
    if (clipY) [top, bottom] = [Math.max(top, box.top), Math.min(bottom, box.bottom)];
  }
  return right < left || bottom < top ? null : { left, top, right, bottom };
}

/** Where a node is in the page's scrolled content, grown by `pad` but kept inside it. */
function measure(page: HTMLElement, id: string | null, pad: number): Rect | null {
  const node = id ? nodeAt(page, id) : null;
  const r = node && shownRect(node, page);
  if (!r) return null;
  const view = page.getBoundingClientRect();
  const x = view.left + page.clientLeft - page.scrollLeft;
  const y = view.top + page.clientTop - page.scrollTop;
  const left = Math.max(0, r.left - pad - x);
  const top = Math.max(0, r.top - pad - y);
  const right = Math.min(page.scrollWidth, r.right + pad - x);
  const bottom = Math.min(page.scrollHeight, r.bottom + pad - y);
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

const same = (a: Rect | null, b: Rect | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.left === b.left &&
    a.top === b.top &&
    a.width === b.width &&
    a.height === b.height);

/** Boxes for the hovered, selected, and other picked nodes, drawn over the page instead of on the nodes, so no
 * node's own style, clipping or stacking can hide them. They follow edits, zoom, scrolls and resizes. */
export function usePageOutlines(
  page: RefObject<HTMLElement | null>,
  content: RefObject<HTMLElement | null>,
  hoverId: string | null,
  selectedId: string | null,
  picked: readonly string[],
) {
  const pickedKey = picked.join(" ");
  const [boxes, setBoxes] = useState<{
    hover: Rect | null;
    selected: Rect | null;
    picked: (Rect | null)[];
  }>({
    hover: null,
    selected: null,
    picked: [],
  });
  useLayoutEffect(() => {
    const el = page.current;
    const inner = content.current;
    if (!el || !inner) return;
    const others = pickedKey ? pickedKey.split(" ") : [];
    let frame = 0;
    const run = () => {
      const hover = measure(el, hoverId, 0);
      const selected = measure(el, selectedId, 2);
      const picked = others.map((id) => measure(el, id, 1));
      for (const id of [hoverId, selectedId, ...others]) {
        const node = id && nodeAt(el, id);
        if (node) resize.observe(node);
      }
      setBoxes((was) =>
        same(was.hover, hover) &&
        same(was.selected, selected) &&
        was.picked.length === picked.length &&
        was.picked.every((r, i) => same(r, picked[i]!))
          ? was
          : { hover, selected, picked },
      );
    };
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(run);
    };
    const resize = new ResizeObserver(update);
    resize.observe(el);
    resize.observe(inner);
    const changes = new MutationObserver(update);
    changes.observe(inner, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    el.addEventListener("scroll", update, { capture: true, passive: true });
    run();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      changes.disconnect();
      el.removeEventListener("scroll", update, { capture: true });
    };
  }, [page, content, hoverId, selectedId, pickedKey]);
  return boxes;
}
