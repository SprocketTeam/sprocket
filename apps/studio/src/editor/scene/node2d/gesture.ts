import type { Handle } from "@sprocket/ui/lib/canvas-box";
import type { DragEnd, Held } from "@sprocket/ui/lib/canvas-host";
import { anchorPoint, type SceneNode } from "../../../project/model.ts";
import { nodeInScene, spawnedNow } from "../../../project/spawned.ts";
import { store } from "../../../project/store.ts";
import { getSetting } from "../../../settings.ts";
import { defaultsOf } from "../../../project/style.ts";
import { changeProps, changePropsOn } from "../changeProps.ts";
import { applySelection, currentSelection, moversWith, nodeSelection } from "../nodeSelection.ts";
import { parentSpace } from "../space.ts";
import { gripped, sceneDrags } from "../sceneDrags.ts";
import { snapLines, snapToBoxes, toStep, type SnapLine } from "../snap.ts";
import { coord, GIZMO_MIN, tidy, unionRects, type Rect } from "../viewMath.ts";
import { twinsOf } from "./measure.ts";

// Screen pixels a dragged node jumps across to line up with another.
const REACH = 6;

const rectOf = (el: Element, origin: DOMRect): Rect => {
  const r = el.getBoundingClientRect();
  return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
};

/** What a moving node can line up with on its stage, in the stage's screen pixels. */
function surroundings(wrapper: HTMLElement, moving: readonly string[]) {
  const stage = wrapper.closest<HTMLElement>("[data-stage]");
  if (!stage) return null;
  const origin = stage.getBoundingClientRect();
  const picks = (root: Element) => [...root.querySelectorAll("[data-pick]")];
  const own = unionRects(twinsOf(wrapper).flatMap((w) => picks(w).map((el) => rectOf(el, origin))));
  if (!own) return null;
  const skip = new Set(moving);
  const moves = (el: Element) => {
    for (let n = el.closest<HTMLElement>("[data-node]"); n;)
      if (skip.has(n.dataset.node ?? "")) return true;
      else n = n.parentElement?.closest<HTMLElement>("[data-node]") ?? null;
    return false;
  };
  const others = picks(stage).flatMap((el) => {
    const r = rectOf(el, origin);
    return (r.w || r.h) && !moves(el) ? [r] : [];
  });
  return { board: stage.dataset.board, own, others };
}

export type Gesture = "move" | "moveX" | "moveY" | "rotate" | "scale" | "width" | "height" | "size";

const isMove = (g: Gesture): g is "move" | "moveX" | "moveY" => g.startsWith("move");

function setScale(style: CSSStyleDeclaration, x: number, y: number) {
  style.setProperty("--sx", String(x));
  style.setProperty("--sy", String(y));
  style.setProperty("--asx", String(Math.abs(x)));
  style.setProperty("--asy", String(Math.abs(y)));
}

// Two decimals, or three significant digits below 1, so a tiny size doesn't round to 0.
const fine = (n: number) => (Math.abs(n) >= 1 ? tidy(n) : Number(n.toPrecision(3)));

// The other picked nodes, which go as far on screen as the one being dragged.
function followers(id: string, wrapper: HTMLElement) {
  const stage = wrapper.closest("[data-stage]");
  return moversWith(id)
    .filter((other) => other !== id)
    .flatMap((other) => {
      const node = nodeInScene(store.state, other);
      if (!node) return [];
      const drawn = stage?.querySelector<HTMLElement>(`[data-node="${CSS.escape(other)}"]`);
      const p = { ...defaultsOf(node.type), ...node.props };
      const start = { x: Number(p.x), y: Number(p.y) };
      const all = drawn ? twinsOf(drawn) : [];
      const { left = "", top = "" } = drawn?.style ?? {};
      return [
        {
          id: other,
          start,
          next: start,
          toLocal: drawn && parentSpace(drawn),
          place: (at: { x: number; y: number }) =>
            all.forEach((w) => Object.assign(w.style, { left: `${at.x}px`, top: `${at.y}px` })),
          restore: () => all.forEach((w) => Object.assign(w.style, { left, top })),
        },
      ];
    });
}

