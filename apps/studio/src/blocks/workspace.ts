import * as Blockly from "blockly/core";
import { attempt } from "./attempt.ts";
import { missingVariable, newVariable, statementAround } from "./createMissing.ts";
import type { NewVariable } from "../project/refactor.ts";
import { patchContextMenu, type MenuOption } from "./patch.ts";
import * as En from "blockly/msg/en";
import { installArrange, offerSmartCleanUp } from "./arrange.ts";
import { fitComments } from "./commentFit.ts";
import { callForms, type Point } from "./completion.ts";
import { installBlocklyChrome, pointerPosition } from "@sprocket/ui/blockly";
import { getSetting } from "../settings.ts";
import {
  onCustomColors,
  programOf,
  registerBlocks,
  setSlot,
  themeBlockStyles,
} from "./definitions.ts";
import { PALETTES, type BlockTheme } from "./palette.ts";
import { installDropdownArrow } from "./icons.ts";
import { RENDERER, registerRenderer } from "./renderer.ts";
import { installRenderQueue } from "./renderQueue.ts";
import {
  blockToRestore,
  deletableBlocks,
  deleteAllLabel,
  deleteLabel,
  deleteSelection,
  doomed,
  duplicateStack,
  enableMultiSelect,
  installDropdownPress,
  multiSelectPressed,
  installKeptSelection,
  installSelectionMenu,
  realBlockCount,
  registerSelectionShortcuts,
  selectedBlocks,
} from "./selection.ts";
import { disableLabel, disableTargets, toggleDisabled } from "./disable.ts";
import { applyMenuMessages } from "./messages.ts";
import { installBlockSwitching } from "./switching.ts";
import { installTargeting } from "./targeting.ts";
import { editableVariable, isVariableStatement } from "./variables.ts";
import { installWrapping } from "./wrap.ts";
import { installTextWidthFix } from "./textWidth.ts";
import {
  BODY_INPUTS,
  HOLE,
  LITERALS,
  type BlockState,
  type CallExtra,
  type Stateful,
} from "./serialize.ts";
import { blocksHost, provideBlocksHost } from "./host.ts";
import { kept } from "../hot.ts";
import { viewLanguages } from "@sprocket/lang";
import { TYPESCRIPT } from "../editor/panels/scriptView.ts";

const HATS = new Set([
  "sp_when_started",
  "sp_when_signal",
  "sp_when_copy_signal",
  "sp_when_key",
  "sp_when_frame",
  "sp_when_subscene_starts",
  "sp_function",
]);

export type Target =
  | { kind: "connection"; connection: Blockly.Connection; replace?: boolean }
  | { kind: "top"; at: Blockly.utils.Coordinate };

// "add" never changes a script; "insert" and "replace" always do.
export type PlacementMode = "add" | "insert" | "replace";

export interface Placement {
  mode: PlacementMode;
  label: string;
  target: Target;
}

export type Anchor = { x: number; y: number } | Element;

export type Opener = (placements: Placement[], index: number, anchor: Anchor) => void;

// A hot update runs this module again while importers keep the old exports, so both share these.

const openers = kept(import.meta.hot, "openers", () => new WeakMap<Blockly.Workspace, Opener>());

// Blockly only writes these into CSS and SVG paint, so they can follow the accent live.
const ACCENT = "var(--sp-block-focus, var(--ring))";

function defineTheme(name: BlockTheme) {
  return Blockly.Theme.defineTheme(`sprocket-${name}`, {
    name: `sprocket-${name}`,
    base: Blockly.Themes.Classic,
    blockStyles: themeBlockStyles(name),
    componentStyles: {
      workspaceBackgroundColour: PALETTES[name].workspace,
      scrollbarColour: "#4c4c4c",
      scrollbarOpacity: 0.6,
      insertionMarkerColour: "#ffffff",
      insertionMarkerOpacity: 0.25,
      cursorColour: ACCENT,
      markerColour: ACCENT,
      selectedGlowColour: ACCENT,
    },
    fontStyle: {
      family: '"Helvetica Neue", Helvetica, Arial, sans-serif',
      size: 12,
      weight: "500",
    },
    startHats: true,
  });
}

export const themes: Record<BlockTheme, Blockly.Theme> = kept(import.meta.hot, "themes", () => ({
  dark: defineTheme("dark"),
  colorful: defineTheme("colorful"),
}));

function recolor() {
  for (const [name, theme] of Object.entries(themes))
    for (const [style, colors] of Object.entries(themeBlockStyles(name as BlockTheme)))
      theme.setBlockStyle(style, colors as Blockly.Theme.BlockStyle);
}

onCustomColors(recolor);

export interface InjectOptions {
  size: "compact" | "comfortable";
  theme: BlockTheme;
}

export function inject(container: HTMLElement, options: InjectOptions): Blockly.WorkspaceSvg {
  setup();
  const workspace = Blockly.inject(container, {
    theme: themes[options.theme],
    renderer: RENDERER,
    trashcan: false,
    sounds: false,
    // Off by default without a toolbox; it's what offers Add Comment on a block.
    comments: true,
    move: { scrollbars: true, drag: true, wheel: true },
    // A dot grid: a 1px "line" at every crossing.
    grid: { spacing: 24, length: 1, colour: "#3a3a3a", snap: false },
    zoom: {
      controls: false,
      // Trackpad pinch arrives as ctrl+wheel; a plain wheel still scrolls (move.wheel).
      wheel: true,
      pinch: true,
      startScale: options.size === "compact" ? 0.675 : 0.9,
    },
  });
  offerSmartCleanUp(workspace);
  fitComments(workspace);
  // Blockly hands focus back to the last block or slot whenever the canvas regains it, which
  // selected whatever was edited last; only the keyboard (and the Edit menu) should go back there.
  const restore = workspace.getRestoredFocusableNode.bind(workspace);
  workspace.getRestoredFocusableNode = (previous) =>
    blockToRestore(workspace, previous) ??
    restore(
      Blockly.keyboardNavigationController.getIsActive() || focus.restoring ? previous : null,
    );
  return workspace;
}

