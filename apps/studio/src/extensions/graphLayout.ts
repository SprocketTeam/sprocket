import type { GraphLink, GraphNode } from "@sprocket/lang";

export const NODE_WIDTH = 168;
export const NODE_HEIGHT = 44;
const COLUMN_GAP = 96;
const ROW_GAP = 8;

export interface PlacedNode {
  node: GraphNode;
  x: number;
  y: number;
}

export interface PlacedLink {
  link: GraphLink;
  path: string;
  middle: { x: number; y: number };
}

/** Columns from left to right without the empty ones, each centered top to bottom. */
export function layOut(nodes: GraphNode[], links: GraphLink[]) {
  const columns = [...new Set(nodes.map((n) => n.column))]
    .toSorted((a, b) => a - b)
    .map((column) => nodes.filter((n) => n.column === column));
  const tall = (count: number) => count * (NODE_HEIGHT + ROW_GAP) - ROW_GAP;
  const height = Math.max(0, ...columns.map((c) => tall(c.length)));
  const width = Math.max(0, columns.length * (NODE_WIDTH + COLUMN_GAP) - COLUMN_GAP);
  const placed = new Map<string, PlacedNode>();
  columns.forEach((column, i) =>
    column.forEach((node, row) =>
      placed.set(node.id, {
        node,
        x: i * (NODE_WIDTH + COLUMN_GAP),
        y: (height - tall(column.length)) / 2 + row * (NODE_HEIGHT + ROW_GAP),
      }),
    ),
  );
  const lines = links.flatMap((link): PlacedLink[] => {
    const ends = [placed.get(link.from), placed.get(link.to)];
    if (!ends[0] || !ends[1] || ends[0] === ends[1]) return [];
    const [a, b] = ends[0].x <= ends[1].x ? [ends[0], ends[1]] : [ends[1], ends[0]];
    const x1 = a.x + NODE_WIDTH;
    // Two in one column are joined around their right side.
    const same = a.x === b.x;
    const x2 = same ? b.x + NODE_WIDTH : b.x;
    const y1 = a.y + NODE_HEIGHT / 2;
    const y2 = b.y + NODE_HEIGHT / 2;
    const bend = same ? COLUMN_GAP / 2 : (x2 - x1) / 2;
    return [
      {
        link,
        path: `M${x1},${y1} C${x1 + bend},${y1} ${same ? x2 + bend : x2 - bend},${y2} ${x2},${y2}`,
        middle: { x: same ? x1 + bend * 0.75 : (x1 + x2) / 2, y: (y1 + y2) / 2 },
      },
    ];
  });
  return { width, height, nodes: [...placed.values()], links: lines };
}
