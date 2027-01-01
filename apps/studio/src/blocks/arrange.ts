import * as Blockly from "blockly/core";
import { createRequest } from "../extensions/requests.ts";
import { kept } from "../hot.ts";

export interface Box {
  width: number;
  height: number;
  section: number;
}

export interface Spacing {
  column: number;
  row: number;
}

const SPACING: Spacing = { column: 64, row: 40 };
const MAX_HEIGHTS = 96;

export function packColumns(boxes: Box[], aspect: number, spacing = SPACING) {
  const n = boxes.length;
  if (n === 0) return [];
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1.6;

  const limits = new Set<number>();
  const tallest = Math.max(...boxes.map((b) => b.height));
  for (let i = 0; i < n; i++) {
    let height = -spacing.row;
    for (let j = i; j < n && boxes[j]!.section === boxes[i]!.section; j++) {
      height += boxes[j]!.height + spacing.row;
      if (height >= tallest) limits.add(height);
    }
  }
  const sorted = [...limits].sort((a, b) => a - b);
  const step = Math.max(1, sorted.length / MAX_HEIGHTS);
  const candidates = new Set<number>();
  for (let k = 0; k < sorted.length; k += step) candidates.add(sorted[Math.floor(k)]!);
  candidates.add(sorted.at(-1)!);

  let best: { starts: number[]; score: number; area: number } | undefined;
  for (const limit of candidates) {
    const starts = split(boxes, limit, spacing);
    const { width, height } = measure(boxes, starts, spacing);
    const score = Math.max(width / ratio, height);
    const area = width * height;
    if (!best || score < best.score - 0.5 || (score <= best.score + 0.5 && area < best.area))
      best = { starts, score, area };
  }
  return place(boxes, best!.starts, spacing);
}

function split(boxes: Box[], limit: number, spacing: Spacing) {
  const n = boxes.length;
  const cost = Array<number>(n + 1).fill(Infinity);
  const from = Array<number>(n + 1).fill(0);
  cost[0] = 0;
  for (let end = 1; end <= n; end++) {
    const section = boxes[end - 1]!.section;
    let width = 0;
    let height = -spacing.row;
    for (let start = end - 1; start >= 0; start--) {
      const box = boxes[start]!;
      if (box.section !== section) break;
      height += box.height + spacing.row;
      if (height > limit && start < end - 1) break;
      width = Math.max(width, box.width);
      const total = cost[start]! + width + spacing.column;
      if (total < cost[end]!) {
        cost[end] = total;
        from[end] = start;
      }
    }
  }
  const starts: number[] = [];
  for (let end = n; end > 0; end = from[end]!) starts.unshift(from[end]!);
  return starts;
}

function columns(boxes: Box[], starts: number[]) {
  return starts.map((start, i) => boxes.slice(start, starts[i + 1] ?? boxes.length));
}

function measure(boxes: Box[], starts: number[], spacing: Spacing) {
  let width = -spacing.column;
  let height = 0;
  for (const column of columns(boxes, starts)) {
    width += Math.max(...column.map((b) => b.width)) + spacing.column;
    height = Math.max(
      height,
      column.reduce((sum, b) => sum + b.height, 0) + spacing.row * (column.length - 1),
    );
  }
  return { width, height };
}

function place(boxes: Box[], starts: number[], spacing: Spacing) {
  const at: { x: number; y: number }[] = [];
  let x = 0;
  for (const column of columns(boxes, starts)) {
    let y = 0;
    for (const box of column) {
      at.push({ x, y });
      y += box.height + spacing.row;
    }
    x += Math.max(...column.map((b) => b.width)) + spacing.column;
  }
  return at;
}

type Key = [section: number, ...rest: (string | number)[]];

function keyOf(block: Blockly.BlockSvg): Key {
  const field = (name: string) => String(block.getFieldValue(name) ?? "").toLowerCase();
  if (block.type === "sp_when_started") return [0, 0];
  if (block.type === "sp_when_signal" || block.type === "sp_when_copy_signal")
    return [0, 1, field("NODE"), field("SIGNAL")];
  if (block.type === "sp_function") return [1, field("NAME")];
  if (!block.previousConnection && !block.outputConnection) return [0, 2, block.type];
  return [2, block.outputConnection ? 1 : 0];
}

function compare(a: Key, b: Key) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? "";
    const y = b[i] ?? "";
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return x - y;
    return String(x).localeCompare(String(y));
  }
  return 0;
}