const focus = kept(import.meta.hot, "focus", () => ({
  restoring: false,
  lastUsed: null as Blockly.WorkspaceSvg | null,
}));

/** Puts focus back on the block that had it before a menu took it. */
export function refocus(workspace: Blockly.WorkspaceSvg) {
  if (!Blockly.getFocusManager().isRegistered(workspace)) return;
  focus.restoring = true;
  try {
    Blockly.getFocusManager().focusTree(workspace);
  } finally {
    focus.restoring = false;
  }
}

const live = kept(import.meta.hot, "live", () => new Set<Blockly.WorkspaceSvg>());
export const scriptOfWorkspace = kept(
  import.meta.hot,
  "scriptOfWorkspace",
  () => new WeakMap<Blockly.Workspace, string>(),
);

/** A statement the interpreter steps through, so a breakpoint on it can pause there. */
export const breakable = (block: Blockly.Block | null | undefined) =>
  !!block && !!block.previousConnection && !block.isShadow() && !block.isInFlyout;

/** Whether a block is under an event or in a definition. A loose one never runs. */
export const belongs = (block: Blockly.Block) => {
  const root = block.getRootBlock();
  return !root.previousConnection && !root.outputConnection;
};

const isEvent = (block: Blockly.Block) =>
  !block.previousConnection &&
  !!block.nextConnection &&
  block.type !== "sp_function" &&
  block.type !== "sp_class";

/** A statement, or an event, which runs everything under it. */
export const canRunBlock = (block: Blockly.BlockSvg) =>
  breakable(block) || (isEvent(block) && !block.isInFlyout);

/** Why an item that an extension adds to the menu is off, by its id. */
export const menuReasons = kept(
  import.meta.hot,
  "menuReasons",
  () => new Map<string, (block: Blockly.Block) => string | undefined>(),
);

/** Why a menu item is off, for the ones that say so. */
function whyOff(id: string, block: Blockly.Block): string | undefined {
  if (id === "sprocket_run_block") return "Run the project first.";
  return menuReasons.get(id)?.(block);
}

export function setOpener(workspace: Blockly.WorkspaceSvg, opener: Opener) {
  openers.set(workspace, opener);
  live.add(workspace);
  focus.lastUsed = workspace;
  const svg = workspace.getParentSvg();
  // Not on the svg: a focus listener makes an <svg> focusable in Chrome, and Blockly focusing it
  // on every press blurred the pressed block, so drags panned the canvas instead.
  const host = workspace.getInjectionDiv();
  const use = () => (focus.lastUsed = workspace);
  svg.addEventListener("pointerdown", use, { capture: true });
  host.addEventListener("focusin", use);
  return () => {
    svg.removeEventListener("pointerdown", use, { capture: true });
    host.removeEventListener("focusin", use);
    live.delete(workspace);
    if (focus.lastUsed === workspace) focus.lastUsed = null;
  };
}

const showing = (workspace: Blockly.WorkspaceSvg) =>
  !workspace.isReadOnly() && workspace.getParentSvg().getBoundingClientRect().width > 0;

// The canvas with focus or under the pointer, else the last one used that's still on screen.
export function activeWorkspace(): Blockly.WorkspaceSvg | null {
  const focused = document.activeElement;
  for (const workspace of live)
    if (focused && workspace.getInjectionDiv().contains(focused) && showing(workspace))
      return workspace;
  // What's under the pointer, so a canvas behind a menu or the palette doesn't count.
  const at = pointerPosition();
  const under = at && document.elementFromPoint(at.x, at.y);
  if (under)
    for (const workspace of live)
      if (workspace.getInjectionDiv().contains(under) && showing(workspace)) return workspace;
  if (focus.lastUsed && showing(focus.lastUsed)) return focus.lastUsed;
  for (const workspace of live) if (showing(workspace)) return workspace;
  return null;
}

function show(
  workspace: Blockly.WorkspaceSvg,
  placements: Placement[],
  index: number,
  anchor?: Anchor,
) {
  const opener = openers.get(workspace);
  const chosen = placements[index];
  if (!opener || !chosen) return false;
  opener(placements, index, anchor ?? anchorFor(workspace, chosen.target));
  return true;
}

const ADD_LABEL = "New";

// Add Block: a new block on the canvas. The places at the selection are in the menu's picker.
export function openAdd(
  workspace: Blockly.WorkspaceSvg,
  at?: Blockly.utils.Coordinate,
  anchor?: Anchor,
) {
  const add: Placement = {
    mode: "add",
    label: ADD_LABEL,
    target: { kind: "top", at: at ?? spotForAdd(workspace) },
  };
  const here = placementsAtSelection(workspace);
  return show(workspace, [add, ...here], 0, anchor);
}

// Command-click (Ctrl-click) on a block opens the menu at that block.
const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

export function clickMenuPressed(e: MouseEvent) {
  const key = getSetting("blocks.clickMenu");
  if (key === "alt") return e.altKey;
  if (key === "mod") return IS_MAC ? e.metaKey : e.ctrlKey;
  if (key === "shift") return e.shiftKey;
  return false;
}

provideBlocksHost({ clickMenuKey: () => getSetting("blocks.clickMenu") });

function openAddAt(workspace: Blockly.WorkspaceSvg, e: PointerEvent) {
  const screen = { x: e.clientX, y: e.clientY };
  const at = Blockly.utils.svgMath.screenToWsCoordinates(
    workspace,
    new Blockly.utils.Coordinate(screen.x, screen.y),
  );
  // After the click lands, so the menu it replaces doesn't take the click as an outside press and close the new one.
  setTimeout(() => openAdd(workspace, at, screen));
}

