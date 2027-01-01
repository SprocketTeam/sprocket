import * as Blockly from "blockly/core";

import { kept } from "../hot.ts";
import { internals, patchMethod } from "./patch.ts";

// Blockly snaps to whichever connection is nearest the dragged block's own connection point (a
// reporter's left edge, a stack's top-left), so a wide reporter grabbed in the middle only ever
// finds the first input. This picks the input or gap under the pointer first and falls back to
// Blockly's nearest.

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Point {
  x: number;
  y: number;
}

export function contains(box: Box, { x, y }: Point) {
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
}

/** The smallest box under the point, so the innermost input wins. */
export function pickSlot(boxes: Box[], point: Point) {
  let best = -1;
  let bestArea = Infinity;
  boxes.forEach((box, i) => {
    const area = (box.right - box.left) * (box.bottom - box.top);
    if (contains(box, point) && area < bestArea) {
      best = i;
      bestArea = area;
    }
  });
  return best;
}

/** A place a stack block can go: a horizontal line from `left` to `right` at `y`. */
export interface Gap {
  left: number;
  right: number;
  y: number;
  /** Breaks ties at the same distance; lower wins. */
  rank: number;
}

export function gapDistance(gap: Gap, { x, y }: Point) {
  const dx = x < gap.left ? gap.left - x : x > gap.right ? x - gap.right : 0;
  return Math.hypot(dx, y - gap.y);
}

