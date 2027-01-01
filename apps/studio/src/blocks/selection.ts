import * as Blockly from "blockly/core";
import { kept } from "../hot.ts";
import { internals, patchContextMenu, patchMethod, type MenuOption } from "./patch.ts";
import { dragsAsNew, isBlocklyMenuOpen, onDrag } from "@sprocket/ui/blockly";
import { BACKPACK_ID, blocksHost } from "./host.ts";
import { disableLabel, toggleDisabled } from "./disable.ts";
import { getSetting } from "../settings.ts";

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

// Shift or Command/Ctrl, unless that key is the one chosen to open the block menu.
export function multiSelectPressed(e: MouseEvent) {
  const menu = blocksHost.clickMenuKey?.();
  if (e.shiftKey && menu !== "shift") return true;
  return (IS_MAC ? e.metaKey : e.ctrlKey) && menu !== "mod";
}

const selections = kept(
  import.meta.hot,
  "selections",
  () => new WeakMap<Blockly.WorkspaceSvg, Set<Blockly.BlockSvg>>(),
);
// Installed once; a hot update patches and registers again in place.
const ready = kept(import.meta.hot, "ready", () => ({
  press: false,
  menu: false,
  shortcuts: false,
  focus: false,
}));
// Canvases whose selection outlived focus: it went to a menu, a panel, or another canvas.
const keeping = kept(import.meta.hot, "keeping", () => new WeakSet<Blockly.WorkspaceSvg>());

// Taken out of a selection one by one, so deleting the rest leaves them on the canvas.
const spared = kept(import.meta.hot, "spared", () => new WeakSet<Blockly.Block>());

function selectionOf(workspace: Blockly.WorkspaceSvg) {
  let set = selections.get(workspace);
  if (!set) selections.set(workspace, (set = new Set()));
  return set;
}

function live(workspace: Blockly.WorkspaceSvg) {
  const set = selectionOf(workspace);
  for (const block of set) if (block.isDeadOrDying()) set.delete(block);
  return set;
}

function paint(workspace: Blockly.WorkspaceSvg) {
  for (const block of live(workspace)) block.addSelect();
}

function selectable(block: unknown): block is Blockly.BlockSvg {
  return block instanceof Blockly.BlockSvg && !block.isShadow() && !block.isInFlyout;
}

export function clearSelection(workspace: Blockly.WorkspaceSvg) {
  const set = live(workspace);
  const focused = Blockly.common.getSelected();
  const [first] = set;
  for (const block of set) if (block !== focused) block.removeSelect();
  if (set.size) for (const block of workspace.getAllBlocks(false)) spared.delete(block);
  set.clear();
  // Blockly already said this was over when focus left; now it is.
  if (!keeping.delete(workspace) || !first || focused) return;
  Blockly.Events.fire(new Blockly.Events.Selected(first.id, null, workspace.id));
}

/** Whether a canvas without focus still has its selection. */
export const keepsSelection = (workspace: Blockly.WorkspaceSvg) =>
  keeping.has(workspace) && live(workspace).size > 0;

function keep(block: Blockly.BlockSvg) {
  const { workspace } = block;
  const set = live(workspace);
  if (!set.has(block)) {
    for (const other of set) other.removeSelect();
    set.clear();
    set.add(block);
  }
  keeping.add(workspace);
}

function deselect(workspace: Blockly.WorkspaceSvg) {
  const canvas = workspace.getWorkspaceFocusTarget();
  if (canvas && Blockly.common.getSelected()) Blockly.getFocusManager().focusNode(canvas);
  clearSelection(workspace);
}

/** Selects blocks without taking focus, for a canvas that made its blocks again. */
export function restoreSelection(workspace: Blockly.WorkspaceSvg, ids: string[]) {
  const blocks = ids.flatMap((id) => {
    const block = workspace.getBlockById(id);
    return block && selectable(block) ? [block] : [];
  });
  if (!blocks.length) return;
  selectOnly(workspace, blocks);
  keeping.add(workspace);
}

const press = kept(import.meta.hot, "press", () => ({ at: null as Node | null }));

const pressing = (workspace: Blockly.WorkspaceSvg) =>
  !!press.at && workspace.getInjectionDiv().contains(press.at);

const isCanvas = (node: unknown, workspace: Blockly.WorkspaceSvg) =>
  node === workspace || node === workspace.getWorkspaceFocusTarget();

/** The block to give focus back to, unless a press on the canvas is what moved it there. */
export function blockToRestore(
  workspace: Blockly.WorkspaceSvg,
  previous: Blockly.IFocusableNode | null,
) {
  if (pressing(workspace) || !keepsSelection(workspace)) return null;
  const set = live(workspace);
  return set.has(previous as Blockly.BlockSvg) ? previous : ([...set].at(-1) ?? null);
}

// Blockly deselects a block as soon as focus leaves it, even for a menu whose command is for it.
export function installKeptSelection() {
  if (ready.focus) return;
  ready.focus = true;
  const release = () => (press.at = null);
  document.addEventListener("pointerdown", (e) => (press.at = e.target as Node), true);
  document.addEventListener("pointerup", release, true);
  document.addEventListener("pointercancel", release, true);
  patchFocus();
}