// The block menu's click (Command-click by default): a block offers places around it, the canvas adds there.
function openOnModifierClick(workspace: Blockly.WorkspaceSvg) {
  const svg = workspace.getParentSvg();
  const onDown = (down: PointerEvent) => {
    if (down.button !== 0 || !clickMenuPressed(down) || workspace.isReadOnly()) return;
    const element = down.target as Element;
    const id = element.closest("[data-id]")?.getAttribute("data-id");
    let block = id ? workspace.getBlockById(id) : null;
    const background = element.classList.contains("blocklyMainBackground");
    if (!block && !background) return;
    // Shift on the canvas box-selects; that drag hands its plain clicks back here.
    if (!block && down.shiftKey) return;
    // Blockly never hears it, so a field's editor, a dropdown or a reporter's value doesn't open too.
    down.preventDefault();
    down.stopPropagation();
    const up = (e: PointerEvent) => {
      window.removeEventListener("pointerup", up, true);
      const moved = Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY);
      if (moved > Blockly.config.dragRadius) return;
      if (!block) return openAddAt(workspace, e);
      if (block.isDeadOrDying()) return;
      if (block.isShadow() && block.type !== HOLE && !LITERALS.has(block.type))
        block = block.getParent();
      if (!block) return;
      const places = placementsAtBlock(block);
      if (!places.length) return;
      // After the press is over, so the menu keeps focus instead of the block.
      setTimeout(() => {
        Blockly.getFocusManager().focusNode(block!);
        show(workspace, [...places, newBlockPlacement(workspace)], 0, {
          x: e.clientX,
          y: e.clientY + 8,
        });
      });
    };
    window.addEventListener("pointerup", up, true);
  };
  svg.addEventListener("pointerdown", onDown, { capture: true });
  return () => svg.removeEventListener("pointerdown", onDown, { capture: true });
}

// Insert Block: into the script at the selection. Nothing selected, nothing happens.
export function openInsert(workspace: Blockly.WorkspaceSvg, anchor?: Anchor) {
  const here = placementsAtSelection(workspace);
  if (!here.length) return false;
  return show(workspace, [...here, newBlockPlacement(workspace)], 0, anchor);
}

export function openAt(workspace: Blockly.WorkspaceSvg, placement: Placement, anchor?: Anchor) {
  const others = placementsAtSelection(workspace).filter((p) => !samePlace(p, placement));
  return show(workspace, [placement, ...others, newBlockPlacement(workspace)], 0, anchor);
}

const samePlace = (a: Placement, b: Placement) =>
  a.target.kind === "connection" &&
  b.target.kind === "connection" &&
  a.target.connection === b.target.connection &&
  !!a.target.replace === !!b.target.replace;

function newBlockPlacement(workspace: Blockly.WorkspaceSvg): Placement {
  return { mode: "add", label: ADD_LABEL, target: { kind: "top", at: spotForAdd(workspace) } };
}

// Under the pointer when it's on the canvas, else the first free spot in view.
function spotForAdd(workspace: Blockly.WorkspaceSvg) {
  const at = pointerPosition();
  const box = workspace.getParentSvg().getBoundingClientRect();
  if (at && at.x >= box.left && at.x <= box.right && at.y >= box.top && at.y <= box.bottom)
    return Blockly.utils.svgMath.screenToWsCoordinates(
      workspace,
      new Blockly.utils.Coordinate(at.x, at.y),
    );
  return freeSpotInView(workspace);
}

function blockLabel(block: Blockly.Block): string {
  const text = block.toString(28).replace(/\s+/g, " ").trim();
  return text || block.type;
}

function selectedNode(workspace: Blockly.WorkspaceSvg) {
  const node = Blockly.getFocusManager().getFocusedNode();
  const owner =
    node instanceof Blockly.RenderedConnection
      ? node.getSourceBlock().workspace
      : focusedBlock(node)?.workspace;
  if (owner === workspace) return node;
  return selectedBlocks(workspace).at(-1) ?? null;
}

export function placementsAtSelection(workspace: Blockly.WorkspaceSvg): Placement[] {
  const node = selectedNode(workspace);
  if (node instanceof Blockly.RenderedConnection) return placementsAtConnection(node);
  const block = focusedBlock(node);
  return block && !block.isInFlyout ? placementsAtBlock(block) : [];
}

function placementsAtConnection(connection: Blockly.RenderedConnection): Placement[] {
  const owner = connection.getSourceBlock();
  switch (connection.type) {
    case Blockly.ConnectionType.INPUT_VALUE:
      return [
        {
          mode: "insert",
          label: `Into “${blockLabel(owner)}”`,
          target: { kind: "connection", connection },
        },
      ];
    case Blockly.ConnectionType.NEXT_STATEMENT:
      return [statementPlacement(connection)];
    case Blockly.ConnectionType.PREVIOUS_STATEMENT:
      return connection.targetConnection
        ? [
            {
              mode: "insert",
              label: `Before “${blockLabel(owner)}”`,
              target: { kind: "connection", connection: connection.targetConnection },
            },
          ]
        : [];
    default:
      return [];
  }
}

function statementPlacement(connection: Blockly.Connection): Placement {
  const owner = connection.getSourceBlock();
  const input = connection.getParentInput();
  const inside = input !== null || HATS.has(owner.type) || owner.type === "sp_class";
  return {
    mode: "insert",
    label: `${inside ? "Inside" : "After"} “${blockLabel(owner)}”`,
    target: { kind: "connection", connection },
  };
}

function placementsAtBlock(block: Blockly.BlockSvg): Placement[] {
  if (block.isShadow()) {
    const connection = block.outputConnection?.targetConnection;
    const owner = connection?.getSourceBlock();
    return connection && owner
      ? [
          {
            mode: "insert",
            label: `Into “${blockLabel(owner)}”`,
            target: { kind: "connection", connection },
          },
        ]
      : [];
  }
  const slot = block.outputConnection?.targetConnection;
  if (slot)
    return [
      {
        mode: "replace",
        label: `Replace “${blockLabel(block)}”`,
        target: { kind: "connection", connection: slot, replace: true },
      },
    ];
  const out: Placement[] = [];
  if (block.nextConnection) out.push(statementPlacement(block.nextConnection));
  const mouth = block.inputList.find(
    (i) => i.type === Blockly.inputs.inputTypes.STATEMENT,
  )?.connection;
  if (mouth) out.push(statementPlacement(mouth));
  if (!out.length) {
    const after = targetAfter(block);
    if (after?.kind === "connection") out.push(statementPlacement(after.connection));
  }
  return out;
}

