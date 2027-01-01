export type ShellBar = "sidebar" | "bottom" | "right";
export type Region = ShellBar | "title" | "activity" | "editor" | "status";

export const SIZES = {
  title: 40,
  status: 24,
  activity: 44,
  sidebar: { min: 170, max: 0.45 },
  right: { min: 220, max: 0.45 },
  bottom: { min: 90, max: 0.7 },
};

interface Edge {
  size: "width" | "height";
  /** The most of the window it takes. */
  max: number;
  /** How far a point is from the side of the window the bar sits at. */
  inside: (box: DOMRect, at: { clientX: number; clientY: number }) => number;
}

const EDGES: Record<ShellBar, Edge> = {
  sidebar: { size: "width", max: SIZES.sidebar.max, inside: (b, e) => e.clientX - b.left },
  right: { size: "width", max: SIZES.right.max, inside: (b, e) => b.right - e.clientX },
  bottom: { size: "height", max: SIZES.bottom.max, inside: (b, e) => b.bottom - e.clientY },
};

export const edgeOf = (bar: ShellBar) => EDGES[bar];