function patchFocus() {
  const manager = Object.getPrototypeOf(Blockly.getFocusManager()) as object;
  type Node = Blockly.IFocusableNode;
  type Tree = Blockly.IFocusableTree | null;
  patchMethod<Blockly.FocusManager, [Node, Tree], void>(
    "selection",
    manager,
    "passivelyFocusNode",
    (original) =>
      function (node, next) {
        const leaves = selectable(node) && !node.isDeadOrDying() && next !== node.workspace;
        if (leaves) keep(node);
        original.call(this, node, next);
        if (leaves) paint(node.workspace);
      },
  );
  patchMethod<Blockly.FocusManager, [Node], void>(
    "selection",
    manager,
    "focusNode",
    (original) =>
      function (node) {
        const from = this.getFocusedNode();
        // A press on the canvas may be the start of a pan; only a click there deselects.
        const pans =
          selectable(from) &&
          !from.isDeadOrDying() &&
          isCanvas(node, from.workspace) &&
          pressing(from.workspace);
        if (pans) keep(from);
        original.call(this, node);
        if (pans) paint(from.workspace);
      },
  );
  patchMethod<Blockly.FocusManager, [Node, Tree], void>(
    "selection",
    manager,
    "activelyFocusNode",
    (original) =>
      function (node, previous) {
        original.call(this, node, previous);
        const workspace = node.getFocusableTree();
        if (!(workspace instanceof Blockly.WorkspaceSvg) || !keeping.has(workspace)) return;
        if (isCanvas(node, workspace)) return paint(workspace);
        const set = live(workspace);
        if (!set.has(node as Blockly.BlockSvg)) return clearSelection(workspace);
        // Focus speaks for a single block again.
        keeping.delete(workspace);
        if (set.size === 1) set.clear();
        else paint(workspace);
      },
  );
}

export function toggleSelected(block: Blockly.BlockSvg) {
  const workspace = block.workspace;
  const set = live(workspace);
  const focused = Blockly.common.getSelected();
  if (set.size === 0 && selectable(focused) && focused !== block) set.add(focused);
  if (set.has(block)) {
    set.delete(block);
    if (set.size) spared.add(block);
    block.removeSelect();
    const [other] = set;
    if (block === focused) {
      if (other) Blockly.getFocusManager().focusNode(other);
      else return deselect(workspace);
    } else if (!focused) {
      if (!other) keeping.delete(workspace);
      Blockly.Events.fire(new Blockly.Events.Selected(block.id, other?.id ?? null, workspace.id));
    }
  } else {
    set.add(block);
    spared.delete(block);
  }
  paint(workspace);
}

/** Whether the selection is this module's to act on, rather than Blockly's one focused block. */
function owns(workspace: Blockly.WorkspaceSvg) {
  const { size } = live(workspace);
  return size > 1 || (size === 1 && !Blockly.common.getSelected());
}

/** What an action on the selection covers: the picked blocks, or the one with focus. */
export function selectedBlocks(workspace: Blockly.WorkspaceSvg): Blockly.BlockSvg[] {
  const set = live(workspace);
  if (set.size) return [...set];
  const focused = Blockly.common.getSelected();
  return selectable(focused) && focused.workspace === workspace ? [focused] : [];
}

function roots(set: Set<Blockly.BlockSvg>) {
  return [...set].filter((block) => {
    for (let up = block.getParent(); up; up = up.getParent())
      if (set.has(up as Blockly.BlockSvg)) return false;
    return true;
  });
}

function selectOnly(workspace: Blockly.WorkspaceSvg, blocks: Blockly.BlockSvg[]) {
  clearSelection(workspace);
  const set = selectionOf(workspace);
  for (const block of blocks) set.add(block);
  paint(workspace);
}

// A selected block comes along with a selected parent: inside it, or right below it in the stack.
function copyRoots(set: Set<Blockly.BlockSvg>) {
  return [...set].filter((block) => {
    let child: Blockly.Block = block;
    for (let up = block.getParent(); up; child = up, up = up.getParent())
      if (set.has(up as Blockly.BlockSvg) && (up.getNextBlock() !== child || child === block))
        return false;
    return true;
  });
}

function stateOf(block: Blockly.BlockSvg, set: Set<Blockly.BlockSvg>) {
  const state = Blockly.serialization.blocks.save(block, { addNextBlocks: false })!;
  const next = block.getNextBlock();
  if (next && set.has(next)) state.next = { block: stateOf(next, set) };
  return state;
}

/** "Delete Block" or "Delete 3 Blocks", counting real blocks only: Blockly 13 counts empty slots too. */
export function deleteLabel(count: number) {
  return count === 1 ? "Delete Block" : `Delete ${count} Blocks`;
}

// Like Blockly's own list, but slots and menus that belong to a block aren't blocks of their own.
export function deletableBlocks(workspace: Blockly.Workspace) {
  const found: Blockly.Block[] = [];
  const visit = (block: Blockly.Block) => {
    if (block.isDeletable()) found.push(...block.getDescendants(false));
    else for (const child of block.getChildren(false)) visit(child);
  };
  for (const block of workspace.getTopBlocks(true)) visit(block);
  return found;
}

export const realBlockCount = (blocks: Blockly.Block[]) =>
  blocks.filter((b) => !b.isShadow()).length;

/** With nothing selected, "Delete Block" wouldn't say which, so one block is still "All". */
export function deleteAllLabel(count: number) {
  return count === 1 ? "Delete All Blocks" : `Delete ${count} Blocks`;
}