function anchorFor(workspace: Blockly.WorkspaceSvg, target: Target): Anchor {
  if (target.kind === "connection") {
    const slot = target.connection.targetBlock() as Blockly.BlockSvg | null;
    if (target.connection.type === Blockly.ConnectionType.INPUT_VALUE && slot)
      return slot.getSvgRoot();
    return (target.connection.getSourceBlock() as Blockly.BlockSvg).getSvgRoot();
  }
  // A copy, because Blockly scales the point it's given, and the new block goes there.
  const screen = Blockly.utils.svgMath.wsToScreenCoordinates(workspace, target.at.clone());
  return { x: screen.x, y: screen.y + 8 };
}

export function enableCanvasClicks(workspace: Blockly.WorkspaceSvg) {
  const stopHoles = fillHolesOnClick(workspace);
  const stopModifier = openOnModifierClick(workspace);
  const stopSelect = enableMultiSelect(workspace, (e) => {
    if (clickMenuPressed(e) && !workspace.isReadOnly()) openAddAt(workspace, e);
  });
  return () => {
    stopHoles();
    stopModifier();
    stopSelect();
  };
}

// The whole empty slot opens the menu, not just the spacer field inside it.
function fillHolesOnClick(workspace: Blockly.WorkspaceSvg) {
  const svg = workspace.getParentSvg();
  const onDown = (down: PointerEvent) => {
    if (
      down.button !== 0 ||
      multiSelectPressed(down) ||
      clickMenuPressed(down) ||
      workspace.isReadOnly()
    )
      return;
    const target = down.target as Element;
    const id = target.closest("[data-id]")?.getAttribute("data-id");
    const hole = id ? workspace.getBlockById(id) : null;
    if (hole?.type !== HOLE) return;
    const up = (e: PointerEvent) => {
      window.removeEventListener("pointerup", up, true);
      const moved = Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY);
      const connection = hole.outputConnection?.targetConnection;
      if (moved <= Blockly.config.dragRadius && connection) openSlot(workspace, connection);
    };
    window.addEventListener("pointerup", up, true);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || workspace.isReadOnly()) return;
    const focused = Blockly.getFocusManager().getFocusedNode();
    if (!(focused instanceof Blockly.BlockSvg) || focused.workspace !== workspace) return;
    if (focused.type !== HOLE) return;
    const connection = focused.outputConnection?.targetConnection;
    if (!connection) return;
    e.preventDefault();
    e.stopPropagation();
    openSlot(workspace, connection);
  };
  svg.addEventListener("pointerdown", onDown, { capture: true });
  document.addEventListener("keydown", onKey, { capture: true });
  return () => {
    svg.removeEventListener("pointerdown", onDown, { capture: true });
    document.removeEventListener("keydown", onKey, { capture: true });
  };
}

export function openSlot(workspace: Blockly.WorkspaceSvg, connection: Blockly.Connection) {
  const owner = connection.getSourceBlock();
  return openAt(workspace, {
    mode: "insert",
    label: `Into “${blockLabel(owner)}”`,
    target: { kind: "connection", connection },
  });
}

// The first gap down the view's left edge, so adding a block never moves the canvas.
export function freeSpotInView(workspace: Blockly.WorkspaceSvg) {
  const view = workspace.getMetricsManager().getViewMetrics(true);
  const gap = 24 / workspace.scale;
  const corner = new Blockly.utils.Coordinate(view.left + gap, view.top + gap);
  const boxes = workspace.getTopBlocks(false).map((b) => b.getBoundingRectangle());
  let y = corner.y;
  for (let moved = true; moved;) {
    moved = false;
    for (const box of boxes) {
      const overlaps =
        corner.x < box.right && corner.x + 160 > box.left && y < box.bottom && y + 48 > box.top;
      if (overlaps) {
        y = box.bottom + gap;
        moved = true;
      }
    }
  }
  return y + 48 < view.top + view.height ? new Blockly.utils.Coordinate(corner.x, y) : corner;
}

export function pointOf(target: Target): Point {
  if (target.kind === "top") return { kind: "top" };
  const { connection } = target;
  const block = connection.getSourceBlock();
  const input = connection.getParentInput();
  if (connection.type === Blockly.ConnectionType.INPUT_VALUE && input) {
    return { kind: "value", parentId: block.id, input: input.name };
  }
  if (input) {
    const slot = BODY_INPUTS[input.name as keyof typeof BODY_INPUTS] ?? "body";
    return { kind: "statement", position: `${block.id}:${slot}` };
  }
  if (HATS.has(block.type)) return { kind: "statement", position: `${block.id}:body` };
  return { kind: "statement", position: `${block.id}:after` };
}

/** Puts blocks at `target`, or leaves the canvas as it was and gives back null. */
export function insert(
  workspace: Blockly.WorkspaceSvg,
  target: Target,
  state: BlockState,
  // `editNow` opens the first slot's box at once, so what's typed right after a pick goes in it.
  { focus = true, editNow = false } = {},
): Blockly.BlockSvg | null {
  const ownGroup = !Blockly.Events.getGroup();
  if (ownGroup) Blockly.Events.setGroup(true);
  try {
    if (target.kind === "connection" && LITERALS.has(state.type)) {
      setSlot(target.connection, state);
      const literal = target.connection.targetBlock() as Blockly.BlockSvg | null;
      if (literal) Blockly.getFocusManager().focusNode(literal.inputList[0]!.fieldRow[0]!);
      return literal;
    }
    const slot = target.kind === "connection" && target.replace ? target.connection : null;
    const old = slot?.targetBlock();
    const replaced = old && !old.isShadow() ? old : null;
    const from = replaced?.outputConnection ?? replaced?.previousConnection;
    replaced?.unplug(false);
    const below = detachBelow(target);
    const block = attempt(workspace, () => {
      // Placed as it's made: a loose block appended at the origin bumps whatever sits there.
      // Blockly leaves appends out of undo unless asked.
      const at = target.kind === "top" ? target.at : placeOf(target.connection);
      const made = Blockly.serialization.blocks.append({ ...state, x: at.x, y: at.y }, workspace, {
        recordUndo: true,
      }) as Blockly.BlockSvg;
      if (target.kind === "connection") {
        // Its own step, because a new block's event doesn't say what it's attached to, and redo lost it.
        const end = made.outputConnection ?? made.previousConnection;
        if (!end || !target.connection.connect(end))
          throw new Error(`A ${state.type} block doesn't go there.`);
      }
      made.render();
      return made;
    });
    if (!block) {
      if (slot && from) slot.connect(from);
      below?.putBack();
      return null;
    }
    replaced?.dispose(false);
    below?.follow(block);
    if (focus) focusFirstHole(workspace, block, editNow);
    return block;
  } finally {
    if (ownGroup) Blockly.Events.setGroup(false);
  }
}