/** The gap nearest the point within the radius. */
export function pickGap(gaps: Gap[], point: Point, radius: number) {
  let best = -1;
  let bestDistance = Infinity;
  gaps.forEach((gap, i) => {
    const distance = gapDistance(gap, point);
    if (distance > radius) return;
    if (
      distance < bestDistance ||
      (distance === bestDistance && best >= 0 && gap.rank < gaps[best]!.rank)
    ) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
}

const { INPUT_VALUE, NEXT_STATEMENT, PREVIOUS_STATEMENT } = Blockly.ConnectionType;

interface Candidate {
  local: Blockly.RenderedConnection;
  neighbour: Blockly.RenderedConnection;
  distance: number;
  underPointer?: boolean;
}

// The drag strategy's protected and private members, which Blockly's types hide.
type Strategy = {
  block: Blockly.BlockSvg;
  workspace: Blockly.WorkspaceSvg;
  connectionCandidate: Candidate | null;
  getSearchRadius(this: Strategy): number;
};

const pointers = kept(import.meta.hot, "pointers", () => new WeakMap<Strategy, Point | null>());
const targets = kept(import.meta.hot, "targets", () => new WeakMap<Strategy, Blockly.BlockSvg[]>());

// Blockly only snaps to connections in its database; blocks carried along by a multi-select
// drag are taken out of it.
function tracked(connection: Blockly.RenderedConnection) {
  return internals<{ trackedState: number }>(connection).trackedState === 1;
}

function firstStatement(block: Blockly.Block) {
  for (const input of block.inputList)
    if (input.connection?.type === NEXT_STATEMENT)
      return input.connection as Blockly.RenderedConnection;
  return null;
}

function ownBox(block: Blockly.BlockSvg): Box {
  return block.getBoundingRectangleWithoutChildren();
}

function slotBox(connection: Blockly.RenderedConnection): Box {
  const target = connection.targetBlock() as Blockly.BlockSvg | null;
  if (target) return target.getBoundingRectangle();
  const constants = connection.getSourceBlock().workspace.getRenderer().getConstants();
  const width = constants.EMPTY_INLINE_INPUT_PADDING;
  const left = connection.getSourceBlock().RTL ? connection.x - width : connection.x;
  return {
    left,
    right: left + width,
    top: connection.y,
    bottom: connection.y + constants.EMPTY_INLINE_INPUT_HEIGHT,
  };
}

function lineFor(connection: Blockly.RenderedConnection, rank: number): Gap {
  const box = ownBox(connection.getSourceBlock());
  const margin = Blockly.config.snapRadius / 2;
  return {
    left: Math.min(connection.x, box.left) - margin,
    right: Math.max(connection.x, box.right) + margin,
    y: connection.y,
    rank,
  };
}

function underPointer(strategy: Strategy, delta: Blockly.utils.Coordinate): Candidate | null {
  const screen = pointers.get(strategy);
  if (!screen) return null;
  const { block, workspace } = strategy;
  const point = Blockly.utils.svgMath.screenToWsCoordinates(
    workspace,
    new Blockly.utils.Coordinate(screen.x, screen.y),
  );

  // While an insertion marker shows the spot, the pointer anywhere over it keeps that spot, so
  // the blocks it pushes aside don't flip the choice back and forth.
  const current = strategy.connectionCandidate;
  const marker = current?.neighbour.targetBlock() as Blockly.BlockSvg | null | undefined;
  if (current?.underPointer && marker?.isInsertionMarker() && contains(ownBox(marker), point))
    return current;

  let blocks = targets.get(strategy);
  if (!blocks) {
    blocks = workspace
      .getAllBlocks(false)
      .filter((b) => b.getRootBlock() !== block && !b.isInsertionMarker());
    targets.set(strategy, blocks);
  }

  const checker = workspace.connectionChecker;
  const fits = (local: Blockly.RenderedConnection, neighbour: Blockly.RenderedConnection) =>
    tracked(neighbour) &&
    !neighbour.getSourceBlock().isDeadOrDying() &&
    !neighbour.getSourceBlock().isInsertionMarker() &&
    checker.canConnect(local, neighbour, true, Infinity);

  const output = block.outputConnection;
  const previous = block.previousConnection;
  const mouth = firstStatement(block);
  const lastNext = block.lastConnectionInStack(true);
  const pairs: { local: Blockly.RenderedConnection; neighbour: Blockly.RenderedConnection }[] = [];
  const slots: Box[] = [];
  const gaps: Gap[] = [];
  for (const target of blocks) {
    if (target.isDeadOrDying()) continue;
    for (const neighbour of target.getConnections_(false)) {
      if (output && neighbour.type === INPUT_VALUE && fits(output, neighbour)) {
        pairs.push({ local: output, neighbour });
        slots.push(slotBox(neighbour));
      }
      if (output) continue;
      if (previous && neighbour.type === NEXT_STATEMENT && fits(previous, neighbour)) {
        pairs.push({ local: previous, neighbour });
        gaps.push(lineFor(neighbour, 0));
      }
      if (neighbour.type !== PREVIOUS_STATEMENT) continue;
      if (mouth && fits(mouth, neighbour)) {
        pairs.push({ local: mouth, neighbour });
        gaps.push(lineFor(neighbour, 1));
      } else if (lastNext && fits(lastNext, neighbour)) {
        pairs.push({ local: lastNext, neighbour });
        gaps.push(lineFor(neighbour, 2));
      }
    }
  }
  const index = output ? pickSlot(slots, point) : pickGap(gaps, point, strategy.getSearchRadius());
  const pair = pairs[index];
  if (!pair) return null;
  const from = Blockly.utils.Coordinate.sum(
    new Blockly.utils.Coordinate(pair.local.x, pair.local.y),
    delta,
  );
  const distance = Blockly.utils.Coordinate.distance(
    from,
    new Blockly.utils.Coordinate(pair.neighbour.x, pair.neighbour.y),
  );
  return { ...pair, distance, underPointer: true };
}

const state = kept(import.meta.hot, "state", () => ({ installed: false }));

export function installTargeting() {
  if (state.installed) return;
  state.installed = true;
  patchAll();
}

function patchAll() {
  const proto = Blockly.dragging.BlockDragStrategy.prototype;
  patchMethod<Strategy, [PointerEvent | KeyboardEvent | undefined], Blockly.IDraggable>(
    "targeting",
    proto,
    "startDrag",
    (startDrag) =>
      function (e) {
        targets.delete(this);
        pointers.delete(this);
        return startDrag.call(this, e);
      },
  );
  patchMethod<Strategy, [Blockly.utils.Coordinate, (PointerEvent | KeyboardEvent)?], void>(
    "targeting",
    proto,
    "drag",
    (drag) =>
      function (at, e) {
        pointers.set(this, e instanceof PointerEvent ? { x: e.clientX, y: e.clientY } : null);
        drag.call(this, at, e);
      },
  );
  patchMethod<Strategy, [Blockly.utils.Coordinate], Candidate | null>(
    "targeting",
    proto,
    "getConnectionCandidate",
    (getConnectionCandidate) =>
      function (delta) {
        return underPointer(this, delta) ?? getConnectionCandidate.call(this, delta);
      },
  );
  patchMethod<Strategy, [Candidate, Blockly.utils.Coordinate, Candidate], boolean>(
    "targeting",
    proto,
    "currCandidateIsBetter",
    (currCandidateIsBetter) =>
      function (current, delta, next) {
        if (next.underPointer) return false;
        return currCandidateIsBetter.call(this, current, delta, next);
      },
  );
}

if (import.meta.hot) {
  import.meta.hot.accept();
  if (state.installed) patchAll();
}