/** A field or block that hands out a new block when dragged, as Scratch's argument reporters do. */
export interface PullsOut {
  pullOut(at?: Blockly.utils.Coordinate): Blockly.BlockSvg | null;
}

export const pullsOut = (node: unknown): node is (Blockly.Field | Blockly.BlockSvg) & PullsOut =>
  (node instanceof Blockly.Field || node instanceof Blockly.BlockSvg) &&
  typeof (node as Partial<PullsOut>).pullOut === "function";

const canPull = (node: unknown): node is (Blockly.Field | Blockly.BlockSvg) & PullsOut =>
  pullsOut(node) && (node instanceof Blockly.Field ? node.isClickable() : node.isEditable());

// Pressing a dropdown opens it without selecting its block; Shift-click (handled before Blockly) still selects.
export function installDropdownPress() {
  if (ready.press) return;
  ready.press = true;
  patchPress();
}

type GestureInternals = {
  startField: Blockly.Field | null;
  startBlock: Blockly.BlockSvg | null;
  flyout: unknown;
  targetBlock: Blockly.BlockSvg | null;
  dragger: unknown;
  mouseDownXY: Blockly.utils.Coordinate;
};

const opensMenu = (field: Blockly.Field | null): field is Blockly.Field =>
  (field instanceof Blockly.FieldDropdown || pullsOut(field)) && field.isClickable();

function patchPress() {
  patchMethod<Blockly.Gesture, [Blockly.BlockSvg], void>(
    "selection",
    Blockly.Gesture.prototype,
    "setTargetBlock",
    (original) =>
      function (block) {
        const gesture = internals<GestureInternals>(this);
        if (!opensMenu(gesture.startField) || gesture.flyout) return original.call(this, block);
        let target: Blockly.BlockSvg = block;
        while (target.isShadow() && target.getParent())
          target = target.getParent() as Blockly.BlockSvg;
        gesture.targetBlock = target;
        target.bringToFront();
        // Off any other block, as a press anywhere else would; the menu hands focus back here.
        deselect(target.workspace);
      },
  );
  // Blockly 13 drags whatever is selected, and a press on a dropdown left nothing selected, so
  // dragging by a dropdown panned the canvas. A chip that pulls out drags its new block instead.
  patchMethod<Blockly.Gesture, [PointerEvent], void>(
    "selection",
    Blockly.Gesture.prototype,
    "updateIsDragging",
    (original) =>
      function (e) {
        const gesture = internals<GestureInternals>(this);
        const field = gesture.startField;
        const target = gesture.targetBlock;
        // A press on a parameter block's edge, off its name, still pulls out a copy.
        const pressed = canPull(gesture.startBlock) ? gesture.startBlock : null;
        if ((!field && !pressed) || gesture.flyout || !target || target.isDeadOrDying())
          return original.call(this, e);
        const source = canPull(field) ? field : pressed;
        const made = source ? pullOutAndFocus(source, gesture.mouseDownXY) : null;
        if (!made && opensMenu(field)) Blockly.getFocusManager().focusNode(target);
        original.call(this, e);
        if (made && !gesture.dragger) Blockly.Events.setGroup(false);
      },
  );
  // Blockly opens the menu of what has focus, and a press on a dropdown doesn't focus its block.
  patchMethod<Blockly.Gesture, [PointerEvent], void>(
    "selection",
    Blockly.Gesture.prototype,
    "handleRightClick",
    (original) =>
      function (e) {
        const { startField, targetBlock } = internals<GestureInternals>(this);
        if (opensMenu(startField) && targetBlock && !targetBlock.isDeadOrDying())
          Blockly.getFocusManager().focusNode(targetBlock);
        original.call(this, e);
      },
  );
  // Blockly marks a gesture as ending before it runs the click or the drop, so a throw in either
  // left it there for good: no more panning, dragging, or saving on that canvas.
  for (const name of ["handleUp", "cancel"])
    patchMethod<Blockly.Gesture, [PointerEvent?], void>(
      "selection",
      Blockly.Gesture.prototype,
      name,
      (original) =>
        function (e) {
          try {
            original.call(this, e);
          } catch (error) {
            console.error(error);
            Blockly.Events.setGroup(false);
            this.dispose();
          }
        },
    );
}

function pullOutAndFocus(field: PullsOut, at?: Blockly.utils.Coordinate) {
  Blockly.Events.setGroup(true);
  const made = field.pullOut(at);
  if (!made) {
    Blockly.Events.setGroup(false);
    return null;
  }
  dragsAsNew(made);
  Blockly.getFocusManager().focusNode(made);
  return made;
}

/** The blocks inside `set` that stay when it's deleted: unselected ones, and values if the setting says so. */
function staying(set: Set<Blockly.BlockSvg>) {
  const values = !getSetting("blocks.deleteValues");
  const stay: Blockly.BlockSvg[] = [];
  const visit = (block: Blockly.BlockSvg) => {
    for (const child of block.getChildren(false)) {
      if (child === block.getNextBlock() || child.isShadow()) continue;
      if (!set.has(child) && (spared.has(child) || (values && child.outputConnection)))
        stay.push(child);
      else visit(child);
    }
  };
  for (const block of set) visit(block);
  return [...new Set(stay)];
}

