export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Placed {
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
}

export type Corner = readonly [x: number, y: number];

/** A box's corners, moved through each node it's in, from the closest one out. */
export function cornersThrough({ x, y, w, h }: Box, nodes: Placed[]): Corner[] {
  const corners: Corner[] = [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ];
  return corners.map((corner) =>
    nodes.reduce<Corner>(([px, py], n) => {
      const turn = (n.rotation * Math.PI) / 180;
      const sx = px * n.scaleX;
      const sy = py * n.scaleY;
      return [
        n.x + sx * Math.cos(turn) - sy * Math.sin(turn),
        n.y + sx * Math.sin(turn) + sy * Math.cos(turn),
      ];
    }, corner),
  );
}