const placeOf = (connection: Blockly.Connection) =>
  (connection.getSourceBlock() as Blockly.BlockSvg).getRelativeToSurfaceXY();

/**
 * Takes off the stack that a statement goes above. Blockly records a block made in the middle of a
 * stack as having all the blocks after it, so undoing it deleted those too.
 */
function detachBelow(target: Target) {
  if (target.kind !== "connection" || target.replace) return null;
  const { connection } = target;
  const top = connection.targetConnection;
  if (connection.type !== Blockly.ConnectionType.NEXT_STATEMENT || !top) return null;
  if (top.getSourceBlock().isShadow()) return null;
  connection.disconnect();
  return {
    putBack: () => connection.connect(top),
    follow: (made: Blockly.BlockSvg) => {
      const end = made.lastConnectionInStack(true);
      if (end) end.connect(top);
      // Nothing goes after a block like `return`, so the rest is moved beside it.
      else top.getSourceBlock().bumpNeighbours();
    },
  };
}

function focusFirstHole(
  workspace: Blockly.WorkspaceSvg,
  block: Blockly.BlockSvg,
  editNow: boolean,
) {
  const slot = block
    .getDescendants(true)
    .find((b) => b.isShadow() && (b.type === HOLE || LITERALS.has(b.type)));
  const field = slot?.inputList[0]?.fieldRow[0];
  Blockly.getFocusManager().focusNode(field ?? block);
  if (block.getParent()) workspace.scrollBoundsIntoView(block.getBoundingRectangle());
  if (!slot || !LITERALS.has(slot.type) || !field) return;
  if (editNow) field.showEditor();
  else setTimeout(() => field.showEditor(), 50);
}

function focusedBlock(node: unknown): Blockly.BlockSvg | null {
  if (node instanceof Blockly.BlockSvg) return node;
  if (node instanceof Blockly.Field) return node.getSourceBlock() as Blockly.BlockSvg | null;
  return null;
}

function targetAfter(block: Blockly.BlockSvg): Target | null {
  if (block.isShadow()) {
    const connection =
      block.outputConnection?.targetConnection ?? block.previousConnection?.targetConnection;
    return connection ? { kind: "connection", connection } : null;
  }
  if (block.nextConnection) return { kind: "connection", connection: block.nextConnection };
  const body = block.getInput("BODY")?.connection;
  if (body) return { kind: "connection", connection: body };
  const parent = block.getSurroundParent() ?? block.getParent();
  return parent ? targetAfter(parent as Blockly.BlockSvg) : null;
}

const CALLS = { sp_call: "sp_call_statement", sp_call_statement: "sp_call" } as const;

function isCallBlock(block: Blockly.Block): block is Stateful<CallExtra> {
  return block.type in CALLS;
}

function otherForm(block: Blockly.BlockSvg | undefined) {
  if (!block || block.isInFlyout || block.workspace.isReadOnly()) return null;
  const type = CALLS[block.type as keyof typeof CALLS];
  const program = programOf(block);
  if (!type || !program) return null;
  if (!isCallBlock(block)) return null;
  const forms = callForms(program, block.extra.name);
  return (type === "sp_call" ? forms.value : forms.statement) ? type : null;
}

function convertCall(block: Blockly.BlockSvg, type: "sp_call" | "sp_call_statement") {
  const workspace = block.workspace;
  const save = Blockly.serialization.blocks.save(block, { addNextBlocks: false })!;
  const { x: _x, y: _y, ...state } = save;
  const { callId: _, ...extraState } = state.extraState as CallExtra;
  const xy = block.getRelativeToSurfaceXY();
  Blockly.Events.setGroup(true);
  try {
    let at = xy;
    let after: Blockly.Connection | null = null;
    if (type === "sp_call") {
      const root = block.getRootBlock() as Blockly.BlockSvg;
      if (root !== block) {
        const left = root.getRelativeToSurfaceXY().x + root.getHeightWidth().width;
        at = new Blockly.utils.Coordinate(left + 24, xy.y);
      }
      block.unplug(true);
    } else {
      let owner = block.getParent();
      while (owner && !owner.nextConnection) owner = owner.getParent();
      after = owner?.nextConnection ?? null;
      block.unplug(false);
    }
    block.dispose(false);
    const made = { ...state, type, extraState };
    const converted = insert(
      workspace,
      after ? { kind: "connection", connection: after } : { kind: "top", at },
      made as BlockState,
      { focus: false },
    );
    if (converted) Blockly.getFocusManager().focusNode(converted);
  } finally {
    Blockly.Events.setGroup(false);
  }
}

/** Makes the variable that a block uses and nothing makes yet. */
export function createMissing(block: Blockly.BlockSvg, kind: NewVariable) {
  const name = missingVariable(block);
  const { workspace } = block;
  if (!name) return null;
  const state = newVariable(block, name, kind);
  const under = kind === "local" ? (statementAround(block) as Blockly.BlockSvg | undefined) : null;
  const top = under?.previousConnection;
  if (!under || !top)
    return insert(workspace, { kind: "top", at: freeSpotInView(workspace) }, state);
  const above = top.targetConnection;
  if (above) return insert(workspace, { kind: "connection", connection: above }, state);
  // The first of a stack under no event.
  Blockly.Events.setGroup(true);
  try {
    const made = insert(workspace, { kind: "top", at: under.getRelativeToSurfaceXY() }, state);
    made?.nextConnection?.connect(top);
    return made;
  } finally {
    Blockly.Events.setGroup(false);
  }
}