/**
 * Drags a transform on the node's element while the pointer moves, and saves it once on release.
 * Escape puts everything back as it was, with nothing saved.
 */
export function transform(
  e: React.PointerEvent,
  gesture: Gesture,
  node: SceneNode,
  wrapper: HTMLElement,
  side = 1,
  sideY = 1,
) {
  gripped(e, () => begin(e, gesture, node, wrapper, side, sideY));
}

function begin(
  e: React.PointerEvent,
  gesture: Gesture,
  node: SceneNode,
  wrapper: HTMLElement,
  side: number,
  sideY: number,
) {
  const picked = currentSelection(nodeSelection.get(), store.state.selectedId);
  const together = picked.ids.size > 1 && picked.ids.has(node.id);
  // Pressing one of several picked nodes keeps them all, to drag them; letting go without a drag picks only it.
  if (together) applySelection({ ...picked, lead: node.id });
  // Shift adds it now, so the others don't lose their box until the press is let go.
  else if (e.shiftKey && picked.lead)
    applySelection({ ids: new Set([...picked.ids, node.id]), lead: node.id });
  else store.select(node.id);
  // The press is prevented, so focus the stage by hand for arrow-key nudging.
  wrapper.closest<HTMLElement>("[data-stage]")?.focus({ preventScroll: true });
  const grip = e.currentTarget as HTMLElement;
  grip.dataset.active = "";
  const shown = spawnedNow(store.state, node.id) ?? node;
  const p = { ...defaultsOf(node.type), ...shown.props };
  const start = {
    x: Number(p.x),
    y: Number(p.y),
    rotation: Number(p.rotation),
    scaleX: Number(p.scaleX ?? 1),
    scaleY: Number(p.scaleY ?? 1),
    width: Number(p.width),
    height: Number(p.height),
  };
  const toLocal = parentSpace(wrapper);
  // Screen pixels per parent pixel: resizing stops where the box would get smaller than
  // GIZMO_MIN on screen, or where it started if it's already smaller.
  const onScreen = 1 / (Math.hypot(toLocal(1, 0).x, toLocal(1, 0).y) || 1);
  const box = (name: string) => Number.parseFloat(wrapper.style.getPropertyValue(name)) || 0;
  const drawn = {
    x: box("--w") * Math.abs(start.scaleX) * onScreen,
    y: box("--h") * Math.abs(start.scaleY) * onScreen,
  };
  const leastRatio = Math.min(1, GIZMO_MIN / (Math.max(drawn.x, drawn.y) || GIZMO_MIN));
  // Each draw layer's pass has its own copy of the node's wrapper; they all move together.
  const all = twinsOf(wrapper);
  const styles = (change: (style: CSSStyleDeclaration) => void) =>
    all.forEach((w) => change(w.style));
  const body = all
    .map((w) => w.querySelector<HTMLElement>(":scope > div > span > [data-body]"))
    .find((b) => b !== null);
  const pivot = anchorPoint(p.anchor);
  const before = {
    left: wrapper.style.left,
    top: wrapper.style.top,
    r: wrapper.style.getPropertyValue("--r"),
    width: body?.style.width ?? "",
    height: body?.style.height ?? "",
  };
  const origin = wrapper.getBoundingClientRect();
  const from = { x: e.clientX, y: e.clientY };
  const angleOf = (x: number, y: number) =>
    (Math.atan2(y - origin.top, x - origin.left) * 180) / Math.PI;
  const startAngle = angleOf(from.x, from.y);
  const startDistance = Math.hypot(from.x - origin.left, from.y - origin.top) || 1;
  const turn = (start.rotation * Math.PI) / 180;
  const next = { ...start };
  const others = isMove(gesture) ? followers(node.id, wrapper) : [];
  // A picked parent carries this node, so only the parent's place changes.
  const carried = isMove(gesture) && !moversWith(node.id).includes(node.id);
  const step = getSetting("scene.snapStep");
  const toGrid = getSetting("scene.snapGrid");
  const around =
    isMove(gesture) && getSetting("scene.snapNodes")
      ? surroundings(wrapper, [node.id, ...others.map((o) => o.id)])
      : null;

  const restore = () => {
    styles((style) => {
      Object.assign(style, { left: before.left, top: before.top });
      style.setProperty("--r", before.r);
      setScale(style, start.scaleX, start.scaleY);
    });
    others.forEach((other) => other.restore());
    if (body) Object.assign(body.style, { width: before.width, height: before.height });
  };
  const press = { nativeEvent: e.nativeEvent, currentTarget: grip };
  // The inline values already match the saved props after a drop, so React takes over from there.
  const onEnd = ({ canceled, moved }: DragEnd) => {
    snapLines.set(null);
    delete grip.dataset.active;
    if (canceled && moved) restore();
    // Pressing one of several picked nodes without a drag picks only it.
    if (!canceled && !moved && together && !e.shiftKey) store.select(node.id);
  };
  // Cmd/Ctrl steps from where the drag started, so 32 goes to 22 or 42; Alt keeps whole numbers.
  const stepped = (from: number, by: number, size: number, { mod, alt }: Held) =>
    mod ? from + toStep(by, size) : coord(from + by, alt);
  const snap = (from: number, by: number, held: Held) =>
    toGrid && !held.mod && !held.alt
      ? tidy(toStep(from + by, step))
      : stepped(from, by, step, held);
  const said = node.name;

  if (isMove(gesture)) {
    return sceneDrags.move<{ lines: SnapLine[] }>(press, {
      // In the parent's space, where Shift keeps a free move on whichever axis it's gone further along.
      toCanvas: (x, y) => {
        const local = toLocal(x - from.x, y - from.y);
        return {
          x: gesture === "moveY" ? 0 : local.x,
          y: gesture === "moveX" ? 0 : local.y,
        };
      },
      land: ({ dx, dy, axis: kept }, held) => {
        const axis = gesture === "moveX" ? "x" : gesture === "moveY" ? "y" : kept;
        next.x = axis === "y" ? start.x : snap(start.x, dx, held);
        next.y = axis === "x" ? start.y : snap(start.y, dy, held);
        let lines: SnapLine[] = [];
        if (around && !held.mod && !held.alt) {
          const went = toLocal.toScreen(dx, dy);
          const near = snapToBoxes(
            { ...around.own, x: around.own.x + went.x, y: around.own.y + went.y },
            around.others,
            REACH,
            axis ? [axis] : ["x", "y"],
          );
          const at = toLocal(went.x + (near.x ?? 0), went.y + (near.y ?? 0));
          if (near.x !== null && axis !== "y") next.x = tidy(start.x + at.x);
          if (near.y !== null && axis !== "x") next.y = tidy(start.y + at.y);
          lines = near.lines;
        }
        return { dx: next.x - start.x, dy: next.y - start.y, lines };
      },
      onStep: ({ dx, dy, lines }) => {
        if (around?.board) snapLines.set({ board: around.board, lines });
        if (!carried)
          styles((style) => Object.assign(style, { left: `${next.x}px`, top: `${next.y}px` }));
        const screen = toLocal.toScreen(dx, dy);
        for (const other of others) {
          const own = other.toLocal?.(screen.x, screen.y) ?? { x: dx, y: dy };
          other.next = { x: tidy(other.start.x + own.x), y: tidy(other.start.y + own.y) };
          other.place(other.next);
        }
      },
      onMove: () =>
        changePropsOn(
          new Map([
            ...(carried ? [] : [[node.id, { x: next.x, y: next.y }] as const]),
            ...others.map((other) => [other.id, other.next] as const),
          ]),
        ),
      onEnd,
      say: () =>
        others.length
          ? `Moved ${others.length + (carried ? 0 : 1)} nodes`
          : `Moved ${said} to ${next.x}, ${next.y}`,
    });
  }

  if (gesture === "rotate") {
    return sceneDrags.follow(press, {
      onMove: ({ x, y, ...held }) => {
        const turned = start.rotation + angleOf(x, y) - startAngle;
        next.rotation = held.shift
          ? Math.round(turned / 15) * 15
          : stepped(start.rotation, turned - start.rotation, 10, held);
        styles((style) => style.setProperty("--r", String(next.rotation)));
      },
      onEnd: (end) => {
        onEnd(end);
        if (!end.canceled && end.moved) changeProps(node.id, { rotation: next.rotation });
      },
    });
  }

  if (gesture === "scale") {
    return sceneDrags.resize(press, "se", {
      box: { x: 0, y: 0, w: Math.abs(start.scaleX), h: Math.abs(start.scaleY) },
      // It grows with the pointer's distance from the anchor, the same both ways.
      fit: (box, { mod }, { client }) => {
        const ratio = Math.max(
          leastRatio,
          Math.hypot(client.x - origin.left, client.y - origin.top) / startDistance,
        );
        const grow = (from: number) => {
          const by = from * (ratio - 1);
          const scaled = mod ? from + Math.round(by * 10) / 10 : from + by;
          return Math.max(from * leastRatio, fine(Math.abs(scaled)));
        };
        return { ...box, w: grow(Math.abs(start.scaleX)), h: grow(Math.abs(start.scaleY)) };
      },
      onStep: ({ box }) => {
        next.scaleX = Math.sign(start.scaleX || 1) * box.w;
        next.scaleY = Math.sign(start.scaleY || 1) * box.h;
        styles((style) => setScale(style, next.scaleX, next.scaleY));
      },
      onResize: () => changeProps(node.id, { scaleX: next.scaleX, scaleY: next.scaleY }),
      onEnd,
      say: (box) => `Scaled ${said} to ${tidy(box.w)} by ${tidy(box.h)}`,
    });
  }

  // Along the node's own axes; its anchor stays put, so a centered node grows on both sides.
  const wide = gesture !== "height";
  const tall = gesture !== "width";
  const down = gesture === "size" ? sideY : side;
  const handle = `${tall ? (down > 0 ? "s" : "n") : ""}${wide ? (side > 0 ? "e" : "w") : ""}`;
  const scaled = { x: Math.abs(start.scaleX) || 1, y: Math.abs(start.scaleY) || 1 };
  sceneDrags.resize(press, handle as Handle, {
    box: {
      x: -start.width * pivot.x,
      y: -start.height * pivot.y,
      w: start.width,
      h: start.height,
    },
    pivot: () => pivot,
    toLocal: (dx, dy) => {
      const local = toLocal(dx, dy);
      return {
        x: (local.x * Math.cos(turn) + local.y * Math.sin(turn)) / scaled.x,
        y: (-local.x * Math.sin(turn) + local.y * Math.cos(turn)) / scaled.y,
      };
    },
    fit: (box, held) => {
      const size = (from: number, to: number, scale: number) => {
        const by = to - from;
        const sized = held.mod || held.alt || toGrid ? snap(from, by, held) : fine(from + by);
        return Math.max(Math.min(from, GIZMO_MIN / (scale * onScreen)), sized);
      };
      const w = wide ? size(start.width, box.w, scaled.x) : start.width;
      const h = tall ? size(start.height, box.h, scaled.y) : start.height;
      return { x: -w * pivot.x, y: -h * pivot.y, w, h };
    },
    onStep: ({ box }) => {
      next.width = box.w;
      next.height = box.h;
      if (body && wide) body.style.width = `${box.w}px`;
      if (body && tall) body.style.height = `${box.h}px`;
    },
    onResize: () =>
      changeProps(node.id, {
        ...(wide && { width: next.width }),
        ...(tall && { height: next.height }),
      }),
    onEnd,
    say: (box) => `${said} is ${box.w} by ${box.h}`,
  });
}