/** How many blocks deleting `set` takes out. */
export function doomed(set: Set<Blockly.BlockSvg>) {
  const blocks = new Set<Blockly.Block>();
  for (const block of set) {
    blocks.add(block);
    for (const child of block.getChildren(false))
      if (child !== block.getNextBlock())
        for (const inner of child.getDescendants(false)) blocks.add(inner);
  }
  for (const block of staying(set))
    for (const inner of block.outputConnection ? block.getDescendants(false) : [block])
      blocks.delete(inner);
  return [...blocks].filter((b) => !b.isShadow()).length;
}

interface Copied {
  states: Blockly.serialization.blocks.State[];
  pastes: number;
}

const clipboard = kept(import.meta.hot, "clipboard", () => ({ copied: null as Copied | null }));
const OFFSET = 24;

function copySelection(workspace: Blockly.WorkspaceSvg, set = live(workspace)): Copied {
  return {
    pastes: 0,
    states: copyRoots(set).map((block) => {
      const at = block.getRelativeToSurfaceXY();
      return { ...stateOf(block, set), x: at.x, y: at.y };
    }),
  };
}

function place(workspace: Blockly.WorkspaceSvg, { states }: Copied, offset: number) {
  Blockly.Events.setGroup(true);
  const group = Blockly.Events.getGroup();
  try {
    const made = states.map(
      (state) =>
        Blockly.serialization.blocks.append(
          { ...state, x: (state.x ?? 0) + offset + AWAY, y: (state.y ?? 0) + offset },
          workspace,
          { recordUndo: true },
        ) as Blockly.BlockSvg,
    );
    moveClear(workspace, made);
    selectOnly(workspace, made);
    return { made, group };
  } finally {
    Blockly.Events.setGroup(false);
  }
}

// Blocks are made this far off to the side so Blockly's bump, which runs as they render, finds
// nothing near them; moveClear brings them back.
const AWAY = 100_000;

// Like Blockly's own paste: step down and right until nothing would snap together or land on
// another block, so Blockly doesn't bump the pasted blocks or the script they came from.
function moveClear(workspace: Blockly.WorkspaceSvg, made: Blockly.BlockSvg[]) {
  // Their connections need real positions to check against.
  Blockly.renderManagement.triggerQueuedRenders(workspace);
  const ours = new Set<Blockly.Block>(made);
  const spots = workspace
    .getAllBlocks(false)
    .filter((block) => !ours.has(block.getRootBlock()))
    .map((block) => block.getRelativeToSurfaceXY());
  const radius = Blockly.config.snapRadius;
  const shift = new Blockly.utils.Coordinate(-AWAY, 0);
  const clashes = () =>
    made.some((root) => {
      const at = Blockly.utils.Coordinate.sum(root.getRelativeToSurfaceXY(), shift);
      if (spots.some((spot) => Math.abs(spot.x - at.x) <= 1 && Math.abs(spot.y - at.y) <= 1))
        return true;
      return root.getDescendants(false).some((block) =>
        block.getConnections_(false).some((connection) => {
          if (connection.isConnected()) return false;
          const hit = connection.closest(radius, shift).connection;
          return !!hit && !ours.has(hit.getSourceBlock().getRootBlock());
        }),
      );
    });
  for (let tries = 0; tries < 50 && clashes(); tries++)
    shift.translate(workspace.RTL ? -radius : radius, radius * 2);
  for (const root of made) root.moveBy(shift.x, shift.y);
}

const tracking = kept(import.meta.hot, "tracking", () => {
  const at = { pointer: null as { x: number; y: number } | null };
  if (typeof document !== "undefined")
    document.addEventListener(
      "pointermove",
      (e) => {
        at.pointer = { x: e.clientX, y: e.clientY };
      },
      { capture: true, passive: true },
    );
  return at;
});

/** Where the pointer is, if it's over this workspace. */
function pointerOver(workspace: Blockly.WorkspaceSvg) {
  const { pointer } = tracking;
  if (!pointer) return null;
  const box = workspace.getParentSvg().getBoundingClientRect();
  const { x, y } = pointer;
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom ? pointer : null;
}

function screenXY(block: Blockly.BlockSvg) {
  const box = block.getSvgRoot().getBoundingClientRect();
  return { x: block.workspace.RTL ? box.right : box.left, y: box.top };
}

// Like Scratch: the copy rides the pointer, held where the original was grabbed, until a click
// drops it. One stack snaps and can be dropped on the palette to delete; several just move.
// The copy's own event group carries on until the drop, so one undo takes back both.
function follow(made: Blockly.BlockSvg[], grab: { x: number; y: number }, group: string) {
  const [lead] = made;
  const start = tracking.pointer;
  if (!lead || !start) return;
  const workspace = lead.workspace;
  const scale = workspace.scale;
  const leadAt = screenXY(lead);
  const shiftBy = (dx: number, dy: number) => {
    Blockly.Events.setGroup(group);
    for (const root of made) root.moveBy(dx / scale, dy / scale);
    Blockly.Events.setGroup(false);
  };
  shiftBy(start.x - grab.x - leadAt.x, start.y - grab.y - leadAt.y);
  const dragger = made.length === 1 ? new Blockly.dragging.Dragger(lead) : null;
  const begin = new PointerEvent("pointermove", { clientX: start.x, clientY: start.y });
  // The dragger keeps a group that's set, and clears it at the drop.
  if (dragger) Blockly.Events.setGroup(group);
  dragger?.onDragStart(begin);
  let last = start;
  const move = (e: PointerEvent) => {
    if (dragger)
      dragger.onDrag(e, new Blockly.utils.Coordinate(e.clientX - start.x, e.clientY - start.y));
    else shiftBy(e.clientX - last.x, e.clientY - last.y);
    last = { x: e.clientX, y: e.clientY };
  };
  const end = (e: PointerEvent | KeyboardEvent) => {
    if (e instanceof KeyboardEvent && e.key !== "Escape" && e.key !== "Enter") return;
    e.preventDefault();
    e.stopPropagation();
    removeEventListener("pointermove", move, true);
    removeEventListener("pointerdown", end, true);
    removeEventListener("keydown", end, true);
    dragger?.onDragEnd(e);
  };
  addEventListener("pointermove", move, true);
  addEventListener("pointerdown", end, true);
  addEventListener("keydown", end, true);
}