const variableAt = (block: Blockly.Block | null | undefined) => {
  if (!block || !scriptOfWorkspace.has(block.workspace)) return undefined;
  const program = programOf(block);
  return editableVariable(block, (name) =>
    [...(program?.globals ?? []), ...(program?.stores ?? [])].some((d) => d.name === name),
  );
};

export const canEditVariable = (block: Blockly.Block | null | undefined) => !!variableAt(block);

export function editVariable(block: Blockly.BlockSvg) {
  const found = variableAt(block);
  if (!found) return;
  const { workspace } = block;
  if ("name" in found)
    return blocksHost.editVariable?.(scriptOfWorkspace.get(workspace)!, found.name);
  // After the menu has closed and given focus back, which would close the editor again.
  setTimeout(() => editField(workspace, found.field));
}

/** Opens a field's editor, scrolling to its block first. */
export function editField(workspace: Blockly.WorkspaceSvg, field: Blockly.Field) {
  const block = field.getSourceBlock();
  if (!(block instanceof Blockly.BlockSvg) || block.isDeadOrDying()) return;
  workspace.scrollBoundsIntoView(block.getBoundingRectangleWithoutChildren());
  Blockly.getFocusManager().focusNode(block);
  field.showEditor();
}

const status = kept(import.meta.hot, "status", () => ({ ready: false }));

export function setup() {
  if (status.ready || Blockly.ContextMenuRegistry.registry.getItem("sprocket_add_here")) return;
  // The locale goes first: without it, Blockly can't even label a new workspace.
  const { default: _, ...messages } = En;
  Blockly.setLocale(messages);
  applyMenuMessages();
  registerSelectionShortcuts();
  installArrange();
  registerRenderer();
  installRenderQueue();
  installTextWidthFix();
  installDropdownArrow();
  installBlockSwitching();
  installSelectionMenu();
  installKeptSelection();
  installDropdownPress();
  registerBlocks();
  installBlocklyChrome();
  installWrapping();
  installTargeting();
  // Blockly leaves keyboard mode (and its focus rings) only when a drag ends; any click should.
  document.addEventListener(
    "pointerdown",
    () => Blockly.keyboardNavigationController.setIsActive(false),
    { capture: true },
  );
  // Blocks lay themselves out as sentences; switching to "external inputs" only breaks that.
  if (Blockly.ContextMenuRegistry.registry.getItem("blockInline"))
    Blockly.ContextMenuRegistry.registry.unregister("blockInline");
  patchContextMenu("workspace", (block, options) => menuTransform.current(block, options));
  registerOwn();
  status.ready = true;
}

const SHORTCUTS = ["sprocket_complete_connection"];
const MENU_ITEMS = [
  "sprocket_run_block",
  "sprocket_edit_variable",
  "sprocket_references",
  "sprocket_rename_symbol",
  "sprocket_convert_call",
  "sprocket_add_below",
  "sprocket_add_inside",
  "sprocket_replace",
  "sprocket_disable",
  "sprocket_view_in",
  "sprocket_add_here",
  "sprocket_create_local",
  "sprocket_create_script",
  "sprocket_create_saved",
  "sprocket_menu_edit",
  "sprocket_menu_symbol",
  "sprocket_menu_structure",
  "sprocket_menu_debug",
  "sprocket_menu_help",
  "sprocket_menu_history",
  "sprocket_menu_arrange",
];

// Patched in once; a hot update swaps the transform instead of wrapping the menu again.
const menuTransform = kept(import.meta.hot, "menuTransform", () => ({
  current: (_block: Blockly.BlockSvg, options: MenuOption[] | null) => options,
}));

