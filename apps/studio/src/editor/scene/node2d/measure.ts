import { createRequest } from "../../../extensions/requests.ts";
import { cornersThrough, type Box, type Corner, type Placed } from "./treeBox.ts";

// The node's wrappers on the same stage, one per draw pass it's in.
export function twinsOf(wrapper: HTMLElement): HTMLElement[] {
  const stage = wrapper.closest("[data-stage]");
  const id = CSS.escape(wrapper.dataset.node ?? "");
  return stage ? [...stage.querySelectorAll<HTMLElement>(`[data-node="${id}"]`)] : [wrapper];
}

/** Where the selected node's anchor sits in its drawn box, as fractions of its width and height. */
export const pin = createRequest<{ id: string; x: number; y: number } | null>(null);

// What the body draws, in its own pixels: a picture fit inside the sprite's square keeps its shape.
function drawnBox(el: HTMLElement, width: number, height: number) {
  const img = [...el.querySelectorAll("img")].find(
    (i) => i.style.visibility !== "hidden" && i.naturalWidth && i.naturalHeight,
  );
  if (!img) return { x: 0, y: 0, w: width, h: height };
  const bw = parseFloat(img.style.width) || img.offsetWidth;
  const bh = parseFloat(img.style.height) || img.offsetHeight;
  const fit = Math.min(bw / img.naturalWidth, bh / img.naturalHeight);
  const w = img.naturalWidth * fit;
  const h = img.naturalHeight * fit;
  return { x: (bw - w) / 2, y: (bh - h) / 2, w, h };
}

/** What a body draws, in unscaled pixels from its node's anchor. */
function bodyBox(el: HTMLElement): Box {
  const style = getComputedStyle(el);
  const width = parseFloat(style.width) || 0;
  const height = parseFloat(style.height) || 0;
  const [tx = "0", ty = "0"] = el.style.translate.split(" ");
  const { x, y, w, h } = drawnBox(el, width, height);
  return {
    x: (parseFloat(tx) / 100) * width + x,
    y: (parseFloat(ty) / 100) * height + y,
    w,
    h,
  };
}

// The nodes from a body's own up to the wrapper; undefined when one isn't placed by x and y alone.
function nodesUpTo(wrapper: HTMLElement, el: HTMLElement): Placed[] | undefined {
  const nodes: Placed[] = [];
  let node = el.closest<HTMLElement>("[data-node]");
  while (node && node !== wrapper) {
    const { style } = node;
    if (!node.hasAttribute("data-node-2d") || style.transform) return undefined;
    const value = (name: string, otherwise: number) => {
      const n = parseFloat(style.getPropertyValue(name));
      return Number.isNaN(n) ? otherwise : n;
    };
    nodes.push({
      x: parseFloat(style.left) || 0,
      y: parseFloat(style.top) || 0,
      rotation: value("--r", 0),
      scaleX: value("--sx", 1),
      scaleY: value("--sy", 1),
    });
    node = node.parentElement?.closest<HTMLElement>("[data-node]") ?? null;
  }
  return node ? nodes : undefined;
}

// Keeps --x0, --y0, --w and --h on the node at what its body draws, in unscaled pixels from its
// anchor, so the gizmo hugs it.
export function measure(el: HTMLElement | null) {
  if (!el) return;
  const wrapper = el.closest<HTMLElement>("[data-node]")!;
  const id = wrapper.dataset.node ?? "";
  let last = "";
  const sync = () => {
    const box = bodyBox(el);
    const { x: x0, y: y0 } = box;
    const key = [x0, y0, box.w, box.h].join();
    if (key === last) return;
    last = key;
    for (const w of twinsOf(wrapper)) {
      w.style.setProperty("--x0", String(x0));
      w.style.setProperty("--y0", String(y0));
      w.style.setProperty("--w", String(box.w));
      w.style.setProperty("--h", String(box.h));
    }
    const at = { id, x: box.w ? -x0 / box.w : 0, y: box.h ? -y0 / box.h : 0 };
    const old = pin.get();
    if (!old || old.id !== id || old.x !== at.x || old.y !== at.y) pin.set(at);
  };
  const resized = new ResizeObserver(sync);
  resized.observe(el);
  // A new anchor, picture or animation frame changes the box without resizing the body.
  const changed = new MutationObserver(sync);
  changed.observe(el, { attributes: true, subtree: true, attributeFilter: ["style", "src"] });
  el.addEventListener("load", sync, true);
  return () => {
    resized.disconnect();
    changed.disconnect();
    el.removeEventListener("load", sync, true);
    if (pin.get()?.id === id) pin.set(null);
  };
}

// A node with no body of its own, like a placed scene's root, gets its gizmo around what its
// children draw: --x0, --y0, --w and --h in its own unscaled pixels, kept up to date each frame.
export function fitTree(gizmo: HTMLElement | null) {
  if (!gizmo) return;
  const wrapper = gizmo.closest<HTMLElement>("[data-node]")!;
  const inner = wrapper.firstElementChild as HTMLElement;
  let frame = 0;
  let last = "";
  const fit = () => {
    frame = requestAnimationFrame(fit);
    const probes = [...inner.querySelectorAll<HTMLElement>(":scope > [data-probe]")].map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top };
    });
    if (probes.length < 3) return;
    const [o, px, py] = probes as [
      { x: number; y: number },
      (typeof probes)[0],
      (typeof probes)[0],
    ];
    const a = { x: (px.x - o.x) / 100, y: (px.y - o.y) / 100 };
    const b = { x: (py.x - o.x) / 100, y: (py.y - o.y) / 100 };
    const det = a.x * b.y - a.y * b.x;
    if (!det) return;
    let box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const twin of twinsOf(wrapper))
      for (const el of twin.firstElementChild?.querySelectorAll<HTMLElement>(
        "[data-node] > div > span",
      ) ?? []) {
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) continue;
        const nodes = el.dataset.pick === undefined ? undefined : nodesUpTo(twin, el);
        const corners: Corner[] = nodes
          ? cornersThrough(bodyBox(el), nodes)
          : [
              [r.left, r.top],
              [r.right, r.top],
              [r.left, r.bottom],
              [r.right, r.bottom],
            ].map(([sx, sy]) => {
              const dx = sx! - o.x;
              const dy = sy! - o.y;
              return [(dx * b.y - dy * b.x) / det, (a.x * dy - a.y * dx) / det];
            });
        for (const [x, y] of corners) {
          box = {
            x0: Math.min(box.x0, x),
            y0: Math.min(box.y0, y),
            x1: Math.max(box.x1, x),
            y1: Math.max(box.y1, y),
          };
        }
      }
    if (box.x0 === Infinity) box = { x0: 0, y0: 0, x1: 0, y1: 0 };
    const vars = { "--x0": box.x0, "--y0": box.y0, "--w": box.x1 - box.x0, "--h": box.y1 - box.y0 };
    const key = JSON.stringify(vars);
    if (key === last) return;
    last = key;
    for (const [k, v] of Object.entries(vars)) wrapper.style.setProperty(k, String(v));
  };
  fit();
  return () => cancelAnimationFrame(frame);
}
