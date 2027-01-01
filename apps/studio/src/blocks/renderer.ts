import * as Blockly from "blockly/core";
import { kept, keptClass } from "../hot.ts";
import { isStartIcon, syncBlockIcon, watchBlockIcons } from "./blockIcons.ts";
import { reloadCanvases } from "./canvases.ts";
import { LITERALS, PARAM, type FunctionExtra } from "./serialize.ts";

const { svgPaths } = Blockly.utils;
type Measurable = Blockly.blockRendering.Measurable;
type FieldMeasurable = Blockly.blockRendering.Field;

const DEFINE = "sp_function";
const GLOBAL = "sp_global";
const CORNER = 16;
const BOX_PAD = 8;
// Wider on the left so the name's highlight doesn't touch the box's edge.
const BOX_PAD_LEFT = 14;
const BOX_MARGIN = 6;
const BOX_CORNER = 4;
const NOTCH_GAP = 2;

type SignatureShape = "stack" | "round" | "hexagon";

function signatureShape(block: Blockly.BlockSvg): SignatureShape {
  const extra: Partial<FunctionExtra> | undefined = Reflect.get(block, "extra");
  const returns = extra?.returns;
  if (!returns || returns.kind === "void") return "stack";
  return returns.kind === "boolean" ? "hexagon" : "round";
}

// Reporter ends are wider than the stack box's corners; this keeps text clear of them.
const REPORTER_PAD = 8;
const SLOT_PAD = 10;
// scratch-blocks: a slot is at least 10 grid units wide and 8 tall.
export const SLOT_MIN_RATIO = 10 / 8;

const isField = (elem: Measurable | null): elem is FieldMeasurable =>
  !!elem && Blockly.blockRendering.Types.isField(elem);

const isParamSlot = (elem: Measurable | null) =>
  !!elem &&
  Blockly.blockRendering.Types.isInlineInput(elem) &&
  (elem as Blockly.blockRendering.InputConnection).input.getSourceBlock().type === DEFINE;

const inSignature = (elem: Measurable | null) =>
  isParamSlot(elem) ||
  (isField(elem) &&
    elem.field.getSourceBlock()?.type === DEFINE &&
    !isStartIcon(elem.field) &&
    !isDefineLabel(elem));

const isNameField = (elem: Measurable) => isField(elem) && elem.field.name === "NAME";

function isDefineLabel(elem: FieldMeasurable) {
  const input = elem.parentInput;
  return input.name === "SIGNATURE" && input.fieldRow.find((f) => !isStartIcon(f)) === elem.field;
}

class Info extends Blockly.zelos.RenderInfo {
  // A script variable is not an event: Blockly only skips the hat for an explicit non-"cap" value.
  protected override createRows_() {
    if (this.block_.type === GLOBAL) this.block_.hat = "none";
    super.createRows_();
  }

  private label: number | undefined;

  private labelWidth() {
    if (this.label !== undefined) return this.label;
    this.label = 0;
    for (const row of this.rows)
      for (const elem of row.elements)
        if (isField(elem) && isDefineLabel(elem)) return (this.label = elem.width);
    return 0;
  }

  override getInRowSpacing_(prev: Measurable | null, next: Measurable | null) {
    const base = super.getInRowSpacing_(prev, next);
    if (this.block_.type !== DEFINE) return base;
    // The name draws no outline, so its own padding counts toward the box's.
    const extra = signatureShape(this.block_) === "stack" ? 0 : REPORTER_PAD;
    if (isField(prev) && isDefineLabel(prev) && next)
      return base + BOX_PAD + BOX_PAD_LEFT + extra - this.constants_.FIELD_BORDER_RECT_X_PADDING;
    if (!prev && inSignature(next)) {
      const label = this.labelWidth();
      return label && !isDefineLabel(next as FieldMeasurable)
        ? base + label + this.constants_.MEDIUM_PADDING + BOX_PAD + BOX_PAD_LEFT + extra
        : base;
    }
    if (inSignature(prev) && !next) return base + BOX_PAD + extra;
    return base;
  }

  // A round reporter is at least a short oval, so short names stay easy to grab.
  override computeBounds_() {
    super.computeBounds_();
    const shape = this.outputConnection?.shape as { type?: number } | undefined;
    if (shape?.type !== this.constants_.SHAPES.ROUND) return;
    const height = this.rows.reduce((sum, row) => sum + row.height, 0);
    const extra = height * SLOT_MIN_RATIO - this.width;
    if (extra <= 0) return;
    for (const row of this.rows) {
      const first = row.elements[0];
      const last = row.elements.at(-1);
      if (!Blockly.blockRendering.Types.isInputRow(row) || !first || !last || first === last)
        continue;
      first.width += extra / 2;
      last.width += extra / 2;
      row.width += extra;
    }
    this.width += extra;
    this.widthWithChildren += extra;
  }