// What this module puts in Blockly's registries, so a hot update can take it out and redo it.
function registerOwn() {
  // A hot update can run this without the old module's dispose (a remounted route re-imports it).
  unregisterOwn();
  const { registry } = Blockly.ShortcutRegistry;
  const { KeyCodes } = Blockly.utils;
  const editable = (workspace: Blockly.WorkspaceSvg) =>
    !workspace.isReadOnly() && !workspace.isFlyout && openers.has(workspace);

  // Enter or Space on an empty connection inserts there. Other focus targets fall through to Blockly.
  registry.register({
    name: "sprocket_complete_connection",
    preconditionFn: editable,
    callback: (workspace, e) => {
      const node = Blockly.getFocusManager().getFocusedNode();
      if (!(node instanceof Blockly.RenderedConnection)) return false;
      const [here] = placementsAtConnection(node);
      if (!here) return false;
      e.preventDefault();
      return openAt(workspace, here);
    },
    keyCodes: [KeyCodes.ENTER, KeyCodes.SPACE],
    allowCollision: true,
  });

  const { ContextMenuRegistry } = Blockly;
  const remove = ContextMenuRegistry.registry.getItem("blockDelete");
  if (remove) {
    remove.displayText = (scope) =>
      scope.block instanceof Blockly.BlockSvg ? deleteLabel(doomed(new Set([scope.block]))) : "";
    remove.callback = ({ block }) => {
      if (!(block instanceof Blockly.BlockSvg)) return;
      block.workspace.cancelCurrentGesture();
      deleteSelection(block.workspace, new Set([block]));
    };
  }
  const removeAll = ContextMenuRegistry.registry.getItem("workspaceDelete");
  if (removeAll) {
    removeAll.displayText = (scope) =>
      scope.workspace ? deleteAllLabel(realBlockCount(deletableBlocks(scope.workspace))) : "";
    removeAll.callback = (scope) => {
      const workspace = scope.workspace;
      if (!workspace) return;
      workspace.cancelCurrentGesture();
      const blocks = deletableBlocks(workspace);
      const count = realBlockCount(blocks);
      const clear = () => {
        Blockly.Events.setGroup(true);
        try {
          for (const block of blocks)
            if (!block.isDeadOrDying()) (block as Blockly.BlockSvg).dispose(false, true);
        } finally {
          Blockly.Events.setGroup(false);
        }
      };
      if (count < 2) clear();
      else Blockly.dialog.confirm(`Delete all ${count} blocks?`, (ok) => ok && clear());
    };
  }
  const duplicate = ContextMenuRegistry.registry.getItem("blockDuplicate");
  if (duplicate) {
    duplicate.callback = (scope, opened) => {
      if (scope.block instanceof Blockly.BlockSvg) duplicateStack(scope.block, opened);
    };
  }
  ContextMenuRegistry.registry.register({
    id: "sprocket_edit_variable",
    scopeType: ContextMenuRegistry.ScopeType.BLOCK,
    weight: 9,
    displayText: "Edit Variable…",
    preconditionFn: (scope) => (canEditVariable(scope.block) ? "enabled" : "hidden"),
    callback: (scope) => editVariable(scope.block!),
  });
  for (const [kind, displayText, weight] of [
    ["local", "Create Local Variable", 9.01],
    ["script", "Create Script Variable", 9.02],
    ["saved", "Create Saved Variable", 9.03],
  ] as const)
    ContextMenuRegistry.registry.register({
      id: `sprocket_create_${kind}`,
      scopeType: ContextMenuRegistry.ScopeType.BLOCK,
      weight,
      displayText,
      preconditionFn: ({ block }) =>
        block &&
        !block.workspace.isReadOnly() &&
        missingVariable(block) &&
        (kind !== "local" || statementAround(block))
          ? "enabled"
          : "hidden",
      // After the menu gives focus back, which would close the new value's box.
      callback: ({ block }) => void setTimeout(() => createMissing(block!, kind)),
    });
  const symbolIn = (block: Blockly.BlockSvg | undefined) => {
    const scriptId = block && !block.isInFlyout && scriptOfWorkspace.get(block.workspace);
    return scriptId ? { scriptId, blockId: block.id } : undefined;
  };
  for (const [id, displayText, run] of [
    ["sprocket_references", "Find All References", "findReferences"],
    ["sprocket_rename_symbol", "Rename Symbol…", "renameSymbol"],
  ] as const)
    ContextMenuRegistry.registry.register({
      id,
      scopeType: ContextMenuRegistry.ScopeType.BLOCK,
      weight: 9.1,
      displayText,
      preconditionFn: (scope) => {
        const at = symbolIn(scope.block);
        return at && blocksHost.hasSymbol?.(at.scriptId, at.blockId) ? "enabled" : "hidden";
      },
      callback: (scope) => {
        const at = symbolIn(scope.block);
        if (at) blocksHost[run]?.(at.scriptId, at.blockId);
      },
    });
  ContextMenuRegistry.registry.register({
    id: "sprocket_convert_call",
    scopeType: ContextMenuRegistry.ScopeType.BLOCK,
    weight: -9,
    displayText: (scope) =>
      otherForm(scope.block) === "sp_call" ? "Convert to Value" : "Convert to Statement",
    preconditionFn: (scope) => (otherForm(scope.block) ? "enabled" : "hidden"),
    callback: (scope) => {
      const block = scope.block!;
      convertCall(block, otherForm(block)!);
    },
  });
  ContextMenuRegistry.registry.register({
    id: "sprocket_add_below",
    scopeType: ContextMenuRegistry.ScopeType.BLOCK,
    weight: -10,
    displayText: "Insert Block Below…",
    preconditionFn: (scope) =>
      scope.block?.nextConnection && !scope.block.isInFlyout ? "enabled" : "hidden",
    callback: (scope) => {
      const block = scope.block!;
      openAt(block.workspace, statementPlacement(block.nextConnection!));
    },
  });
  const emptyMouth = (block: Blockly.BlockSvg | undefined) =>
    block?.inputList.find(
      (input) =>
        input.type === Blockly.inputs.inputTypes.STATEMENT && !input.connection?.targetBlock(),
    );
  ContextMenuRegistry.registry.register({
    id: "sprocket_add_inside",
    scopeType: ContextMenuRegistry.ScopeType.BLOCK,
    weight: -11,
    displayText: "Insert Block Inside…",
    preconditionFn: (scope) =>
      emptyMouth(scope.block) && !scope.block!.isInFlyout ? "enabled" : "hidden",
    callback: (scope) => {
      const connection = emptyMouth(scope.block)!.connection!;
      openAt(scope.block!.workspace, statementPlacement(connection));
    },
  });
  ContextMenuRegistry.registry.register({
    id: "sprocket_replace",
    scopeType: ContextMenuRegistry.ScopeType.BLOCK,
    weight: -12,
    displayText: "Replace Block…",
    preconditionFn: (scope) =>
      scope.block?.outputConnection?.targetConnection &&
      !scope.block.isShadow() &&
      !scope.block.isInFlyout
        ? "enabled"
        : "hidden",
    callback: (scope) => {
      const block = scope.block!;
      const [replace] = placementsAtBlock(block);
      if (replace) openAt(block.workspace, replace);
    },
  });
  ContextMenuRegistry.registry.register({
    id: "sprocket_disable",
    scopeType: ContextMenuRegistry.ScopeType.BLOCK,
    weight: 26,
    displayText: (scope) => disableLabel([scope.block!]),
    preconditionFn: (scope) =>
      scope.block && disableTargets([scope.block]).length ? "enabled" : "hidden",
    callback: (scope) => toggleDisabled([scope.block!]),
  });
  // A script's file type says what its code is, so there's one view to go to, not a choice.
  ContextMenuRegistry.registry.register({
    id: "sprocket_view_in",
    scopeType: ContextMenuRegistry.ScopeType.BLOCK,
    weight: 41,
    displayText: "View Code",
    preconditionFn: (scope) =>
      scope.block &&
      !scope.block.isInFlyout &&
      scriptOfWorkspace.has(scope.block.workspace) &&
      viewLanguages().some((l) => l.id === TYPESCRIPT)
        ? "enabled"
        : "hidden",
    callback: (scope) => viewBlockAs(scope.block!, TYPESCRIPT),
  });
  ContextMenuRegistry.registry.register({
    id: "sprocket_run_block",
    scopeType: ContextMenuRegistry.ScopeType.BLOCK,
    weight: 41,
    displayText: ({ block }) =>
      blocksHost.runsBlock?.(block!) ? "Stop Block" : isEvent(block!) ? "Run Event" : "Run Block",
    preconditionFn: ({ block }) => {
      const scriptId = block && scriptOfWorkspace.get(block.workspace);
      if (!scriptId || !canRunBlock(block)) return "hidden";
      return blocksHost.isRunning?.(scriptId) ? "enabled" : "disabled";
    },
    callback: ({ block }) =>
      blocksHost.runBlock?.(scriptOfWorkspace.get(block!.workspace)!, block!),
  });
  ContextMenuRegistry.registry.register({
    id: "sprocket_add_here",
    scopeType: ContextMenuRegistry.ScopeType.WORKSPACE,
    weight: -10,
    displayText: "Add Block Here…",
    preconditionFn: (scope) =>
      scope.workspace && openers.has(scope.workspace) ? "enabled" : "hidden",
    callback: (scope, _open, _select, location) => {
      const workspace = scope.workspace!;
      const at = Blockly.utils.svgMath.screenToWsCoordinates(workspace, location);
      openAdd(workspace, at, { x: location.x, y: location.y });
    },
  });
  groupMenus();
  menuTransform.current = (block, options) => grouped(options, block);
}