function grabPoint(block: Blockly.BlockSvg, opened?: Event) {
  const at = screenXY(block);
  if (opened instanceof MouseEvent) return { x: opened.clientX - at.x, y: opened.clientY - at.y };
  return { x: 16, y: 16 };
}

function duplicateSelection(
  workspace: Blockly.WorkspaceSvg,
  set = live(workspace),
  opened?: Event,
) {
  const lead = roots(set)[0];
  const grab = lead ? grabPoint(lead, opened) : { x: 16, y: 16 };
  const { made, group } = place(workspace, copySelection(workspace, set), OFFSET);
  if (pointerOver(workspace)) follow(made, grab, group);
}

// Like TurboWarp: a block brings everything stacked below it, so a hat duplicates its whole script.
export function duplicateStack(block: Blockly.BlockSvg, opened?: Event) {
  const state = Blockly.serialization.blocks.save(block, {
    addCoordinates: true,
    addNextBlocks: true,
  })!;
  const at = block.getRelativeToSurfaceXY();
  const grab = grabPoint(block, opened);
  const { made, group } = place(
    block.workspace,
    { pastes: 0, states: [{ ...state, x: at.x, y: at.y }] },
    OFFSET,
  );
  if (pointerOver(block.workspace)) follow(made, grab, group);
}

function duplicatable(workspace: Blockly.WorkspaceSvg) {
  const selected = Blockly.common.getSelected();
  return selected instanceof Blockly.BlockSvg &&
    selected.workspace === workspace &&
    !selected.isShadow() &&
    selected.isDuplicatable()
    ? selected
    : null;
}

function forEachSelected(
  workspace: Blockly.WorkspaceSvg,
  item: Blockly.ContextMenuRegistry.RegistryItem,
  args: [Event, Event, Blockly.utils.Coordinate],
  set: Set<Blockly.BlockSvg>,
) {
  if (item.separator) return;
  const ids = [...set].map((b) => b.id);
  Blockly.Events.setGroup(true);
  try {
    for (const id of ids) {
      const block = workspace.getBlockById(id);
      if (!block || block.isDeadOrDying()) continue;
      const scope = { block, focusedNode: block };
      if (item.preconditionFn?.(scope, args[0]) === "enabled") item.callback(scope, ...args);
    }
  } finally {
    Blockly.Events.setGroup(false);
  }
}

// Items that only make sense for one block (they open a picker at it) stay off a selection's menu.
const SINGLE = new Set([
  "sprocket_run_block",
  "sprocket_edit_variable",
  "sprocket_create_local",
  "sprocket_create_script",
  "sprocket_create_saved",
  "sprocket_add_below",
  "sprocket_add_inside",
  "blockCopyToStorage",
  "sprocket_view_in",
  "sprocket_logpoint",
  "sprocket_watch",
]);

export function installSelectionMenu() {
  if (ready.menu) return;
  ready.menu = true;
  patchMenu();
}

function patchMenu() {
  patchContextMenu("selection", (block, options) => {
    const workspace = block.workspace;
    const set = live(workspace);
    if (!options || set.size < 2 || !set.has(block)) return options;
    // Opening the menu moves focus, which clears the selection before an item runs.
    const picked = new Set(set);
    const { registry } = Blockly.ContextMenuRegistry;
    const menu: MenuOption[] = [];
    for (const option of options) {
      if (!("id" in option) || SINGLE.has(option.id)) continue;
      if ("separator" in option && option.separator) {
        menu.push(option);
        continue;
      }
      if (option.id === "blockDuplicate") {
        menu.push({
          ...option,
          callback: (_, opened) => duplicateSelection(workspace, picked, opened),
        });
      } else if (option.id === "blockDelete") {
        const count = doomed(picked);
        menu.push({
          ...option,
          text: deleteLabel(count),
          callback: () => deleteSelection(workspace, picked),
        });
      } else if (option.id === "sprocket_disable") {
        const blocks = [...picked];
        menu.push({
          ...option,
          text: disableLabel(blocks),
          callback: () => toggleDisabled(blocks.filter((b) => !b.isDeadOrDying())),
        });
      } else {
        const item = registry.getItem(option.id);
        if (!item || item.separator) continue;
        menu.push({
          ...option,
          callback: (_scope: unknown, open: Event, select: Event, at: Blockly.utils.Coordinate) =>
            forEachSelected(workspace, item, [open, select, at], picked),
        });
      }
    }
    const divider = (option?: MenuOption) => !option || ("separator" in option && option.separator);
    const tidy = menu.filter((option, i) => !divider(option) || !divider(menu[i - 1]));
    if (divider(tidy.at(-1))) tidy.pop();
    return tidy;
  });
}