  // Zelos keeps a slot at least as wide as its two round ends plus a minimum, so a one-digit
  // number is a long oval. Scratch's hugs the value, down to a short oval like scratch-blocks.
  protected override finalizeHorizontalAlignment_() {
    super.finalizeHorizontalAlignment_();
    const shape = this.outputConnection?.shape as { type?: number } | undefined;
    const typed = LITERALS.has(this.block_.type);
    if ((!this.block_.isShadow() && !typed) || shape?.type !== this.constants_.SHAPES.ROUND) return;
    const fields = this.rows.flatMap((row) => row.elements.filter(isField));
    if (fields.length !== 1) return;
    const target = Math.max(this.height * SLOT_MIN_RATIO, fields[0]!.width + 2 * SLOT_PAD);
    const cut = this.width - target;
    if (cut <= 0) return;
    for (const row of this.rows) {
      if (Blockly.blockRendering.Types.isInputRow(row)) {
        row.elements[0]!.width -= cut / 2;
        row.elements.at(-1)!.width -= cut / 2;
      } else if (Blockly.blockRendering.Types.isTopOrBottomRow(row) && row.elements[1]) {
        row.elements[1].width -= cut;
      }
      row.width -= cut;
      row.widthWithConnectedBlocks -= cut;
    }
    this.width -= cut;
    this.widthWithChildren -= cut;
    this.rightSide!.xPos -= cut;
  }

  // A hexagon keeps the same room beside a round value as beside a dropdown, less than Zelos leaves.
  protected override getNegativeSpacing_(elem: Measurable) {
    const { SHAPES, GRID_UNIT } = this.constants_;
    const outer = this.outputConnection?.shape as { type?: number } | undefined;
    // A slot shorter than the block keeps as much room at the sides as above and below it.
    if (outer?.type === SHAPES.ROUND && this.inputRows.length === 1) {
      const inner = Blockly.blockRendering.Types.isInlineInput(elem)
        ? (elem as Blockly.blockRendering.InlineInput).connectedBlock
        : null;
      if (inner?.getOutputShape() === SHAPES.ROUND)
        return this.outputConnection!.width - Math.max(GRID_UNIT, (this.height - inner.height) / 2);
    }
    if (outer?.type !== SHAPES.HEXAGONAL || this.inputRows.length > 1)
      return super.getNegativeSpacing_(elem);
    const { width } = this.outputConnection!;
    const nested = width - 4.5 * GRID_UNIT;
    if (isField(elem) && elem.field instanceof Blockly.FieldDropdown) return nested;
    if (Blockly.blockRendering.Types.isInlineInput(elem)) {
      const { connectedBlock } = elem as Blockly.blockRendering.InlineInput;
      if (connectedBlock?.getOutputShape() === SHAPES.ROUND) return nested;
    }
    return super.getNegativeSpacing_(elem);
  }

  override getSpacerRowHeight_(prev: Blockly.blockRendering.Row, next: Blockly.blockRendering.Row) {
    const base = super.getSpacerRowHeight_(prev, next);
    if (this.block_.type !== DEFINE) return base;
    const signature = (row: Blockly.blockRendering.Row) => row.elements.some(inSignature);
    const tab = Blockly.blockRendering.Types.isBottomRow(next)
      ? (this.constants_.NOTCH as Blockly.blockRendering.Notch).height + BOX_MARGIN
      : 0;
    return base + (signature(prev) ? BOX_MARGIN + tab : 0) + (signature(next) ? BOX_MARGIN : 0);
  }
}

/** The fill of something nested in a block: its signature box, dropdowns and name boxes. */
export function nestedFill(block: Blockly.BlockSvg): string {
  const { colourPrimary, colourSecondary, colourTertiary } = block.style;
  // Dark blocks share one gray secondary; a tint of the block's own color reads as nested.
  if (block.workspace.getTheme().name !== "sprocket-dark") return colourSecondary;
  return Blockly.utils.colour.blend(colourTertiary, colourPrimary, 0.25) ?? colourPrimary;
}

const boxes = kept(import.meta.hot, "boxes", () => new WeakMap<Blockly.BlockSvg, SVGPathElement>());