function unregisterOwn() {
  for (const name of SHORTCUTS)
    if (Blockly.ShortcutRegistry.registry.getRegistry()[name])
      Blockly.ShortcutRegistry.registry.unregister(name);
  for (const id of MENU_ITEMS)
    if (Blockly.ContextMenuRegistry.registry.getItem(id))
      Blockly.ContextMenuRegistry.registry.unregister(id);
}

function viewBlockAs(block: Blockly.BlockSvg, view: string) {
  const at = { scriptId: scriptOfWorkspace.get(block.workspace)!, blockId: block.id };
  blocksHost.viewBlockIn?.(view, at);
}

// Registry items can't carry a submenu, so it's added to the generated option.
// Menus in groups, as in scratch-gui: editing first, then its symbol and code, then structure, then debugging.
const MENU_WEIGHTS: Record<string, number> = {
  sprocket_create_local: 1,
  sprocket_create_script: 2,
  sprocket_create_saved: 3,
  sprocket_menu_edit: 8,
  blockDuplicate: 10,
  blockCopyToStorage: 11,
  blockComment: 12,
  blockDelete: 13,
  sprocket_menu_symbol: 14,
  sprocket_edit_variable: 15,
  sprocket_rename_symbol: 16,
  sprocket_references: 17,
  sprocket_view_in: 18,
  sprocket_menu_structure: 20,
  sprocket_replace: 21,
  sprocket_add_below: 22,
  sprocket_add_inside: 23,
  sprocket_convert_call: 24,
  blockCollapseExpand: 25,
  sprocket_disable: 26,
  sprocket_menu_debug: 40,
  sprocket_run_block: 41,
  sprocket_menu_help: 50,
  blockHelp: 51,

  sprocket_add_here: 10,
  blockPasteFromStorage: 11,
  sprocket_menu_history: 20,
  undoWorkspace: 21,
  redoWorkspace: 22,
  sprocket_menu_arrange: 30,
  cleanWorkspace: 31,
  collapseWorkspace: 32,
  expandWorkspace: 33,
  workspaceDelete: 34,
};

/** Puts registered items (some come from plugins, later) at their place in the groups. */
export function weighMenuItems() {
  const { registry } = Blockly.ContextMenuRegistry;
  for (const [id, weight] of Object.entries(MENU_WEIGHTS)) {
    const item = registry.getItem(id);
    if (item) item.weight = weight;
  }
}

function groupMenus() {
  const { ContextMenuRegistry } = Blockly;
  const { BLOCK, WORKSPACE } = ContextMenuRegistry.ScopeType;
  const dividers = [
    ["sprocket_menu_edit", BLOCK],
    ["sprocket_menu_symbol", BLOCK],
    ["sprocket_menu_structure", BLOCK],
    ["sprocket_menu_debug", BLOCK],
    ["sprocket_menu_help", BLOCK],
    ["sprocket_menu_history", WORKSPACE],
    ["sprocket_menu_arrange", WORKSPACE],
  ] as const;
  for (const [id, scopeType] of dividers)
    ContextMenuRegistry.registry.register({ id, scopeType, weight: 0, separator: true });
  weighMenuItems();
}

// Items a block adds itself (inputs, signatures, "Change to") carry no id; they join the structure group.
export function grouped(options: MenuOption[] | null, block?: Blockly.Block) {
  if (!options) return options;
  const divider = (o?: MenuOption) => !o || ("separator" in o && !!o.separator);
  if (block)
    for (const o of options)
      if ("id" in o && o.id && !o.enabled) Object.assign(o, { disabledWhy: whyOff(o.id, block) });
  const registered = options.filter((o) => "id" in o && o.id);
  const own = options.filter((o) => !("id" in o && o.id) && !divider(o));
  const at = registered.findIndex((o) => "id" in o && o.id === "sprocket_menu_debug");
  registered.splice(at < 0 ? registered.length : at, 0, ...own);
  const menu = registered.filter((o, i) => !divider(o) || !divider(registered[i - 1]));
  if (divider(menu.at(-1))) menu.pop();
  // After making a variable, what uses it usually comes next.
  const insert = menu.findIndex((o) => "id" in o && o.id === "sprocket_add_below");
  const creates = menu.some((o) => "id" in o && o.id === "sprocket_create_script");
  if (insert > 0 && isVariableStatement(block) && !creates)
    menu.unshift(...menu.splice(insert, 1), { separator: true });
  return menu.filter((o, i) => !divider(o) || !divider(menu[i - 1]));
}

if (import.meta.hot) {
  // Its own edits apply in place; @sprocket/ui/blockly patches Blockly once, so its edits reload.
  import.meta.hot.accept();
  import.meta.hot.accept("@sprocket/ui/blockly", () => location.reload());
  import.meta.hot.dispose(unregisterOwn);
  if (status.ready) {
    applyMenuMessages();
    registerOwn();
    // The themes are kept, so a palette edit colors them again here.
    recolor();
    for (const [name, theme] of Object.entries(themes))
      theme.setComponentStyle("workspaceBackgroundColour", PALETTES[name as BlockTheme].workspace);
    for (const workspace of live) workspace.setTheme(workspace.getTheme());
  }
}
