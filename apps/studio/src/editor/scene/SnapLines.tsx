import { snapLines } from "./snap.ts";

/** The lines a dragged node lines up with, over the board. */
export function SnapLines({ board }: { board: string }) {
  const shown = snapLines.useValue();
  if (shown?.board !== board) return null;
  return shown.lines.map(({ axis, at, from, to }) => (
    <div
      key={`${axis}${at}`}
      aria-hidden
      className="pointer-events-none absolute bg-primary"
      style={
        axis === "x"
          ? { left: at, top: from, width: 1, height: to - from }
          : { left: from, top: at, width: to - from, height: 1 }
      }
    />
  ));
}