class Drawer extends Blockly.zelos.Drawer {
  override draw() {
    super.draw();
    if (this.block_.type === DEFINE) this.drawSignatureBox();
  }

  // A boxy top in place of the round hat, so definitions don't read as events.
  protected override drawTop_() {
    if (this.block_.type !== DEFINE) return super.drawTop_();
    const top = this.info_.topRow;
    this.outlinePath_ +=
      svgPaths.moveBy(top.xPos, CORNER) +
      svgPaths.arc("a", "0 0,1", CORNER, svgPaths.point(CORNER, -CORNER)) +
      svgPaths.lineOnAxis("h", top.width - 2 * CORNER) +
      svgPaths.arc("a", "0 0,1", CORNER, svgPaths.point(CORNER, CORNER)) +
      svgPaths.lineOnAxis("V", Math.max(CORNER, top.height));
  }

  // The box's top notch dips into the name's outline: its top edge stops at the notch, and its
  // left side runs straight up, with no corner.
  private gapUnderNotch(notchLeft: number | null, notchWidth: number) {
    for (const row of this.info_.rows)
      for (const elem of row.elements) {
        if (!isField(elem) || !isNameField(elem)) continue;
        const rect = elem.field.getSvgRoot()?.querySelector<SVGRectElement>(".blocklyFieldRect");
        if (!rect) continue;
        if (notchLeft === null) {
          rect.style.strokeDasharray = "";
          continue;
        }
        const [w, h, r] = ["width", "height", "rx"].map((a) => Number(rect.getAttribute(a)) || 0);
        const perimeter = 2 * (w + h) - 8 * r + 2 * Math.PI * r;
        // The stroke starts after the top-left corner and ends with it.
        const skip = notchLeft + notchWidth + NOTCH_GAP - (elem.xPos + r);
        const drawn = perimeter - skip - (Math.PI * r) / 2;
        rect.style.strokeDasharray = `0 ${skip} ${drawn} ${perimeter}`;
      }
  }

  private drawSignatureBox() {
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (const row of this.info_.rows)
      for (const elem of row.elements) {
        if (!inSignature(elem)) continue;
        const outline = isNameField(elem) ? this.constants_.FIELD_BORDER_RECT_X_PADDING : 0;
        left = Math.min(left, elem.xPos + outline);
        right = Math.max(right, elem.xPos + elem.width);
        top = Math.min(top, row.yPos);
        bottom = Math.max(bottom, row.yPos + row.height);
      }
    const block = this.block_;
    let box = boxes.get(block);
    if (!Number.isFinite(left)) return box?.remove();
    if (!box) {
      box = Blockly.utils.dom.createSvgElement(Blockly.utils.Svg.PATH, {
        class: "sp-signature-box",
      });
      boxes.set(block, box);
    }
    const { svgPath } = block.pathObject;
    if (box.previousSibling !== svgPath) svgPath.after(box);

    const notch = this.constants_.NOTCH as Blockly.blockRendering.Notch;
    const offset = this.constants_.NOTCH_OFFSET_LEFT;
    const shape = signatureShape(block);
    const pad = shape === "stack" ? 0 : REPORTER_PAD;
    const x = left - BOX_PAD_LEFT - pad;
    const y = top - BOX_MARGIN;
    const width = right + BOX_PAD + pad - x;
    const height = bottom + BOX_MARGIN - y;
    const r = BOX_CORNER;
    const arc = (dx: number, dy: number) => svgPaths.arc("a", "0 0,1", r, svgPaths.point(dx, dy));
    box.dataset.shape = shape;
    this.gapUnderNotch(shape === "stack" ? x + offset : null, notch.width);
    if (shape !== "stack") box.setAttribute("d", reporterPath(shape, x, y, width, height));
    else
      box.setAttribute(
        "d",
        svgPaths.moveBy(x, y + r) +
          arc(r, -r) +
          svgPaths.lineOnAxis("h", offset - r) +
          notch.pathLeft +
          svgPaths.lineOnAxis("H", x + width - r) +
          arc(r, r) +
          svgPaths.lineOnAxis("v", height - 2 * r) +
          arc(-r, r) +
          svgPaths.lineOnAxis("H", x + offset + notch.width) +
          notch.pathRight +
          svgPaths.lineOnAxis("H", x + r) +
          arc(-r, -r) +
          "z",
      );
    box.setAttribute("fill", nestedFill(block));
    box.setAttribute("stroke", block.style.colourTertiary);
  }
}