export interface Placed {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function tidyColumns(boxes: Placed[], spacing = SPACING) {
  const byLeft = boxes
    .map((_, i) => i)
    .sort((a, b) => boxes[a]!.left - boxes[b]!.left || boxes[a]!.top - boxes[b]!.top);
  const columns: { left: number; narrowest: number; members: number[] }[] = [];
  for (const i of byLeft) {
    const box = boxes[i]!;
    const column = columns.at(-1);
    if (column && box.left < column.left + column.narrowest / 2) {
      column.members.push(i);
      column.narrowest = Math.min(column.narrowest, box.width);
    } else columns.push({ left: box.left, narrowest: box.width, members: [i] });
  }
  const at: { x: number; y: number }[] = Array.from({ length: boxes.length });
  let x = 0;
  for (const { members } of columns) {
    members.sort((a, b) => boxes[a]!.top - boxes[b]!.top || boxes[a]!.left - boxes[b]!.left);
    let y = 0;
    let widest = 0;
    for (const i of members) {
      at[i] = { x, y };
      y += boxes[i]!.height + spacing.row;
      widest = Math.max(widest, boxes[i]!.width);
    }
    x += widest + spacing.column;
  }
  return at;
}

function topBlocks(workspace: Blockly.WorkspaceSvg) {
  return workspace
    .getTopBlocks(false)
    .filter((b) => b.isMovable())
    .map((block) => ({ block, rect: block.getBoundingRectangle() }));
}

// Laid out from where the blocks already start, so cleaning up never moves the canvas.
function moveAll(
  workspace: Blockly.WorkspaceSvg,
  blocks: { block: Blockly.BlockSvg; rect: Blockly.utils.Rect }[],
  at: { x: number; y: number }[],
) {
  const left = Math.min(...blocks.map(({ rect }) => rect.left));
  const top = Math.min(...blocks.map(({ rect }) => rect.top));
  const group = Blockly.Events.getGroup();
  if (!group) Blockly.Events.setGroup(true);
  const scroll = { x: workspace.scrollX, y: workspace.scrollY };
  workspace.setResizesEnabled(false);
  blocks.forEach(({ block, rect }, i) => {
    block.moveBy(left + at[i]!.x - rect.left, top + at[i]!.y - rect.top, ["cleanup"]);
  });
  workspace.setResizesEnabled(true);
  if (!workspace.isFlyout) workspace.scroll(scroll.x, scroll.y);
  if (!group) Blockly.Events.setGroup(false);
}

export function tidy(workspace: Blockly.WorkspaceSvg) {
  const blocks = topBlocks(workspace);
  if (blocks.length === 0) return;
  const at = tidyColumns(
    blocks.map(({ rect }) => ({
      left: rect.left,
      top: rect.top,
      width: rect.getWidth(),
      height: rect.getHeight(),
    })),
  );
  moveAll(workspace, blocks, at);
}

export function arrange(workspace: Blockly.WorkspaceSvg) {
  const blocks = topBlocks(workspace)
    .map((b) => ({ ...b, key: keyOf(b.block) }))
    // Ties keep column-major order, so a second clean up changes nothing.
    .sort((a, b) => compare(a.key, b.key) || a.rect.left - b.rect.left || a.rect.top - b.rect.top);
  if (blocks.length === 0) return;
  const view = workspace.getMetricsManager().getViewMetrics(true);
  const at = packColumns(
    blocks.map(({ key, rect }) => ({
      width: rect.getWidth(),
      height: rect.getHeight(),
      section: key[0],
    })),
    view.width / view.height,
  );
  moveAll(workspace, blocks, at);
}

const installed = kept(import.meta.hot, "installed", () => ({ done: false }));

export function installArrange() {
  installed.done = true;
  Blockly.WorkspaceSvg.prototype.cleanUp = function (this: Blockly.WorkspaceSvg) {
    tidy(this);
  };
}

// Run again by a hot update, so Clean Up uses the new code.
if (installed.done) installArrange();

export interface Unused {
  workspace: Blockly.WorkspaceSvg;
  hats: Blockly.BlockSvg[];
  reporters: Blockly.BlockSvg[];
}

/** Asks before Clean Up Blocks++ deletes blocks that do nothing. */
export const unusedRequest = kept(import.meta.hot, "unusedRequest", () =>
  createRequest<Unused | null>(null),
);

const isEmptyHat = (block: Blockly.BlockSvg) =>
  !block.previousConnection &&
  !block.outputConnection &&
  !block.getNextBlock() &&
  block.getChildren(false).every((c) => c.isShadow());

function smartCleanUp(workspace: Blockly.WorkspaceSvg) {
  const top = workspace.getTopBlocks(false).filter((b) => b.isDeletable());
  const hats = top.filter(isEmptyHat);
  const reporters = top.filter((b) => b.outputConnection);
  if (hats.length || reporters.length) unusedRequest.set({ workspace, hats, reporters });
  else arrange(workspace);
}

// One undo step takes back the deletes and the clean up together.
export function finishCleanUp({ workspace, hats, reporters }: Unused, remove: boolean) {
  Blockly.Events.setGroup(true);
  if (remove)
    for (const block of [...hats, ...reporters]) if (!block.isDisposed()) block.dispose(false);
  arrange(workspace);
  Blockly.Events.setGroup(false);
}

export function offerSmartCleanUp(workspace: Blockly.WorkspaceSvg) {
  workspace.configureContextMenu = (options) => {
    const clean = options.find((o) => "id" in o && o.id === "cleanWorkspace");
    if (clean)
      Object.assign(clean, {
        alt: { text: "Clean Up Blocks++", callback: () => smartCleanUp(workspace) },
      });
  };
}
