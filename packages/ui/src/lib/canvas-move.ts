import { createMove, type MoveDraft, type MovePoint } from "@ui-sdk/core";
import {
  createHost,
  letGo,
  watchPress,
  type Drag,
  type DragEnd,
  type Held,
} from "./canvas-host.ts";

export interface MoveStep {
  dx: number;
  dy: number;
  /** Set while Shift keeps the move on one axis. */
  axis: "x" | "y" | null;
}

export interface MoveOptions<Shown> {
  /** Your units for a point on screen, like a view's `toCanvas`. */
  toCanvas?: (clientX: number, clientY: number) => MovePoint;
  /** Shift is for `land` to read, and doesn't keep the move on one axis. */
  freeAxis?: boolean;
  /** Changes how far a drag goes, to put it on a grid or beside something, and what to show for it. */
  land?: (step: MoveStep, held: Held, at: { x: number; y: number }) => Landed<Shown>;
  onStep: (landed: Landed<Shown>) => void;
  /** The drop, or a key. */
  onMove: (landed: Landed<Shown>, reason: "drag" | "key") => void;
  onEnd?: (end: DragEnd) => void;
  /** What screen readers hear once it's moved. */
  say?: (dx: number, dy: number) => string;
}

export type Landed<Shown> = { dx: number; dy: number } & Shown;

/** Shift keeps a move on whichever axis it has gone further along. */
export const keepAxis = (dx: number, dy: number, shift: boolean): MoveStep => {
  if (!shift) return { dx, dy, axis: null };
  return Math.abs(dx) >= Math.abs(dy) ? { dx, dy: 0, axis: "x" } : { dx: 0, dy, axis: "y" };
};

type State = { places: Record<string, MovePoint>; moving: MoveDraft | null };

const IT = "it";
// `createMove` rounds a drop to its step, but what landed is already where it goes.
const EXACT = 1e-9;

/**
 * `createMove` for a whole selection, whatever its items are: it says how far they went, and the
 * caller places them. Shift keeps one axis, and holding or letting go of a key counts as a move.
 */
function moving<Shown>(options: MoveOptions<Shown>, watched?: ReturnType<typeof watchPress>) {
  let last: Landed<Shown> | null = null;
  const toCanvas = options.toCanvas ?? ((x: number, y: number) => ({ x, y }));
  const start = watched && toCanvas(watched.at().x, watched.at().y);
  // Measured from the canvas, so it's right when the view pans or zooms under the pointer.
  const landing = () => {
    const at = watched!.at();
    const to = toCanvas(at.x, at.y);
    const held = watched!.held();
    const step = keepAxis(to.x - start!.x, to.y - start!.y, held.shift && !options.freeAxis);
    return (last =
      options.land?.(step, held, at) ?? ({ dx: step.dx, dy: step.dy } as Landed<Shown>));
  };
  const host = createHost<State>({ places: { [IT]: { x: 0, y: 0 } }, moving: null });
  const move = createMove(host.context, {
    key: "places",
    draft: "moving",
    step: () => EXACT,
    snap: landing,
    onDraftChange: (draft, { event }) => {
      if (draft) {
        watched!.begin();
        if (last) options.onStep(last);
        return;
      }
      const dropped = letGo(event) && !!last && !!(last.dx || last.dy);
      watched!.finish({ canceled: !dropped, moved: true });
    },
    set: ({ [IT]: at }, { reason }) => {
      last = reason === "drag" ? last! : ({ dx: at!.x, dy: at!.y } as Landed<Shown>);
      options.onMove(last, reason === "drag" ? "drag" : "key");
      return !!options.say;
    },
    message: () => options.say?.(last?.dx ?? 0, last?.dy ?? 0) ?? "",
  });
  return {
    host,
    move,
    /** Lands again with the keys as they are now. */
    again: () => {
      const draft = host.get().moving;
      if (!draft || !last) return;
      const { dx, dy } = landing();
      host.set({ moving: { ...draft, dx, dy } });
      options.onStep(last);
    },
  };
}

/** Moves things with the pointer from this press on. Escape puts them back. */
export function startMove<Shown>(
  down: PointerEvent,
  el: HTMLElement,
  options: MoveOptions<Shown>,
): Drag {
  const watched = watchPress(down, {
    onHeld: () => it.again(),
    onEnd: (end) => options.onEnd?.(end),
  });
  const it = moving(options, watched);
  it.move.pointerdown(down, IT, el);
  return {
    cancel: () => {
      it.host.release();
      watched.finish({ canceled: true, moved: false });
    },
  };
}

/** Moves things by a step from the keyboard, as a drag that far would. */
export const stepMove = (
  dx: number,
  dy: number,
  options: Pick<MoveOptions<unknown>, "onMove" | "say">,
) => moving({ ...options, onStep: () => {} }).move.moveBy([IT], dx, dy, { reason: "move-key" });