export function deleteSelection(workspace: Blockly.WorkspaceSvg, set = live(workspace)) {
  const blocks = [...set].filter((b) => !b.isDeadOrDying() && b.isDeletable());
  if (!blocks.length) return false;
  const stay = staying(new Set(blocks));
  selectionOf(workspace).clear();
  Blockly.Events.setGroup(true);
  try {
    for (const block of stay) {
      block.unplug(true);
      spared.delete(block);
    }
    for (const block of blocks) if (!block.isDeadOrDying()) block.dispose(true, true);
  } finally {
    Blockly.Events.setGroup(false);
  }
  return true;
}

function boxSelect(
  workspace: Blockly.WorkspaceSvg,
  start: PointerEvent,
  onClick: (e: PointerEvent) => void,
) {
  const host = workspace.getParentSvg().parentElement!;
  const box = document.createElement("div");
  box.className = "sp-select-box";
  host.append(box);
  const origin = host.getBoundingClientRect();
  let end = { x: start.clientX, y: start.clientY };
  const draw = () => {
    const left = Math.min(start.clientX, end.x) - origin.left;
    const top = Math.min(start.clientY, end.y) - origin.top;
    Object.assign(box.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${Math.abs(end.x - start.clientX)}px`,
      height: `${Math.abs(end.y - start.clientY)}px`,
    });
  };
  draw();
  const move = (e: PointerEvent) => {
    end = { x: e.clientX, y: e.clientY };
    draw();
  };
  const up = (e: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    box.remove();
    if (
      Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) <= Blockly.config.dragRadius
    )
      return onClick(e);
    const toWs = (x: number, y: number) =>
      Blockly.utils.svgMath.screenToWsCoordinates(workspace, new Blockly.utils.Coordinate(x, y));
    const a = toWs(start.clientX, start.clientY);
    const b = toWs(end.x, end.y);
    const area = new Blockly.utils.Rect(
      Math.min(a.y, b.y),
      Math.max(a.y, b.y),
      Math.min(a.x, b.x),
      Math.max(a.x, b.x),
    );
    const set = live(workspace);
    for (const block of workspace.getAllBlocks(false))
      if (selectable(block) && area.intersects(block.getBoundingRectangleWithoutChildren()))
        set.add(block);
    paint(workspace);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

interface Carried {
  block: Blockly.BlockSvg;
  from: Blockly.utils.Coordinate;
  parent: Blockly.Connection | null;
}

function dragTogether(workspace: Blockly.WorkspaceSvg) {
  let grabbed: Blockly.BlockSvg | null = null;
  let others: Carried[] = [];
  // Where the grabbed block sat, when it was pulled out of a selected script.
  let rejoin: Blockly.Connection | null = null;
  let group = "";
  let moved = new Blockly.utils.Coordinate(0, 0);
  const putBack = () => {
    for (const { block, from, parent } of others) {
      block.translate(from.x, from.y);
      block.setConnectionTracking(true);
      const own = block.previousConnection ?? block.outputConnection;
      if (parent && own && !parent.isConnected()) parent.connect(own);
      else block.moveTo(from);
    }
  };
  return onDrag(workspace, (e) => {
    if (e.phase === "start") {
      const set = live(workspace);
      grabbed =
        selectable(e.draggable) && set.size > 1 && set.has(e.draggable) ? e.draggable : null;
      if (!grabbed) return;
      group = Blockly.Events.getGroup();
      moved = new Blockly.utils.Coordinate(0, 0);
      rejoin = hasSelectedAncestor(grabbed, set)
        ? (grabbed.previousConnection?.targetConnection ??
          grabbed.outputConnection?.targetConnection ??
          null)
        : null;
      others = roots(set)
        .filter((block) => block !== grabbed && !grabbedCarries(grabbed!, block))
        .map((block) => {
          const parent =
            block.previousConnection?.targetConnection ??
            block.outputConnection?.targetConnection ??
            null;
          block.unplug(false);
          // Untracked, the grabbed block can't snap to where they were before the drag moved them.
          block.setConnectionTracking(false);
          return { block, from: block.getRelativeToSurfaceXY(), parent };
        });
      return;
    }
    if (!grabbed) return;
    if (e.phase === "move") {
      moved = new Blockly.utils.Coordinate(
        e.delta.x / workspace.scale,
        e.delta.y / workspace.scale,
      );
      for (const { block, from } of others) block.translate(from.x + moved.x, from.y + moved.y);
      return;
    }
    if (e.phase === "revert") putBack();
    else if (e.target?.id === BACKPACK_ID) {
      putBack();
      blocksHost.dropAlongside?.(others.map(({ block }) => block));
    } else {
      Blockly.Events.setGroup(group || true);
      try {
        for (const { block, from } of others) {
          block.translate(from.x, from.y);
          if (e.deleting) {
            block.dispose(true, true);
            continue;
          }
          // Blockly 13 keeps the block's position apart from its SVG, so translate() doesn't move it.
          block.moveTo(Blockly.utils.Coordinate.sum(from, moved));
          block.setConnectionTracking(true);
        }
      } finally {
        Blockly.Events.setGroup(false);
      }
      if (rejoin && !e.deleting) rejoinAfterDrop(grabbed, rejoin, group);
    }
    grabbed = null;
    rejoin = null;
    others = [];
    queueMicrotask(() => paint(workspace));
  });
}

function hasSelectedAncestor(block: Blockly.BlockSvg, set: Set<Blockly.BlockSvg>) {
  for (let up = block.getParent(); up; up = up.getParent())
    if (set.has(up as Blockly.BlockSvg)) return true;
  return false;
}

// Everything selected moved by the same amount, so the grabbed block goes back into its script,
// unless Blockly snapped it somewhere else. Blockly connects on drop after the drop event.
function rejoinAfterDrop(block: Blockly.BlockSvg, parent: Blockly.Connection, group: string) {
  queueMicrotask(() => {
    const own = block.previousConnection ?? block.outputConnection;
    if (!own || own.isConnected() || block.isDeadOrDying()) return;
    if (parent.getSourceBlock().isDeadOrDying()) return;
    Blockly.Events.setGroup(group || true);
    try {
      parent.connect(own);
    } finally {
      Blockly.Events.setGroup(false);
    }
  });
}

function grabbedCarries(grabbed: Blockly.BlockSvg, block: Blockly.BlockSvg) {
  for (let up = block.getParent(); up; up = up.getParent()) if (up === grabbed) return true;
  return false;
}

export function enableMultiSelect(
  workspace: Blockly.WorkspaceSvg,
  onBoxClick: (e: PointerEvent) => void,
) {
  const svg = workspace.getParentSvg();
  const onPointerDown = (e: PointerEvent) => {
    const element = e.target as Element;
    if (isRightClick(e) && element.classList.contains("blocklyMainBackground")) {
      // Blockly opens the menu of whatever has focus, which is still the selected block.
      e.preventDefault();
      e.stopPropagation();
      workspace.hideChaff();
      return workspace.showContextMenu(e);
    }
    if (e.button !== 0 || workspace.isReadOnly()) return;
    const blockId = element.closest("[data-id]")?.getAttribute("data-id");
    let block = blockId ? workspace.getBlockById(blockId) : null;
    while (block?.isShadow()) block = block.getParent();
    const background = element.classList.contains("blocklyMainBackground");
    if (e.shiftKey && background) {
      // Swallow the press so Blockly doesn't scroll the canvas.
      e.preventDefault();
      e.stopPropagation();
      return boxSelect(workspace, e, onBoxClick);
    }
    if (!multiSelectPressed(e) || !selectable(block)) return;
    // Swallow the press so Blockly doesn't start a drag or a shift-select.
    e.preventDefault();
    e.stopPropagation();
    toggleSelected(block);
  };

  const onChange = (event: Blockly.Events.Abstract) => {
    if (event.type === Blockly.Events.CLICK) {
      if ((event as Blockly.Events.Click).targetType !== "workspace") return;
      // Blockly 13 hands focus straight back to the last block on a canvas click.
      return deselect(workspace);
    }
    if (event.type === Blockly.Events.BLOCK_DELETE) {
      if (!keeping.has(workspace) || live(workspace).size) return;
      keeping.delete(workspace);
      const { blockId } = event as Blockly.Events.BlockDelete;
      return Blockly.Events.fire(new Blockly.Events.Selected(blockId ?? null, null, workspace.id));
    }
    if (event.type !== Blockly.Events.SELECTED) return;
    const { newElementId } = event as Blockly.Events.Selected;
    const set = live(workspace);
    if (!set.size) return;
    const picked = newElementId ? workspace.getBlockById(newElementId) : null;
    if (picked && set.has(picked as Blockly.BlockSvg)) return paint(workspace);
    if (picked) return clearSelection(workspace);
    if (keeping.has(workspace)) return paint(workspace);
    // Focus moving into a menu deselects too; the selection stays while the menu is open.
    requestAnimationFrame(() => {
      if (Blockly.WidgetDiv.isVisible() || Blockly.DropDownDiv.isVisible() || isBlocklyMenuOpen())
        paint(workspace);
      else if (!Blockly.common.getSelected()) clearSelection(workspace);
    });
  };

  svg.addEventListener("pointerdown", onPointerDown, { capture: true });
  workspace.addChangeListener(onChange);
  const stopDrag = dragTogether(workspace);
  return () => {
    stopDrag();
    svg.removeEventListener("pointerdown", onPointerDown, { capture: true });
    workspace.removeChangeListener(onChange);
    selections.delete(workspace);
  };
}

function isRightClick(e: PointerEvent) {
  return e.button === 2 || (e.button === 0 && e.ctrlKey && Blockly.utils.userAgent.MAC);
}

const SHORTCUTS = [
  "sprocket_delete_selection",
  "sprocket_select_all",
  "sprocket_copy_selection",
  "sprocket_cut_selection",
  "sprocket_paste_selection",
  "sprocket_duplicate_selection",
  "sprocket_clear_selection",
  "sprocket_pull_out",
];

export function registerSelectionShortcuts() {
  const { registry } = Blockly.ShortcutRegistry;
  if (ready.shortcuts || registry.getRegistry()["sprocket_delete_selection"]) return;
  ready.shortcuts = true;
  registerShortcuts();
}

function registerShortcuts() {
  const { registry } = Blockly.ShortcutRegistry;
  const { KeyCodes } = Blockly.utils;
  registry.register({
    name: "sprocket_delete_selection",
    preconditionFn: (workspace) =>
      !workspace.isReadOnly() &&
      (owns(workspace) || staying(new Set(selectedBlocks(workspace))).length > 0),
    callback: (workspace, e) => {
      e.preventDefault();
      return deleteSelection(workspace, new Set(selectedBlocks(workspace)));
    },
    keyCodes: [KeyCodes.DELETE, KeyCodes.BACKSPACE],
    allowCollision: true,
  });
  registry.register({
    name: "sprocket_select_all",
    preconditionFn: (workspace) => !workspace.isFlyout,
    callback: (workspace, e) => {
      e.preventDefault();
      clearSelection(workspace);
      const set = live(workspace);
      for (const block of workspace.getAllBlocks(false)) if (selectable(block)) set.add(block);
      paint(workspace);
      return true;
    },
    keyCodes: [registry.createSerializedKey(KeyCodes.A, [IS_MAC ? KeyCodes.META : KeyCodes.CTRL])],
  });
  // These run before Blockly's own; returning false hands a single block back to them.
  const keys = (name: string) => registry.getRegistry()[name]?.keyCodes ?? [];
  const editable = (workspace: Blockly.WorkspaceSvg) =>
    !workspace.isReadOnly() && !workspace.isFlyout;
  registry.register({
    name: "sprocket_copy_selection",
    preconditionFn: editable,
    callback: (workspace) => {
      if (!owns(workspace)) {
        clipboard.copied = null;
        return false;
      }
      clipboard.copied = copySelection(workspace);
      return true;
    },
    keyCodes: keys(Blockly.ShortcutItems.names.COPY),
    allowCollision: true,
  });
  registry.register({
    name: "sprocket_cut_selection",
    preconditionFn: editable,
    callback: (workspace) => {
      if (!owns(workspace)) {
        clipboard.copied = null;
        return false;
      }
      clipboard.copied = copySelection(workspace);
      return deleteSelection(workspace);
    },
    keyCodes: keys(Blockly.ShortcutItems.names.CUT),
    allowCollision: true,
  });
  registry.register({
    name: "sprocket_paste_selection",
    preconditionFn: (workspace) => editable(workspace) && clipboard.copied !== null,
    callback: (workspace) => {
      clipboard.copied!.pastes++;
      place(workspace, clipboard.copied!, OFFSET * clipboard.copied!.pastes);
      return true;
    },
    keyCodes: keys(Blockly.ShortcutItems.names.PASTE),
    allowCollision: true,
  });
  registry.register({
    name: "sprocket_duplicate_selection",
    preconditionFn: (workspace) =>
      editable(workspace) && (owns(workspace) || !!duplicatable(workspace)),
    callback: (workspace, e) => {
      e.preventDefault();
      if (owns(workspace)) duplicateSelection(workspace);
      else duplicateStack(duplicatable(workspace)!);
      return true;
    },
    keyCodes: [
      ...keys(Blockly.ShortcutItems.names.DUPLICATE),
      registry.createSerializedKey(KeyCodes.D, [IS_MAC ? KeyCodes.META : KeyCodes.CTRL]),
    ],
    allowCollision: true,
  });
  // M on a chip or parameter moves a new block out of it, as dragging does; M elsewhere moves the block.
  registry.register({
    name: "sprocket_pull_out",
    preconditionFn: (workspace) => {
      const focused = Blockly.getFocusManager().getFocusedNode();
      return editable(workspace) && canPull(focused) && !Blockly.KeyboardMover.mover.isMoving();
    },
    callback: (_, e) => {
      const field = Blockly.getFocusManager().getFocusedNode();
      if (!pullsOut(field) || !(e instanceof KeyboardEvent)) return false;
      const made = pullOutAndFocus(field);
      if (!made) return false;
      Blockly.keyboardNavigationController.setIsActive(true);
      if (Blockly.KeyboardMover.mover.startMove(made, e)) return true;
      made.dispose(false);
      Blockly.Events.setGroup(false);
      return false;
    },
    keyCodes: [KeyCodes.M],
    allowCollision: true,
  });
  registry.register({
    name: "sprocket_clear_selection",
    preconditionFn: (workspace) =>
      !workspace.isFlyout &&
      !workspace.isDragging() &&
      // Escape closes what's open first.
      !Blockly.WidgetDiv.isVisible() &&
      !Blockly.DropDownDiv.isVisible() &&
      !isBlocklyMenuOpen() &&
      (live(workspace).size > 0 || !!Blockly.common.getSelected()),
    callback: (workspace) => {
      const target = workspace.getWorkspaceFocusTarget();
      if (target) Blockly.getFocusManager().focusNode(target);
      clearSelection(workspace);
      return false;
    },
    keyCodes: [KeyCodes.ESC],
    allowCollision: true,
  });
}

if (import.meta.hot) {
  import.meta.hot.accept();
  if (ready.press) patchPress();
  if (ready.menu) patchMenu();
  if (ready.focus) patchFocus();
  if (ready.shortcuts) {
    const { registry } = Blockly.ShortcutRegistry;
    for (const name of SHORTCUTS) if (registry.getRegistry()[name]) registry.unregister(name);
    registerShortcuts();
  }
}
