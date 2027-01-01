import { useLayoutEffect, useRef, type RefObject } from "react";
import { useStudio } from "../../project/store.ts";
import { useOtherPicked } from "./nodeSelection.ts";

const PAD = 4;

/** One box around every picked node, over the board. It follows moves, pans, and zooms before they're painted. */
export function PickedBox({
  board,
  layers,
}: {
  board: RefObject<HTMLElement | null>;
  layers: RefObject<HTMLElement | null>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const selectedId = useStudio((s) => s.selectedId);
  const others = useOtherPicked();
  const key = others.length ? JSON.stringify([selectedId, ...others]) : "";
  useLayoutEffect(() => {
    const el = box.current;
    const inside = layers.current;
    if (!key || !el || !inside || !board.current) return;
    const ids = JSON.parse(key) as string[];
    const place = () => {
      const origin = board.current!.getBoundingClientRect();
      const rects = ids
        .flatMap((id) => {
          const node = `[data-node="${CSS.escape(id)}"]`;
          return [...inside.querySelectorAll(`${node}, ${node} [data-pick]`)];
        })
        .map((part) => part.getBoundingClientRect())
        .filter((r) => r.width && r.height);
      el.hidden = !rects.length;
      if (!rects.length) return;
      const left = Math.min(...rects.map((r) => r.left)) - PAD;
      const top = Math.min(...rects.map((r) => r.top)) - PAD;
      el.style.left = `${left - origin.left}px`;
      el.style.top = `${top - origin.top}px`;
      el.style.width = `${Math.max(...rects.map((r) => r.right)) + PAD - left}px`;
      el.style.height = `${Math.max(...rects.map((r) => r.bottom)) + PAD - top}px`;
    };
    const changes = new MutationObserver(place);
    changes.observe(inside, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    place();
    return () => changes.disconnect();
  }, [key, board, layers]);
  if (!key) return null;
  return (
    <div
      ref={box}
      aria-hidden
      data-picked-box
      className="pointer-events-none absolute border-2 border-info"
    />
  );
}
