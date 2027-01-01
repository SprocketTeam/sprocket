// Turns a pointer movement into the node's x and y, by nudging the node and measuring where it
// lands: that covers the stage's fit-to-panel scale and every parent's scale and rotation.
export function parentSpace(wrapper: HTMLElement) {
  const { left, top } = wrapper.style;
  const at = () => wrapper.getBoundingClientRect();
  const o = at();
  wrapper.style.left = `calc(${left || "0px"} + 100px)`;
  const a = at();
  wrapper.style.left = left;
  wrapper.style.top = `calc(${top || "0px"} + 100px)`;
  const b = at();
  wrapper.style.top = top;
  const ex = { x: (a.left - o.left) / 100, y: (a.top - o.top) / 100 };
  const ey = { x: (b.left - o.left) / 100, y: (b.top - o.top) / 100 };
  const det = ex.x * ey.y - ey.x * ex.y || 1;
  const local = (dx: number, dy: number) => ({
    x: (dx * ey.y - ey.x * dy) / det,
    y: (ex.x * dy - dx * ex.y) / det,
  });
  /** The other way: how far on screen a change of x and y goes. */
  local.toScreen = (x: number, y: number) => ({ x: x * ex.x + y * ey.x, y: x * ex.y + y * ey.y });
  return local;
}