const MAX_END = 20;

function reporterPath(shape: "round" | "hexagon", x: number, y: number, w: number, h: number) {
  const end = Math.min(h / 2, MAX_END);
  if (shape === "hexagon")
    return (
      svgPaths.moveBy(x, y + h / 2) +
      svgPaths.lineTo(end, -h / 2) +
      svgPaths.lineOnAxis("h", w - 2 * end) +
      svgPaths.lineTo(end, h / 2) +
      svgPaths.lineTo(-end, h / 2) +
      svgPaths.lineOnAxis("h", -(w - 2 * end)) +
      "z"
    );
  const arc = (dx: number, dy: number) => svgPaths.arc("a", "0 0,1", end, svgPaths.point(dx, dy));
  return (
    svgPaths.moveBy(x, y + end) +
    arc(end, -end) +
    svgPaths.lineOnAxis("h", w - 2 * end) +
    arc(end, end) +
    svgPaths.lineOnAxis("v", h - 2 * end) +
    arc(-end, end) +
    svgPaths.lineOnAxis("h", -(w - 2 * end)) +
    arc(-end, -end) +
    "z"
  );
}

// Blockly recolors blocks on a theme change without drawing them again; the box follows.
class PathObject extends Blockly.zelos.PathObject {
  // Grayed by `.sp-disabled` instead of Blockly's crosshatch, which hides the block's color.
  protected override updateDisabled_(disabled: boolean) {
    this.setClass_("blocklyDisabled", disabled);
    this.setClass_("sp-disabled", disabled);
  }
  override applyColour(block: Blockly.BlockSvg) {
    super.applyColour(block);
    const off = !block.previousConnection && !block.outputConnection && !block.isEnabled();
    this.setClass_("sp-disabled-script", off);
    // A parameter is a shadow, which Blockly fills like a slot; it's colored like its block.
    if (block.type === PARAM) {
      this.svgPath.setAttribute("fill", block.style.colourPrimary);
      this.svgPath.setAttribute("stroke", block.style.colourTertiary);
    }
    this.svgPath.style.setProperty("--sp-path-fill", this.svgPath.getAttribute("fill"));
    const box = boxes.get(block);
    if (!box) return;
    box.setAttribute("fill", nestedFill(block));
    box.setAttribute("stroke", block.style.colourTertiary);
  }
}

// Zelos shapes a statement's slot from its type check, which ours don't set, so its drop
// highlight was always round; the hole in it already has the slot's shape.
class Constants extends Blockly.zelos.ConstantProvider {
  override shapeFor(connection: Blockly.RenderedConnection) {
    if (connection.type === Blockly.ConnectionType.INPUT_VALUE) {
      const shape = connection.targetBlock()?.getOutputShape();
      if (shape === this.SHAPES.HEXAGONAL && this.HEXAGONAL) return this.HEXAGONAL;
      if (shape === this.SHAPES.ROUND && this.ROUNDED) return this.ROUNDED;
    }
    return super.shapeFor(connection);
  }
}

// Kept, so a hot update reaches the renderer and constants open canvases already made.
const KeptConstants = keptClass(import.meta.hot, "Constants", Constants);

class Renderer extends Blockly.zelos.Renderer {
  protected override makeConstants_() {
    return new KeptConstants();
  }
  // Keeps zelos' class name, so its CSS (and ours) still applies.
  override getClassName() {
    return "zelos-renderer";
  }
  override makePathObject(root: SVGElement, style: Blockly.Theme.BlockStyle) {
    return new PathObject(root, style, this.getConstants() as Blockly.zelos.ConstantProvider);
  }
  protected override makeRenderInfo_(block: Blockly.BlockSvg) {
    syncBlockIcon(block);
    return new Info(this, block);
  }
  protected override makeDrawer_(block: Blockly.BlockSvg, info: Blockly.blockRendering.RenderInfo) {
    return new Drawer(block, info as Info);
  }
}

export const RENDERER = "sprocket";

const KeptRenderer = keptClass(import.meta.hot, "Renderer", Renderer);

export function registerRenderer() {
  watchBlockIcons();
  if (!Blockly.registry.hasItem(Blockly.registry.Type.RENDERER, RENDERER))
    Blockly.blockRendering.register(RENDERER, KeptRenderer);
}

if (import.meta.hot) {
  import.meta.hot.accept();
  if (Blockly.registry.hasItem(Blockly.registry.Type.RENDERER, RENDERER)) reloadCanvases();
}
