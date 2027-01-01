import {
  keyOptions,
  matchKey,
  arityOf,
  blockParts,
  builtins,
  codeName,
  copyNamed,
  copyParams,
  extensions,
  type Extension,
  describeType,
  fitsMenu,
  isMenu,
  isTextLike,
  knownValues,
  labelOf,
  type ValueSet,
  EASES,
  FRAME_PARAMS,
  SELF,
  startingDefault,
  type BinaryOp,
  type ClassDecl,
  type FieldDefinition,
  type Param,
  type Program,
  type SceneInfo,
  type SceneNodeInfo,
  type Type,
  types,
  findExtension,
} from "@sprocket/lang";
import * as Blockly from "blockly/core";
import { FieldAngle } from "@blockly/field-angle";
import { FieldColour } from "@blockly/field-colour";
import { FieldMultilineInput } from "@blockly/field-multilineinput";
import { FieldSlider } from "@blockly/field-slider";
import type { MenuExtras } from "@sprocket/ui/blockly";
import {
  defaultValue,
  typeChoices,
  typeLabel as typeChoiceLabel,
  typeMatches,
} from "../project/refactor.ts";
import { declarationOf, inputSource, sourceNamed, type InputSource } from "./variables.ts";
import { getSetting, onSettingsChange } from "../settings.ts";
import { onExtensionRegistered } from "../extensions/blockHook.ts";
import { variableKind } from "../extensions/variableKinds.ts";
import { modifierField, modifierOfPath, transitions } from "../project/model.ts";
import { FieldIcon } from "./icons.ts";
import { reloadCanvases } from "./canvases.ts";
import { kept } from "../hot.ts";
import { nestedFill, SLOT_MIN_RATIO } from "./renderer.ts";
import { appWords, blockTooltip } from "./descriptions.ts";
import { callCategory, CATEGORY_NAMES, PALETTES, shadesOf, type BlockTheme } from "./palette.ts";
import {
  extensionType,
  HOLE,
  PARAM,
  SCENE_MENU,
  soundMenu,
  CHOICE,
  BLANK,
  choiceMenu,
  subsceneMenu,
  type ChoiceExtra,
  type BlockState,
  lineage,
  MISSING,
  LITERALS,
  chains,
  value as valueState,
  type ArgsExtra,
  type BinaryExtra,
  type CallExtra,
  type ClassExtra,
  type FunctionExtra,
  type IfExtra,
  type LetExtra,
  type ListExtra,
  type RecordExtra,
  type SpawnExtra,
  type ForeverExtra,
  type ReturnExtra,
  type SignalExtra,
  type Stateful,
  ANY,
} from "./serialize.ts";

export const SHAPE = { hexagon: 1, round: 2 } as const;

export interface BlockColors {
  primary: string;
  tertiary: string;
}

const FILLED_STYLE = /_(literal|slot)$/;

/** The colors of a block's popups. A value or menu slot is filled white, so it uses its category's. */
export function blockColors(block: Blockly.Block | null): BlockColors | undefined {
  const { style, workspace } = (block ?? {}) as Partial<Blockly.BlockSvg>;
  if (!style || !block) return undefined;
  const category =
    workspace?.getTheme().blockStyles[block.getStyleName().replace(FILLED_STYLE, "")];
  const { colourPrimary, colourTertiary } = category ?? style;
  return { primary: colourPrimary, tertiary: colourTertiary };
}

export interface DropdownRequest {
  colors?: BlockColors;
  options: { label: string; value: string; keywords?: string[]; detail?: string; image?: string }[];
  /** Ranks an option for a query; lower is better, null hides it. */
  match?: (value: string, query: string) => number | null;
  value: string;
  anchor: Element;
  pick: (value: string) => void;
  done: (restore: boolean) => void;
}

export interface ParamRequest {
  colors?: BlockColors;
  param: Param;
  /** The other inputs' names, which this one can't take. */
  taken: string[];
  anchor: () => Element | null;
  stacked: boolean;
  /** An event's parameter: the signal sets its type, so only the name can change. */
  fixed?: boolean;
  /** Always there with this name and type, like every frame's `delta`: what it is. */
  about?: string;
  /** Optional inputs come last, so only the one at the boundary can gain or lose a default. */
  canToggleDefault: boolean;
  canMoveBack: boolean;
  canMoveForward: boolean;
  set: (param: Param) => void;
  move: (by: -1 | 1) => void;
  remove: () => void;
  done: (restore: boolean) => void;
}

interface EditorHooks {
  fillSlot: (connection: Blockly.Connection) => void;
  openDropdown: (request: DropdownRequest) => void;
  editParam?: (request: ParamRequest) => void;
  /** A script variable's value: live while the app runs, otherwise what it starts as. */
  variableValue?: (name: string) => string | undefined;
  program: () => Program;
  scene: () => SceneInfo;
}

// A hot update runs this module again while importers keep the old exports, so both share these.

const hooks = kept(import.meta.hot, "hooks", () => new WeakMap<Blockly.Workspace, EditorHooks>());

export function setEditorHooks(workspace: Blockly.Workspace, editorHooks: EditorHooks) {
  hooks.set(workspace, editorHooks);
}

export function programOf(block: Blockly.Block | null): Program | undefined {
  return block ? hooks.get(block.workspace)?.program() : undefined;
}

export function sceneOf(block: Blockly.Block | null): SceneInfo {
  return (block && hooks.get(block.workspace)?.scene()) || { nodes: {} };
}

function fireMutation(block: Blockly.Block, before: unknown, after: unknown) {
  const Change = Blockly.Events.get(Blockly.Events.BLOCK_CHANGE);
  Blockly.Events.fire(
    new Change(block, "mutation", null, JSON.stringify(before), JSON.stringify(after)),
  );
}

type MenuOption = Blockly.ContextMenuRegistry.LegacyContextMenuOption & MenuExtras;

function aboveDelete(
  options: Blockly.ContextMenuRegistry.LegacyContextMenuOption[],
  ...added: MenuOption[]
) {
  const at = options.findIndex((o) => "id" in o && o.id === "blockDelete");
  options.splice(at < 0 ? options.length : at, 0, ...added);
}

// Per-input items name the input, which can be long, so they always sit in a submenu.
function choicesMenu(
  label: string,
  choices: { text: string; callback: () => void }[],
): MenuOption[] {
  if (choices.length === 0) return [];
  return [
    {
      text: label,
      enabled: true,
      callback: () => {},
      submenu: choices.map((c) => ({ ...c, enabled: true })),
    },
  ];
}

function itemText(block: Blockly.Block | null, i: number) {
  const value = !block || block.type === HOLE ? "empty" : block.toString(28).trim() || "empty";
  return `#${i + 1}: ${value}`;
}

/** Outlined in the block's accent color, filled in only on hover: names, dropdowns. */
function colourNested(field: Blockly.Field, rect: SVGRectElement | null) {
  const block = field.getSourceBlock() as Blockly.BlockSvg | null;
  if (!block?.style || !rect) return;
  rect.style.setProperty("--sp-field-stroke", block.style.colourTertiary);
  rect.style.setProperty("--sp-field-fill", nestedFill(block));
}

class NameInput extends Blockly.FieldTextInput {
  override initView() {
    super.initView();
    this.fieldGroup_?.classList.add("sp-name-input", "sp-nested-field");
  }

  override applyColour() {
    super.applyColour();
    colourNested(this, this.borderRect_);
  }
}

// Themed like the other typed-in fields, which are styled by `.blocklyInputField`.
class NoteInput extends FieldMultilineInput {
  // The whole note shows, never cut short with "...".
  override maxDisplayLength = Infinity;

  override initView() {
    super.initView();
    this.fieldGroup_?.classList.add("blocklyInputField");
  }
}

const CHIP_PAD = 10;

const literal = (value: Param["default"]) =>
  typeof value === "string" ? JSON.stringify(value) : String(value);

const chipType = (param: Param) =>
  `: ${typeLabel(param.type)}` +
  (param.default === undefined ? "" : ` = ${literal(param.default)}`);

/** An input or event parameter: drag it out for its name, click it to edit it. */
class ParamChip extends Blockly.FieldLabel {
  constructor(
    private param: Param,
    private readonly open?: (chip: ParamChip) => void,
    // On a parameter block, which draws the oval itself.
    private readonly bare = false,
    private readonly renames = true,
  ) {
    super(param.name + chipType(param));
  }

  show(param: Param) {
    this.param = param;
    this.setValue(param.name + chipType(param));
  }

  override initView() {
    if (!this.bare) this.createBorderRect_();
    this.createTextElement_();
    this.fieldGroup_?.classList.add("blocklyField", "sp-param-chip");
  }

  override applyColour() {
    const block = this.getSourceBlock() as Blockly.BlockSvg | null;
    if (!block?.style || !this.borderRect_) return;
    this.borderRect_.setAttribute("fill", block.style.colourPrimary);
    colourNested(this, this.borderRect_);
  }

  protected override render_() {
    super.render_();
    // The type is quieter than the name; same font, so the measured width still holds.
    const text = this.textElement_;
    if (text) {
      const type = document.createElementNS(Blockly.utils.dom.SVG_NS, "tspan");
      type.classList.add("sp-chip-type");
      type.textContent = chipType(this.param);
      text.replaceChildren(this.param.name, type);
    }
    if (this.bare) return;
    this.updateSize_(CHIP_PAD);
    // A short oval even for a one-letter name, like TurboWarp's variables.
    const short = this.size_.height * SLOT_MIN_RATIO - this.size_.width;
    if (short > 0) this.updateSize_(CHIP_PAD + short / 2);
    const radius = String(this.size_.height / 2);
    this.borderRect_?.setAttribute("rx", radius);
    this.borderRect_?.setAttribute("ry", radius);
    this.applyColour();
  }

  // A centered baseline puts the type's span off its line, so both parts sit on the alphabetic one.
  protected override positionTextElement_(xOffset: number, contentWidth: number) {
    super.positionTextElement_(xOffset, contentWidth);
    const text = this.textElement_;
    if (!text) return;
    const c = this.getConstants()!;
    text.removeAttribute("dominant-baseline");
    text.setAttribute(
      "y",
      String(this.size_.height / 2 - c.FIELD_TEXT_HEIGHT / 2 + c.FIELD_TEXT_BASELINE),
    );
  }

  /** For Edit Variable; every frame's `delta` can't be edited. */
  get inputName() {
    return this.open && this.renames && this.param.name;
  }

  // Having an editor makes the chip clickable, which is what keyboard navigation stops on.
  protected override showEditor_() {
    this.open?.(this);
  }

  // Like Scratch: dragging the chip (or M on it) gives a new block with its name, on top of it.
  // Blockly's own gesture drags it from there, so it's a block like any other.
  pullOut(at?: Blockly.utils.Coordinate) {
    return pullOutName(
      this.getSourceBlock() as Blockly.BlockSvg | null,
      this.getSvgRoot(),
      this.param.name,
      at,
    );
  }
}

/** `at` is where the pointer pressed; the new block ends up under it. */
function pullOutName(
  block: Blockly.BlockSvg | null,
  root: SVGElement | null,
  name: string,
  at?: Blockly.utils.Coordinate,
) {
  if (!block || !root || block.isInFlyout) return null;
  const ws = block.workspace;
  const box = root.getBoundingClientRect();
  const corner = Blockly.utils.svgMath.screenToWsCoordinates(
    ws,
    new Blockly.utils.Coordinate(box.left, box.top),
  );
  const from = inputSource(block.type === PARAM ? block.getParent() : block);
  const made = Blockly.serialization.blocks.append(
    {
      type: "sp_var",
      fields: { NAME: name },
      ...(from && { extraState: { from } }),
      x: corner.x,
      y: corner.y,
    },
    ws,
    { recordUndo: true },
  ) as Blockly.BlockSvg;
  // The new block has no type on it, so it can be too short to reach a press near the chip's end.
  const reach = made.width - 12;
  const past = at ? (at.x - box.left) / ws.scale - reach : 0;
  if (past > 0) corner.x += past;
  // Again: Blockly bumped it away from the connections it was made on.
  made.moveTo(corner);
  made.bringToFront();
  return made;
}

/** A script variable's name: a blank or taken one goes back to the last good one. */
class VariableName extends Blockly.FieldTextInput {
  protected override doClassValidation_(newValue: string): string | null | undefined;
  protected override doClassValidation_(newValue?: string): string | null;
  protected override doClassValidation_(newValue?: string): string | null | undefined {
    if (this.isBeingEdited_ && newValue !== undefined && !this.usable(newValue)) return null;
    return super.doClassValidation_(newValue);
  }

  private usable(name: string) {
    if (!name.trim()) return false;
    const block = this.getSourceBlock();
    const program = programOf(block);
    const others = [
      ...(program?.globals ?? []).filter((g) => g.id !== block?.id),
      ...(program?.stores ?? []),
    ];
    return !others.some((o) => codeName(o.name) === codeName(name));
  }
}

// Blockly throws on an empty menu, so a menu with nothing to offer (no images yet) offers a
// blank choice instead, as Scratch's do.
const PLACEHOLDER: Blockly.MenuOption = ["", ""];

class SearchDropdown extends Blockly.FieldDropdown {
  constructor(menu: Blockly.MenuGenerator, validator?: Blockly.FieldDropdownValidator) {
    super(
      typeof menu === "function"
        ? function (this: Blockly.FieldDropdown) {
            const options = menu.call(this);
            return options.length ? options : [PLACEHOLDER];
          }
        : menu,
      validator,
    );
  }

  // Without a border (a plain name, or the whole of a menu slot) keyboard focus has nothing to
  // outline, so it gets a rect of its own.
  private focusRing: SVGRectElement | null = null;

  override initView() {
    super.initView();
    this.fieldGroup_?.classList.add("sp-nested-field");
    if (!this.borderRect_ && this.fieldGroup_)
      this.focusRing = Blockly.utils.dom.createSvgElement(
        Blockly.utils.Svg.RECT,
        // Inline and important: Zelos fills a field's rect from rules that outrank any class.
        { class: "sp-focus-ring", style: "fill: none !important" },
        this.fieldGroup_,
      );
  }

  override applyColour() {
    super.applyColour();
    colourNested(this, this.borderRect_);
  }

  protected override positionBorderRect_() {
    super.positionBorderRect_();
    const ring = this.focusRing;
    if (!ring) return;
    const { width, height } = this.size_;
    const radius = String(Math.min(height / 2, this.getConstants()!.FIELD_BORDER_RECT_RADIUS));
    for (const [name, value] of [
      ["width", width],
      ["height", height],
      ["rx", radius],
      ["ry", radius],
    ] as const)
      ring.setAttribute(name, String(value));
  }

  protected menuOptions() {
    return this.getOptions(false);
  }

  protected matcher(): DropdownRequest["match"] {
    return undefined;
  }

  protected optionDetail(_value: string): string | undefined {
    return undefined;
  }

  /** A picture to show beside the option: `asset:<id>`. */
  protected optionImage(_value: string): string | undefined {
    return undefined;
  }

  /** Whether empty text is one of the choices, rather than a menu with nothing in it. */
  protected offersEmpty() {
    return false;
  }

  protected menuValue() {
    return this.getValue() ?? "";
  }

  protected pick(value: string) {
    this.setValue(value);
  }

  protected override onItemSelected_(_menu: Blockly.Menu, item: Blockly.MenuItem) {
    this.pick(String(item.getValue()));
  }

  protected override showEditor_(e?: MouseEvent) {
    const block = this.getSourceBlock();
    const root = this.getSvgRoot();
    const open = block && hooks.get(block.workspace)?.openDropdown;
    if (!open || !root) return super.showEditor_(e);
    // Blockly ends the click's gesture only after this returns, so a throw here would leave
    // the block stuck to the pointer.
    try {
      const options = this.menuOptions().flatMap(([label, value]) => {
        if (typeof label !== "string" || typeof value !== "string") return [];
        if (value === "" && !this.offersEmpty()) return [];
        const detail = this.optionDetail(value);
        const image = this.optionImage(value);
        return [{ label, value, ...(detail !== undefined && { detail }), ...(image && { image }) }];
      });
      const focus = Blockly.getFocusManager();
      const release = focus.ephemeralFocusTaken() ? undefined : focus.takeEphemeralFocus(root);
      let released = false;
      open({
        colors: blockColors(block),
        options,
        match: this.matcher(),
        value: this.menuValue(),
        anchor: root,
        pick: (value) => this.pick(value),
        done: (restore) => {
          if (released) return;
          released = true;
          release?.(restore);
        },
      });
    } catch (error) {
      console.error(error);
    }
  }
}

const choices = kept(
  import.meta.hot,
  "choices",
  () => new WeakMap<Blockly.Block, Map<string, string[]>>(),
);

export function setChoices(block: Blockly.Block, field: string, names: string[]) {
  let byField = choices.get(block);
  if (!byField) choices.set(block, (byField = new Map()));
  byField.set(field, names);
}

const shownName = (name: string) => (name === SELF ? "myself" : name);

class NameDropdown extends SearchDropdown {
  constructor(
    value: string,
    fallback: (block: Blockly.Block | null) => string[],
    private readonly plain = false,
  ) {
    super(function (this: Blockly.FieldDropdown) {
      const block = this.getSourceBlock();
      const current = this.getValue() ?? value;
      const offered = (block && choices.get(block)?.get(this.name ?? "")) ?? fallback(block);
      const names = [...new Set([current, ...offered])].filter(Boolean);
      return names.map((n): [string, string] => [
        this instanceof NameDropdown ? this.labelOf(n, true) : n,
        n,
      ]);
    });
    this.setValue(value);
  }

  protected labelOf(name: string, _inMenu: boolean): string {
    return shownName(name);
  }

  protected override getText_(): string | null {
    const value = this.getValue();
    return value === null ? null : this.labelOf(value, false);
  }

  // A variable is the one reporter you can't click to see its value, so the menu shows it.
  protected override optionDetail(value: string) {
    const block = this.getSourceBlock();
    if (this.name !== "NAME" || (block?.type !== "sp_var" && block?.type !== "sp_set")) return;
    return hooks.get(block.workspace)?.variableValue?.(value);
  }

  protected override shouldAddBorderRect_(): boolean {
    return !this.plain && super.shouldAddBorderRect_();
  }

  // Blockly declares this with overloads; matching them keeps the field assignable. Blank is
  // the placeholder for a menu with nothing in it yet.
  protected override doClassValidation_(newValue: string): string | null | undefined;
  protected override doClassValidation_(newValue?: string): string | null;
  protected override doClassValidation_(newValue?: string): string | null | undefined {
    return typeof newValue === "string" ? newValue : null;
  }
}

/** The node whose signal a script waits for. Its own node is "myself", with its name in the menu. */
class SenderDropdown extends NameDropdown {
  protected override labelOf(name: string, inMenu: boolean) {
    if (sceneOf(this.getSourceBlock()).self !== name) return name;
    return inMenu ? `${name} (myself)` : "myself";
  }
}

/** The value of a signal's first input that a script waits for. With "any", the input shows. */
class FilterDropdown extends NameDropdown {
  constructor() {
    super(ANY, (block) => [ANY, ...(signalFilters(block) ?? [])]);
  }

  protected override labelOf(name: string) {
    return name === ANY ? "any" : name;
  }

  protected override doValueUpdate_(value: string) {
    super.doValueUpdate_(value);
    const block = this.getSourceBlock() as Stateful<SignalExtra> | null;
    if (block) showSignalInputs(block);
  }
}

// A modifier's props sit under it (`collider.width`), so its name and the prop's make the base.
const baseOf = (name: string) =>
  name
    .split(".")
    .slice(0, modifierOfPath(name) ? 2 : 1)
    .join(".");
const partOf = (name: string) => name.slice(baseOf(name).length + 1);
const shownProp = (base: string, scoped: boolean) => {
  const modifier = modifierOfPath(base);
  if (!modifier) return base;
  const prop = base.slice(base.indexOf(".") + 1);
  return scoped ? prop : `${modifier} > ${prop}`;
};
const WHOLE = "*";

/** The props in the same block as `current`: one modifier's, or the node's own. */
const sameScope = (names: string[], current: string) => {
  const scope = modifierOfPath(current);
  return names.filter((n) => modifierOfPath(n) === scope);
};

/**
 * A node's prop by its top name; a record prop (`scale`) picks its part in a PART dropdown beside it.
 * Scoped, a modifier's props are a block of their own, named by the modifier in front.
 */
class PropDropdown extends SearchDropdown {
  readonly offered: (block: Blockly.Block | null) => string[];

  constructor(
    value: string,
    offered: (block: Blockly.Block | null) => string[],
    private readonly scoped = false,
  ) {
    super(function (this: Blockly.FieldDropdown) {
      const current = this.getValue() ?? value;
      const names = (
        scoped ? sameScope(offered(this.getSourceBlock()), current) : offered(this.getSourceBlock())
      ).map(baseOf);
      return [...new Set([baseOf(current), ...names])].map((n): [string, string] => [
        shownProp(n, scoped),
        n,
      ]);
    });
    this.offered = offered;
    this.setValue(value);
  }

  /** The parts a top name offers, and whether it can be used whole. */
  parts(base: string) {
    const offered = this.offered(this.getSourceBlock());
    const current = this.getValue() ?? "";
    const parts = offered.filter((n) => baseOf(n) === base && n !== base).map(partOf);
    if (baseOf(current) === base && partOf(current)) parts.unshift(partOf(current));
    const whole = offered.includes(base) || (current === base && parts.length > 0);
    return { parts: [...new Set(parts)], whole };
  }

  protected override menuValue() {
    return baseOf(this.getValue() ?? "");
  }

  // A record keeps the part it had when it can, else is used whole, else takes its first part.
  protected override pick(base: string) {
    const { parts, whole } = this.parts(base);
    const kept = partOf(this.getValue() ?? "");
    const part = parts.includes(kept) ? kept : whole ? "" : (parts[0] ?? "");
    this.setValue(part ? `${base}.${part}` : base);
  }

  protected override getText_(): string | null {
    const value = this.getValue();
    return value === null ? null : shownProp(baseOf(value), this.scoped);
  }

  protected override doValueUpdate_(newValue: string) {
    super.doValueUpdate_(newValue);
    const block = this.getSourceBlock();
    if (block?.getField("PROP") !== this) return;
    if (this.scoped) fitModifier(block, this);
    fitPart(block);
  }

  protected override doClassValidation_(newValue: string): string | null | undefined;
  protected override doClassValidation_(newValue?: string): string | null;
  protected override doClassValidation_(newValue?: string): string | null | undefined {
    return typeof newValue === "string" && newValue !== "" ? newValue : null;
  }
}

const listed = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** Picking a part sets the PROP field; this one only shows it, so it isn't saved. */
class PartDropdown extends SearchDropdown {
  override isSerializable() {
    return false;
  }

  constructor(private readonly prop: PropDropdown) {
    super(function (this: Blockly.FieldDropdown) {
      const { parts, whole } = prop.parts(baseOf(prop.getValue() ?? ""));
      return [
        ...(whole ? [[listed(parts), WHOLE] as [string, string]] : []),
        ...parts.map((p): [string, string] => [p, p]),
      ];
    });
    this.setValue(partOf(prop.getValue() ?? "") || WHOLE);
  }

  protected override pick(part: string) {
    const base = baseOf(this.prop.getValue() ?? "");
    this.prop.setValue(part === WHOLE ? base : `${base}.${part}`);
  }

  protected override getText_(): string | null {
    const value = this.getValue();
    if (value !== WHOLE) return value;
    return listed(this.prop.parts(baseOf(this.prop.getValue() ?? "")).parts);
  }

  protected override doClassValidation_(newValue: string): string | null | undefined;
  protected override doClassValidation_(newValue?: string): string | null;
  protected override doClassValidation_(newValue?: string): string | null | undefined {
    return typeof newValue === "string" && newValue !== "" ? newValue : null;
  }
}

/** Names the modifier in front of its prop: `set physics velocity`. */
function fitModifier(block: Blockly.Block, prop: PropDropdown) {
  const input = prop.getParentInput();
  if (!input) return;
  const modifier = modifierOfPath(prop.getValue() ?? "");
  const text = modifier ? modifierField(modifier) : "";
  const shown = block.getField("MODIFIER");
  if (shown?.getValue() === text) return;
  if (shown) input.removeField("MODIFIER");
  if (text)
    input.insertFieldAt(input.fieldRow.indexOf(prop), new Blockly.FieldLabel(text), "MODIFIER");
}

/** Shows the PART dropdown while the prop is a record (or one of its parts), and keeps it in step. */
function fitPart(block: Blockly.Block) {
  const prop = block.getField("PROP");
  const input = prop?.getParentInput();
  if (!(prop instanceof PropDropdown) || !input) return;
  const name = prop.getValue() ?? "";
  const shown = block.getField("PART");
  if (!prop.parts(baseOf(name)).parts.length) {
    if (shown) input.removeField("PART");
    return;
  }
  const value = partOf(name) || WHOLE;
  if (!shown) {
    input.insertFieldAt(input.fieldRow.indexOf(prop) + 1, new PartDropdown(prop), "PART");
    return;
  }
  if (shown.getValue() === value) return;
  Blockly.Events.disable();
  try {
    shown.setValue(value);
  } finally {
    Blockly.Events.enable();
  }
}

const choiceExtra = (block: Blockly.Block | null) =>
  (block as Stateful<ChoiceExtra | undefined> | null)?.extra;

/** The round menu in a slot that takes a value from a known set, by the names people know. */
class ChoiceDropdown extends SearchDropdown {
  constructor() {
    super(function (this: Blockly.FieldDropdown) {
      const block = this.getSourceBlock();
      const set = choiceExtra(block)?.set;
      const known = set ? knownValues(set, sceneOf(block)) : [];
      const options = known.map((v): [string, string] => [v.label, v.value]);
      const current = this.getValue() ?? BLANK;
      if (current === BLANK || known.some((v) => v.value === current)) return options;
      return [[this.getText(), current], ...options];
    });
    this.setValue(BLANK);
  }

  // Never boxed, also as a block of its own: the whole block is the button, like a variable.
  protected override shouldAddBorderRect_() {
    return false;
  }

  protected override offersEmpty() {
    return true;
  }

  protected override matcher() {
    return choiceExtra(this.getSourceBlock())?.set?.kind === "key" ? matchKey : undefined;
  }

  protected override optionImage(value: string) {
    const image = choiceExtra(this.getSourceBlock())?.set?.kind === "image";
    return image && value ? value : undefined;
  }

  protected override getText_(): string | null {
    const value = this.getValue() ?? BLANK;
    if (value === BLANK) return "";
    const block = this.getSourceBlock();
    const extra = choiceExtra(block);
    const scene = sceneOf(block);
    if (!extra?.set) return value;
    if (!scene.assets && extra.label !== undefined) return extra.label;
    return labelOf(extra.set, value, scene);
  }

  protected override doClassValidation_(newValue: string): string | null | undefined;
  protected override doClassValidation_(newValue?: string): string | null;
  protected override doClassValidation_(newValue?: string): string | null | undefined {
    return typeof newValue === "string" ? newValue : null;
  }
}

class OptionDropdown extends SearchDropdown {
  constructor(
    options: { label: string; value: string }[],
    value: string,
    private readonly match?: DropdownRequest["match"],
  ) {
    super(function (this: Blockly.FieldDropdown) {
      const current = this.getValue() ?? value;
      const all = options.some((o) => o.value === current)
        ? options
        : [{ label: current, value: current }, ...options];
      return all.map((o): [string, string] => [o.label, o.value]);
    });
    this.setValue(value);
  }

  protected override matcher() {
    return this.match;
  }

  protected override getText_(): string | null {
    const value = this.getValue();
    const label = this.getOptions(false).find(([, v]) => v === value)?.[0];
    return typeof label === "string" ? label : value;
  }

  protected override doClassValidation_(newValue: string): string | null | undefined;
  protected override doClassValidation_(newValue?: string): string | null;
  protected override doClassValidation_(newValue?: string): string | null | undefined {
    return typeof newValue === "string" ? newValue : null;
  }
}

const sharedVariables = (block: Blockly.Block | null) => {
  const program = programOf(block);
  return [...(program?.stores ?? []), ...(program?.globals ?? [])].map((g) => g.name);
};
/** The props of the copy that a hat or a function handed over, when that's what TARGET holds. */
const targetCopyFields = (block: Blockly.Block | null) => {
  const target = block?.getInputTargetBlock("TARGET");
  if (!block || target?.type !== "sp_var") return undefined;
  const { extra } = block.getRootBlock() as Stateful<Partial<SignalExtra> | undefined>;
  const type = extra?.params?.find((p) => p.name === target.getFieldValue("NAME"))?.type;
  const copy = type?.kind === "instance" ? copyNamed(sceneOf(block), type.name) : undefined;
  const names = copy && Object.keys(copy.info.props);
  return block.type === "sp_set_field"
    ? names?.filter((name) => !names.some((other) => other.startsWith(`${name}.`)))
    : names;
};
const allFields = (block: Blockly.Block | null) => {
  const own = targetCopyFields(block);
  if (own) return own;
  const program = programOf(block);
  return [
    ...(program?.records.flatMap((r) => r.fields.map((f) => f.name)) ?? []),
    ...classesOf(block).flatMap((c) =>
      c.members.flatMap((m) => (m.kind === "field" && !m.static ? [m.name] : [])),
    ),
  ];
};

const classesOf = (block: Blockly.Block | null): ClassDecl[] => programOf(block)?.classes ?? [];
const classNames = (block: Blockly.Block | null) => classesOf(block).map((c) => c.name);
const otherClasses = (block: Blockly.Block | null) =>
  classNames(block).filter((name) => name !== block?.getFieldValue("NAME"));
const membersOf = (block: Blockly.Block | null, kind: "field" | "method", isStatic: boolean) => {
  const classes = classesOf(block);
  const owner = block?.getFieldValue("CLASS") as string | null;
  const pool = owner ? lineage(classes, owner) : classes;
  return [
    ...new Set(
      pool.flatMap((c) =>
        c.members.flatMap((m) => (m.kind === kind && m.static === isStatic ? [m.name] : [])),
      ),
    ),
  ];
};

function paramsOfMethod(block: Blockly.Block, isStatic: boolean): Param[] {
  const name = block.getFieldValue("METHOD") as string;
  const classes = classesOf(block);
  const owner = isStatic ? (block.getFieldValue("CLASS") as string) : undefined;
  for (const decl of owner ? lineage(classes, owner) : classes)
    for (const m of decl.members)
      if (m.kind === "method" && m.name === name && m.static === isStatic) return m.params;
  return [];
}

function paramsOfConstructor(classes: ClassDecl[], name: string): Param[] {
  for (const decl of lineage(classes, name)) {
    const found = decl.members.find((m) => m.kind === "constructor");
    if (found) return found.params;
  }
  return [];
}

const MEMBER = "member";
const MODIFIERS = ["public", "private", "protected"]
  .flatMap((access) => [access, `${access} static`])
  .map((value) => ({ label: value, value }));
const FIELD_MODIFIERS = [
  ...MODIFIERS,
  ...MODIFIERS.map(({ value }) => ({ label: `${value} readonly`, value: `${value} readonly` })),
];

const nodeNames = (block: Blockly.Block | null) => {
  const scene = sceneOf(block);
  return [...(scene.self ? [SELF] : []), ...Object.keys(scene.nodes)];
};
const nodeOf = (block: Blockly.Block | null) => {
  const scene = sceneOf(block);
  const name = String(block?.getFieldValue("NODE") ?? "");
  return scene.nodes[name === SELF ? (scene.self ?? "") : name];
};
const clonable = (block: Blockly.Block | null) =>
  nodeNames(block).filter((name) => name === SELF || !sceneOf(block).nodes[name]?.module);
const nodesWithSignals = (block: Blockly.Block | null) =>
  Object.entries(sceneOf(block).nodes)
    .filter(([, node]) => Object.keys(node.signals).length > 0)
    .map(([name]) => name);
const signalNames = (block: Blockly.Block | null) =>
  Object.keys(sceneOf(block).nodes[String(block?.getFieldValue("NODE") ?? "")]?.signals ?? {});
const signalFilters = (block: Blockly.Block | null) => {
  const sender =
    block?.type === "sp_when_copy_signal"
      ? copiesOf(block)
      : sceneOf(block).nodes[String(block?.getFieldValue("NODE") ?? "")];
  return sender?.signalFilters?.[String(block?.getFieldValue("SIGNAL") ?? "")];
};
const copiesOf = (block: Blockly.Block | null) =>
  sceneOf(block).copies?.[String(block?.getFieldValue("NODE") ?? "")];
const copiesWithSignals = (block: Blockly.Block | null) => {
  const { copies = {}, prefabs = [] } = sceneOf(block);
  const names = Object.keys(copies).filter((name) => Object.keys(copies[name]!.signals).length);
  return [...new Set([...names.filter((name) => prefabs.includes(name)), ...names])];
};
const copySignals = (block: Blockly.Block | null) => Object.keys(copiesOf(block)?.signals ?? {});
const sceneNames = (block: Blockly.Block | null) => sceneOf(block).scenes ?? [];
const subsceneNames = (block: Blockly.Block | null) => sceneOf(block).subscenes ?? [];
const soundNames = (block: Blockly.Block | null) => {
  const scene = sceneOf(block);
  return (scene.self && scene.nodes[scene.self]?.sounds) || [];
};
// Spawning and checking go with prefabs, so they come first.
const prefabNames = (block: Blockly.Block | null) => {
  const scene = sceneOf(block);
  return [...(scene.prefabs ?? []), ...(scene.scenes ?? [])];
};
const propNames = (block: Blockly.Block | null) => Object.keys(nodeOf(block)?.props ?? {});
// A modifier's block offers only the nodes that have it.
const propNodes = (block: Blockly.Block | null) => {
  const modifier = modifierOfPath(String(block?.getFieldValue("PROP") ?? ""));
  if (!modifier) return nodeNames(block);
  const scene = sceneOf(block);
  const prefix = `${modifierField(modifier)}.`;
  const has = (name: string) =>
    Object.keys(scene.nodes[name]?.props ?? {}).some((p) => p.startsWith(prefix));
  return [
    ...(scene.self && has(scene.self) ? [SELF] : []),
    ...Object.keys(scene.nodes).filter(has),
  ];
};
// A vector is set one number at a time (two blocks), so `set` offers its parts, not the whole.
const settablePropNames = (block: Blockly.Block | null) => {
  const names = propNames(block);
  return names.filter((name) => !names.some((other) => other.startsWith(`${name}.`)));
};
const numberPropNames = (block: Blockly.Block | null) =>
  Object.entries(nodeOf(block)?.props ?? {})
    .filter(([, type]) => type.kind === "number")
    .map(([name]) => name);
const nodesWithNumbers = (block: Blockly.Block | null) => {
  const scene = sceneOf(block);
  const has = (name: string) =>
    Object.values(scene.nodes[name]?.props ?? {}).some((t) => t.kind === "number");
  return [
    ...(scene.self && has(scene.self) ? [SELF] : []),
    ...Object.keys(scene.nodes).filter(has),
  ];
};
const EASE_OPTIONS = EASES.map((e) => ({ label: e.label, value: e.value }));
// A method that takes something has a block of its own.
const plainMethods = (node: SceneNodeInfo | undefined) =>
  (node?.methods ?? []).filter((m) => !node?.methodParams?.[m]);
const methodNames = (block: Blockly.Block | null) => plainMethods(nodeOf(block));

/** Shows a slot as a menu while its value is from a known set, and as text again when it isn't. */
export function fitChoice(slot: Blockly.Block, set: ValueSet | undefined, changed = false) {
  const connection = slot.outputConnection?.targetConnection;
  if (!connection) return;
  if (!slot.isShadow()) {
    // Taking the block out brings the menu back.
    if (set && isMenu(set) && connection.getShadowState()?.type === HOLE)
      connection.setShadowState(choiceMenu(BLANK, set));
    return;
  }
  const show = (state: BlockState) => connection.setShadowState({ ...state, id: slot.id });
  if (slot.type === CHOICE) {
    const value = String(slot.getFieldValue("CHOICE") ?? BLANK);
    if (!set || !isMenu(set))
      return show(value === BLANK ? { type: HOLE } : { type: "sp_text", fields: { TEXT: value } });
    const extra = choiceExtra(slot);
    if (JSON.stringify(extra?.set) === JSON.stringify(set)) return;
    const kept =
      !changed || knownValues(set, sceneOf(slot)).some((v) => v.value === value) ? value : BLANK;
    return show(choiceMenu(kept, set));
  }
  if (!set || !isMenu(set)) return;
  if (slot.type === HOLE) return show(choiceMenu(BLANK, set));
  if (slot.type !== "sp_text") return;
  const text = String(slot.getFieldValue("TEXT") ?? "");
  if (fitsMenu(set, text)) show(choiceMenu(text, set));
}
const nodesWithMethods = (block: Blockly.Block | null) => {
  const scene = sceneOf(block);
  const has = (name: string) => plainMethods(scene.nodes[name]).length > 0;
  return [
    ...(scene.self && has(scene.self) ? [SELF] : []),
    ...Object.keys(scene.nodes).filter(has),
  ];
};

// The nodes that can hold spawned copies are the ones that can clear them.
export const nodesThatHold = (block: Blockly.Block | null) =>
  nodesWithMethods(block).filter((name) => {
    const scene = sceneOf(block);
    return scene.nodes[name === SELF ? scene.self! : name]?.methods?.includes("clear");
  });

const nodesThatShake = (block: Blockly.Block | null) => {
  const scene = sceneOf(block);
  const has = (name: string) => !!scene.nodes[name]?.methods?.includes("shake");
  return [
    ...(scene.self && has(scene.self) ? [SELF] : []),
    ...Object.keys(scene.nodes).filter(has),
  ];
};

// Going to a UI scene reads "open page"; going to a 2D scene, "change scene to".
export function changeSceneLabel(scene: SceneInfo, target: string | undefined) {
  if (!scene.scenes || !target) return "go to";
  if (scene.app) return "change page to";
  return scene.pages?.includes(target) ? "open page" : "change scene to";
}

const TRANSITION_OPTIONS = () => transitions().map((t) => ({ label: t.label, value: t.value }));

// `with ( fade ▾ ) transition`: one switch's kind; the node's other options still apply.
function withTransition(block: Blockly.BlockSvg) {
  block
    .appendDummyInput()
    .appendField("with")
    .appendField(new OptionDropdown(TRANSITION_OPTIONS(), "fade"), "TRANSITION")
    .appendField("transition");
  block.setInputsInline(true);
}

function switchSubsceneBlock(transition: boolean) {
  return {
    init(this: Blockly.BlockSvg) {
      const app = sceneOf(this).app;
      const menu = this.appendValueInput("TO").appendField(appWords("switch to subscene", app));
      menu.connection?.setShadowState(subsceneMenu(subsceneNames(this)[0] ?? ""));
      if (transition) withTransition(this);
      const key = transition ? "sp_switch_subscene_with" : "sp_switch_subscene";
      statement(this, "control", blockTooltip(key, app));
    },
  };
}

function changeSceneBlock(transition: boolean) {
  return {
    init(this: Blockly.BlockSvg) {
      const scene = sceneOf(this);
      const menu = this.appendValueInput("SCENE").appendField(
        changeSceneLabel(scene, scene.scenes?.[0]),
        "LABEL",
      );
      menu.connection?.setShadowState({
        type: SCENE_MENU,
        fields: { SCENE: scene.scenes?.[0] ?? "Main" },
      });
      if (transition) withTransition(this);
      const key = transition ? "sp_change_scene_with" : "sp_change_scene";
      statement(this, "control", blockTooltip(key, scene.app));
    },
    onchange(this: Blockly.BlockSvg, e: Blockly.Events.Abstract) {
      if (
        e instanceof Blockly.Events.BlockChange &&
        e.name === "SCENE" &&
        e.blockId === this.getInputTargetBlock("SCENE")?.id
      )
        this.setFieldValue(changeSceneLabel(sceneOf(this), String(e.newValue)), "LABEL");
    },
  };
}

function followNode(block: Blockly.Block, field: "SIGNAL" | "PROP" | "METHOD") {
  const offered =
    field === "SIGNAL"
      ? block.type === "sp_when_copy_signal"
        ? copySignals(block)
        : signalNames(block)
      : field === "METHOD"
        ? methodNames(block)
        : block.type.startsWith("sp_tween")
          ? numberPropNames(block)
          : block.type === "sp_set_prop"
            ? settablePropNames(block)
            : propNames(block);
  const current = String(block.getFieldValue(field) ?? "");
  // A prop block stays the block it is: Physics's stays Physics's.
  const fits =
    block.type === "sp_prop" || block.type === "sp_set_prop"
      ? sameScope(offered, current)
      : offered;
  if (fits.length && !fits.includes(current)) block.setFieldValue(fits[0]!, field);
}

function tweenBlock(wait: boolean) {
  return {
    init(this: Blockly.BlockSvg) {
      addHole(
        this.appendValueInput("TO")
          .appendField("tween")
          .appendField(new PropDropdown("position.x", numberPropNames), "PROP")
          .appendField("of")
          .appendField(new NameDropdown("node", nodesWithNumbers), "NODE")
          .appendField("to"),
      );
      addHole(this.appendValueInput("SECONDS").appendField("in"));
      const last = this.appendDummyInput()
        .appendField("secs")
        .appendField(new OptionDropdown(EASE_OPTIONS, "easeOut"), "EASE");
      if (wait) last.appendField("and wait");
      fitPart(this);
      statement(this, "node", blockTooltip(wait ? "sp_tween_wait" : "sp_tween"));
    },
    onchange(this: Blockly.BlockSvg, e: Blockly.Events.Abstract) {
      if (e instanceof Blockly.Events.BlockChange && e.blockId === this.id && e.name === "NODE")
        followNode(this, "PROP");
    },
  };
}

class TypeDropdown extends SearchDropdown {
  constructor(value: Type, onChange: (type: Type) => void, allowVoid = false) {
    super(
      function (this: Blockly.FieldDropdown) {
        const program = programOf(this.getSourceBlock());
        const current = JSON.parse(this.getValue() ?? JSON.stringify(value)) as Type;
        const all = [
          ...(allowVoid ? [{ kind: "void" } as Type] : []),
          ...typeChoices(program?.records ?? [], current, program?.classes),
        ];
        return all.map((t): [string, string] => [typeChoiceLabel(t), JSON.stringify(t)]);
      },
      (json) => {
        onChange(JSON.parse(json) as Type);
        return json;
      },
    );
    this.setValue(JSON.stringify(value));
  }

  protected override matcher() {
    return (value: string, query: string) =>
      typeMatches(JSON.parse(value) as Type, query) ? 1 : null;
  }

  protected override getText_(): string | null {
    const value = this.getValue();
    return value ? typeLabel(JSON.parse(value) as Type) : null;
  }

  protected override doClassValidation_(newValue: string): string | null | undefined;
  protected override doClassValidation_(newValue?: string): string | null;
  protected override doClassValidation_(newValue?: string): string | null | undefined {
    return typeof newValue === "string" ? newValue : null;
  }
}

/** One word of a type, so a list of lists reads `list of list of number` with a menu for each. The block keeps the type itself. */
class TypePart extends TypeDropdown {
  constructor(
    type: Type,
    private readonly change: (type: Type) => void,
  ) {
    super(type, () => {});
  }

  override isSerializable() {
    return false;
  }

  private type() {
    return JSON.parse(this.getValue() ?? '{"kind":"number"}') as Type;
  }

  protected override menuOptions() {
    const type = this.type();
    const list = type.kind === "list" ? type : types.list(type);
    const single = super
      .menuOptions()
      .filter(
        ([, value]) => typeof value === "string" && (JSON.parse(value) as Type).kind !== "list",
      );
    return [["list", JSON.stringify(list)] as [string, string], ...single];
  }

  protected override getText_() {
    return this.type().kind === "list" ? "list" : super.getText_();
  }

  protected override pick(value: string) {
    this.change(JSON.parse(value) as Type);
  }
}

/** Writes `type` in a row from `at`, a menu for each list and one for what's in the last. */
function showTypeParts(input: Blockly.Input, at: number, type: Type, change: (type: Type) => void) {
  for (const name of input.fieldRow.map((field) => field.name))
    if (/^TYPE(_OF)?\d*$/.test(name ?? "")) input.removeField(name!);
  let here = at;
  for (let part = type, depth = 0, set = change; ; depth++) {
    const wrap = set;
    if (depth) input.insertFieldAt(here++, new Blockly.FieldLabel("of"), `TYPE_OF${depth}`);
    input.insertFieldAt(here++, new TypePart(part, wrap), `TYPE${depth || ""}`);
    if (part.kind !== "list") return;
    part = part.element;
    set = (element) => wrap(types.list(element));
  }
}

export function setVariableType(block: Stateful<LetExtra>, type: Type) {
  const before = block.extra;
  if (JSON.stringify(before.type) === JSON.stringify(type)) return;
  Blockly.Events.setGroup(true);
  try {
    block.extra = { ...before, type };
    showAccess(block);
    fireMutation(block, before, block.extra);
    startOver(block, type);
  } finally {
    Blockly.Events.setGroup(false);
  }
}

// A typed-in value of the old type gives way to the new type's; anything built from blocks stays.
function startOver(block: Blockly.Block, type: Type) {
  const connection = block.getInput("VALUE")?.connection;
  if (!connection) return;
  const now = connection.targetBlock();
  const typed =
    !now ||
    now.isShadow() ||
    now.type === "sp_boolean" ||
    (now.type === "sp_list" && !now.getChildren(false).length) ||
    (now.type === "sp_record" && now.getChildren(false).every((c) => c.isShadow()));
  if (!typed) return;
  if (now && !now.isShadow()) now.dispose(false);
  const { shadow, block: made } = valueState(defaultValue(type, programOf(block)?.records ?? []));
  setSlot(connection, shadow ?? { type: HOLE });
  if (made) appendTo(connection, made);
}

/** Changes what's typed in a slot, as part of the step to undo. */
export function setSlot(connection: Blockly.Connection, after: BlockState) {
  const input = connection.getParentInput();
  const before = (connection.getShadowState(true) ?? { type: HOLE }) as BlockState;
  connection.setShadowState(after);
  if (input)
    Blockly.Events.fire(new SlotChange(connection.getSourceBlock(), input.name, before, after));
}

/** Makes a block on a connection. A new block's event doesn't say where it goes, so redo needs the connecting as its own event. */
export function appendTo(connection: Blockly.Connection, state: BlockState): Blockly.Block {
  const owner = connection.getSourceBlock();
  // Where it's going, so it doesn't bump what sits at the origin.
  const { x, y } = owner.getRelativeToSurfaceXY();
  const made = Blockly.serialization.blocks.append(
    { ...(state as Blockly.serialization.blocks.State), x, y },
    owner.workspace,
    { recordUndo: true },
  );
  const end = made.outputConnection ?? made.previousConnection;
  if (end) connection.connect(end);
  return made;
}

const typeLabel = (t: Type) => (t.kind === "void" ? "nothing" : describeType(t));

// An empty slot draws nothing but its own shape; this invisible image is the click target.
const SPACER =
  "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg"/>`);

/** Saved variables and storage carry the same icon, first on the block; cloud ones a cloud. */
// A variable an extension keeps (`storage`, like cloud) shows the cloud: it's kept somewhere else too.
function showSaved(
  block: Blockly.Block,
  input: Blockly.Input | null,
  saved: boolean,
  storage?: string,
) {
  if (!input) return;
  const icon = saved ? (storage ? "cloud" : "saved") : null;
  const field = block.getField("SAVED");
  if (field && field.getValue() === `icon:${icon}`) return;
  if (field) input.removeField("SAVED");
  if (icon)
    input.insertFieldAt(
      0,
      new FieldIcon(icon, 14, storage ? (variableKind(storage)?.title ?? "Saved") : "Saved"),
      "SAVED",
    );
}

// The variable's own block is on the canvas and current; storage is only in the program.
function isSavedName(block: Blockly.Block, name: string): boolean {
  const global = block.workspace
    .getBlocksByType("sp_global", false)
    .find((g) => g.getFieldValue("NAME") === name) as Stateful<LetExtra> | undefined;
  return !!global?.extra?.saved || !!programOf(block)?.stores?.some((s) => s.name === name);
}

const customColors = kept(import.meta.hot, "customColors", () => new Map<string, string>());
const customColorsChanged = kept(import.meta.hot, "customColorsChanged", () => ({
  listener: undefined as (() => void) | undefined,
}));

export function onCustomColors(listener: () => void) {
  customColorsChanged.listener = listener;
}

function extensionStyle(extension: Extension) {
  if (extension.core) return "control";
  if (!extension.color) return "extension";
  const name = `ext-${extension.id.replace(/[^a-z0-9]/gi, "-")}`;
  if (customColors.get(name) !== extension.color) {
    customColors.set(name, extension.color);
    customColorsChanged.listener?.();
  }
  return name;
}

function styleSet(
  name: string,
  colors: { primary: string; secondary: string; tertiary: string },
  literal: string,
  slot: string,
  hat: boolean,
): Record<string, Partial<Blockly.Theme.BlockStyle>> {
  return {
    [name]: {
      colourPrimary: colors.primary,
      colourSecondary: colors.secondary,
      colourTertiary: colors.tertiary,
      hat: hat ? "cap" : "",
    },
    [`${name}_literal`]: {
      colourPrimary: literal,
      colourSecondary: literal,
      colourTertiary: colors.tertiary,
    },
    [`${name}_slot`]: {
      colourPrimary: slot,
      colourSecondary: slot,
      colourTertiary: colors.tertiary,
    },
  };
}

export function themeBlockStyles(
  theme: BlockTheme,
): Record<string, Partial<Blockly.Theme.BlockStyle>> {
  const palette = PALETTES[theme];
  const styles: Record<string, Partial<Blockly.Theme.BlockStyle>> = {};
  for (const name of CATEGORY_NAMES) {
    const hat = name === "event" || name === "function" || name === "extension";
    Object.assign(
      styles,
      styleSet(name, palette.categories[name], palette.literal.fill, palette.slot(name), hat),
    );
  }
  for (const [name, color] of customColors) {
    const shades = shadesOf(theme, color);
    Object.assign(styles, styleSet(name, shades, palette.literal.fill, shades.slot, true));
  }
  return styles;
}

// Holes are respawned when a block is dragged out, before the next check can style them.
export const slotShapes = kept(import.meta.hot, "slotShapes", () => new Map<string, number>());
export const slotKey = (parent: Blockly.Block, input: string) => `${parent.id}:${input}`;

/** Whether an `and` or `or` combines values that aren't true or false, from the last check. */
export const valueLogic = kept(
  import.meta.hot,
  "valueLogic",
  () => new WeakMap<Blockly.Block, boolean>(),
);

/** The values an `and` or `or` block combines, without its empty slots. */
export const logicValues = (block: Blockly.Block) =>
  ["and", "or"].includes(String(block.getFieldValue("OP")))
    ? block.inputList.flatMap((input) => {
        const value = input.connection?.targetBlock();
        return value && value.type !== HOLE ? [value] : [];
      })
    : [];

export function combinesValues(block: Blockly.Block): boolean {
  const values = logicValues(block);
  if (!values.length) return false;
  return (
    valueLogic.get(block) ??
    values.some((v) => LITERALS.has(v.type) || (v.type === "sp_binary" && combinesValues(v)))
  );
}

/** Comparisons give true or false, and so do `and` and `or` of true and false. */
export const binaryShape = (block: Blockly.Block, op = String(block.getFieldValue("OP"))) =>
  COMPARISONS.has(op) && !combinesValues(block) ? SHAPE.hexagon : SHAPE.round;

/** Inputs that always take true or false, so an empty one is a hexagon before any checking. */
export function slotTakesBoolean(parent: Blockly.Block, input: string): boolean {
  switch (parent.type) {
    case "sp_if":
    case "sp_while":
    case "sp_conditional":
      return input === "CONDITION";
    case "sp_unary":
      return parent.getFieldValue("OP") === "not";
    case "sp_binary": {
      const op = parent.getFieldValue(input.startsWith("ARG") ? `OP${input.slice(3)}` : "OP");
      return (op === "and" || op === "or") && !combinesValues(parent);
    }
    default:
      return false;
  }
}

/** Whether a reporter gives true or false, from what's known without checking (loose blocks aren't checked). */
export function reportsBoolean(block: Blockly.Block): boolean {
  const input = block.outputConnection?.targetConnection?.getParentInput();
  const parent = block.getParent();
  if (input && parent && slotTakesBoolean(parent, input.name)) return true;
  if (block.type === "sp_prop") {
    const scene = sceneOf(block);
    const node = String(block.getFieldValue("NODE"));
    const info = scene.nodes[node === SELF ? (scene.self ?? node) : node];
    return info?.props[String(block.getFieldValue("PROP"))]?.kind === "boolean";
  }
  if (block.type === "sp_var") {
    const global = programOf(block)?.globals.find((g) => g.name === block.getFieldValue("NAME"));
    return (global?.type ?? global?.value)?.kind === "boolean";
  }
  if (block.type === "sp_call") {
    const name = (block as Stateful<CallExtra>).extra?.name ?? "";
    const own = programOf(block)?.functions.find((f) => f.name === name);
    if (own) return own.returns.kind === "boolean";
    const builtin = builtins[name];
    if (!builtin) return false;
    const returned = builtin.check(builtin.params.map(() => types.any));
    return typeof returned !== "string" && returned.kind === "boolean";
  }
  return false;
}

export function styleShadow(shadow: Blockly.BlockSvg) {
  const parent = shadow.getParent();
  // A parameter is a shadow too, but it's a name to use and not a slot to fill.
  if (!parent || shadow.type === PARAM || !shadow.workspace.rendered) return;
  const kind = LITERALS.has(shadow.type) || shadow.type === SCENE_MENU ? "literal" : "slot";
  const styles = shadow.workspace.getTheme().blockStyles;
  const wanted = `${parent.getStyleName().replace(FILLED_STYLE, "")}_${kind}`;
  // A parent colored with setColour has an `auto_` style with no slot variant.
  const style = wanted in styles ? wanted : `operator_${kind}`;
  if (shadow.getStyleName() !== style) shadow.setStyle(style);
}

const SENTENCES: Record<string, (string | number)[]> = {
  print: ["print", 0],
  wait: ["wait", 0, "seconds"],
  nextFrame: ["wait for the next frame"],
  clock: ["seconds since 1970"],
  indexOf: ["position of", 1, "in", 0],
  joinItems: ["join", 0, "with", 1, "between"],
  splitText: ["split", 0, "at", 1],
  upperCase: [0, "in capital letters"],
  lowerCase: [0, "in small letters"],
  trimText: [0, "without spaces around it"],
  sliceText: ["letters of", 0, "from", 1, "up to", 2],
  replaceText: ["replace", 1, "with", 2, "in", 0],
  toText: [0, "as text"],
  toNumber: [0, "as number"],
  toBoolean: [0, "as boolean"],
  round: ["round", 0],
  floor: ["floor", 0],
  mathAbs: ["absolute value of", 0],
  mathMin: ["min of", 0, "and", 1],
  mathMax: ["max of", 0, "and", 1],
  mathSqrt: ["square root of", 0],
  mathSin: ["sin", 0],
  mathCos: ["cos", 0],
  random: ["pick random", 0, "to", 1],
  keyDown: ["key", 0, "pressed?"],
  keyPressTime: ["time key", 0, "was pressed"],
  screenWidth: ["screen width"],
  screenHeight: ["screen height"],
  hideCursor: ["hide mouse cursor"],
  showCursor: ["show mouse cursor"],
  setCursor: ["set mouse cursor to", 0],
  setCursorImage: ["set mouse cursor to image", 0],
  copyText: ["copy", 0, "to the clipboard"],
  confirm: ["confirm", 0, "and wait"],
  ask: ["ask", 0, "and wait"],
  linkValue: ["URL parameter", 0],
  hasUrlParam: ["URL has parameter", 0, "?"],
  urlParamNames: ["URL parameter names"],
  setUrlParam: ["set URL parameter", 0, "to", 1],
  deleteUrlParam: ["delete URL parameter", 0],
  projectLink: ["project URL"],
  linkWith: ["project URL with", 0, "set to", 1],
  sceneName: ["scene name"],
  subsceneNumber: ["subscene number"],
  subsceneCount: ["subscene count"],
  subsceneName: ["subscene name"],
  pauseGame: ["pause game"],
  resumeGame: ["resume game"],
  gamePaused: ["game paused?"],
  hitStop: ["freeze game for", 0, "seconds"],
  soundTime: ["seconds played of sound", 0],
  stopAllSounds: ["stop all sounds"],
  setVolume: ["set", 0, "volume to", 1, "%"],
  changeVolume: ["change", 0, "volume by", 1, "%"],
  volumeOf: [0, "volume"],
  muteBus: ["mute", 0],
  unmuteBus: ["unmute", 0],
  busMuted: [0, "muted?"],
  widthOf: ["width of", 0],
  heightOf: ["height of", 0],
  length: ["length of", 0],
  push: ["add", 1, "to", 0],
  removeAt: ["delete item", 1, "of", 0],
  contains: [0, "contains", 1, "?"],
  storageGet: ["get", 1, "from", 0, "default", 2],
  storagePut: ["save", 2, "as", 1, "in", 0],
  storageDelete: ["delete", 1, "from", 0],
  storageHas: [0, "has", 1, "?"],
  storageKeys: ["keys of", 0],
};

function functionSentence(name: string, params: string[]): (string | number)[] {
  if (params.length <= 1) return [name, ...params.map((_, i) => i)];
  return [name, ...params.flatMap((p, i) => [`${p}:`, i])];
}

function sentenceFor(block: Blockly.Block, extra: CallExtra) {
  const { name, arity } = extra;
  const sentence = SENTENCES[name];
  if (sentence) {
    const app = sceneOf(block).app;
    return app ? sentence.map((w) => (typeof w === "string" ? appWords(w, app) : w)) : sentence;
  }
  const params = programOf(block)?.functions.find((f) => f.name === name)?.params;
  return functionSentence(
    name,
    Array.from({ length: arity }, (_, i) => params?.[i]?.name ?? `input ${i + 1}`),
  );
}

function buildSentence(block: Blockly.Block, sentence: (string | number)[]) {
  let words: string[] = [];
  for (const piece of sentence) {
    if (typeof piece === "string") {
      words.push(piece);
      continue;
    }
    const input = block.appendValueInput(`ARG${piece}`);
    for (const word of words) input.appendField(word);
    input.connection?.setShadowState({ type: HOLE });
    words = [];
  }
  if (words.length) {
    const tail = block.appendDummyInput("TAIL");
    for (const word of words) tail.appendField(word);
  }
}

const COMPARISONS = new Set<string>(["==", "!=", "<", ">", "<=", ">=", "and", "or"]);

const BINARY_GROUPS: [string, BinaryOp][][] = [
  [
    ["+", "+"],
    ["−", "-"],
    ["×", "*"],
    ["/", "/"],
    ["mod", "%"],
  ],
  [
    ["bit and", "&"],
    ["bit or", "|"],
    ["bit xor", "^"],
    ["bit shift left", "<<"],
    ["bit shift right", ">>"],
  ],
  [
    ["=", "=="],
    ["≠", "!="],
    ["<", "<"],
    [">", ">"],
    ["≤", "<="],
    ["≥", ">="],
  ],
  [
    ["and", "and"],
    ["or", "or"],
  ],
];

class BinaryDropdown extends SearchDropdown {
  constructor(validator?: Blockly.FieldDropdownValidator) {
    super(BINARY_GROUPS.flat(), validator);
  }

  protected override menuOptions() {
    const value = this.getValue();
    return BINARY_GROUPS.find((g) => g.some(([, op]) => op === value)) ?? super.menuOptions();
  }
}

class UnaryLabel extends Blockly.FieldLabelSerializable {
  protected override getText_() {
    return this.getValue() === "negate" ? "−" : this.getValue();
  }
}

function setShape(block: Blockly.Block, shape: number) {
  if (block.getOutputShape() === shape) return;
  block.setOutputShape(shape);
  if (block instanceof Blockly.BlockSvg && block.rendered) void block.queueRender();
}

function statement(block: Blockly.Block, style: string, tooltip?: string) {
  block.setPreviousStatement(true);
  block.setNextStatement(true);
  block.setInputsInline(true);
  block.setStyle(style);
  if (tooltip) block.setTooltip(tooltip);
}

function reporter(block: Blockly.Block, style: string, shape: number = SHAPE.round) {
  block.setOutput(true);
  block.setOutputShape(shape);
  block.setInputsInline(true);
  block.setStyle(style);
}

// A typed-in value keeps its literal's kind, so after a type change a number box would refuse text.
function fitLiteral(block: Blockly.Block, inputName: string, type: Type) {
  const literal = block.getInput(inputName)?.connection?.targetBlock();
  if (literal) retypeLiteral(literal, type);
}

const LITERAL_FIELD: Record<string, string> = {
  sp_number: "NUM",
  sp_text: "TEXT",
  sp_color: "COLOR",
  [CHOICE]: "CHOICE",
};

export function retypeLiteral(literal: Blockly.Block, type: Type) {
  const connection = literal.outputConnection?.targetConnection;
  if (!connection || !literal.isShadow() || !LITERALS.has(literal.type)) return;
  // A picked value is already text; `fitChoice` swaps it when the slot takes other values.
  if (literal.type === CHOICE && isTextLike(type)) return;
  const raw = String(literal.getFieldValue(LITERAL_FIELD[literal.type]!) ?? "");
  const hex = type.kind === "color" ? Blockly.utils.colour.parse(raw) : null;
  const wanted =
    type.kind === "number"
      ? "sp_number"
      : type.kind === "color" && hex
        ? "sp_color"
        : isTextLike(type)
          ? "sp_text"
          : undefined;
  if (wanted === literal.type) return;
  if (wanted === "sp_color")
    connection.setShadowState({ type: "sp_color", fields: { COLOR: hex } });
  else if (wanted === "sp_text")
    connection.setShadowState({ type: "sp_text", fields: { TEXT: raw } });
  else if (wanted === "sp_number" && raw.trim() !== "" && Number.isFinite(Number(raw)))
    connection.setShadowState({ type: "sp_number", fields: { NUM: Number(raw) } });
  else connection.setShadowState({ type: HOLE });
}

function addHole(input: Blockly.Input) {
  input.connection?.setShadowState({ type: HOLE });
  return input;
}

function loadList(block: Stateful<ListExtra>, extra: ListExtra) {
  block.extra = extra;
  const head = block.getInput("HEAD");
  if (head && block.getFieldValue("TYPE") !== JSON.stringify(extra.elementType))
    showTypeParts(head, 1, extra.elementType, (elementType) => {
      const before = block.extra;
      loadList(block, { ...before, elementType });
      fireMutation(block, before, block.extra);
    });
  for (let i = 0; block.getInput(`ITEM${i}`); i++) {
    if (i >= extra.count) block.removeInput(`ITEM${i}`);
  }
  for (let i = 0; i < extra.count; i++) {
    if (!block.getInput(`ITEM${i}`)) addHole(block.appendValueInput(`ITEM${i}`));
  }
}

function loadSpawnValues(block: Stateful<SpawnExtra>, extra: SpawnExtra | null) {
  const values = extra?.values ?? [];
  for (const name of block.extra?.values ?? [])
    if (!values.includes(name)) block.removeInput(`VALUE_${name}`, true);
  block.extra = { values };
  for (const name of values)
    if (!block.getInput(`VALUE_${name}`))
      addHole(block.appendValueInput(`VALUE_${name}`).appendField(`${name}:`));
}

/** A spawn block's variables: which of the prefab's it starts, added and removed from its menu. */
const spawnValues = {
  saveExtraState(this: Stateful<SpawnExtra>) {
    return this.extra?.values.length ? this.extra : null;
  },
  loadExtraState(this: Stateful<SpawnExtra>, extra: SpawnExtra | null) {
    loadSpawnValues(this, extra);
  },
  customContextMenu(
    this: Stateful<SpawnExtra>,
    options: Blockly.ContextMenuRegistry.LegacyContextMenuOption[],
  ) {
    const now = this.extra?.values ?? [];
    const known = sceneOf(this).spawnValues?.[String(this.getFieldValue("SCENE"))] ?? {};
    const change = (values: string[]) => {
      Blockly.Events.setGroup(true);
      try {
        const before = this.extra;
        loadSpawnValues(this, { values });
        fireMutation(this, before, this.extra);
      } finally {
        Blockly.Events.setGroup(false);
      }
    };
    aboveDelete(
      options,
      ...choicesMenu(
        "Add Value",
        Object.keys(known)
          .filter((name) => !now.includes(name))
          .map((name) => ({ text: name, callback: () => change([...now, name]) })),
      ),
      ...choicesMenu(
        "Remove Value",
        now.map((name) => ({ text: name, callback: () => change(now.filter((n) => n !== name)) })),
      ),
    );
  },
};

const definitions: Record<string, object> = {
  // Like scratch-blocks' argument reporters: a shadow in its definition, so it can't be moved or
  // replaced, and dragging it (or M on it) gives a new block with its name.
  [PARAM]: {
    init(this: Stateful<Param>) {
      this.extra = { name: "", type: types.number };
      this.appendDummyInput().appendField(new ParamChip(this.extra, editOwnParam, true), "PARAM");
      reporter(this, "function");
      this.setOutput(true, PARAM);
      this.setTooltip(blockTooltip("sp_param"));
    },
    saveExtraState(this: Stateful<Param>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<Param>, extra: Param) {
      this.extra = extra;
      (this.getField("PARAM") as ParamChip | null)?.show(extra);
    },
    pullOut(this: Stateful<Param>, at?: Blockly.utils.Coordinate) {
      return pullOutName(this, this.getSvgRoot(), this.extra.name, at);
    },
  },
  [HOLE]: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField(
        // Not clickable: a clickable field takes focus itself and draws a second ring inside.
        new Blockly.FieldImage(SPACER, 18, 16, "Empty slot"),
      );
      reporter(this, "operator");
      this.setStyle("operator_slot");
    },
    onchange(this: Blockly.BlockSvg) {
      const parent = this.getParent();
      const input = this.outputConnection?.targetConnection?.getParentInput();
      if (!parent || !input) return;
      styleShadow(this);
      const shape =
        slotShapes.get(slotKey(parent, input.name)) ??
        (slotTakesBoolean(parent, input.name) ? SHAPE.hexagon : undefined);
      if (shape !== undefined && this.getOutputShape() !== shape) {
        this.setOutputShape(shape);
        void this.queueRender();
      }
    },
  },

  // Hats ----------------------------------------------------------------------

  sp_when_started: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput()
        .appendField("when")
        .appendField(new FieldIcon("run", 14, "Run"))
        .appendField("Run clicked");
      this.setNextStatement(true);
      this.setStyle("event");
      this.setTooltip(blockTooltip("sp_when_started"));
    },
  },
  sp_when_key: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput()
        .appendField("when")
        .appendField(new OptionDropdown(keyOptions(), "Space", matchKey), "KEY")
        .appendField("key")
        .appendField(
          new SearchDropdown([
            ["pressed", "pressed"],
            ["released", "released"],
          ]),
          "WHEN",
        );
      this.setNextStatement(true);
      this.setStyle("event");
      this.setTooltip(blockTooltip("sp_when_key"));
    },
  },
  sp_when_frame: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField("every frame");
      this.appendDummyInput("PARAMS")
        .appendField("with")
        .appendField(new ParamChip(FRAME_PARAMS[0]!, showFrameParam, false, false));
      this.setNextStatement(true);
      this.setStyle("event");
      this.setTooltip(blockTooltip("sp_when_frame"));
    },
  },
  sp_when_subscene_starts: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField(appWords("when subscene starts", sceneOf(this).app));
      this.setNextStatement(true);
      this.setStyle("event");
      this.setTooltip(blockTooltip("sp_when_subscene_starts", sceneOf(this).app));
    },
  },
  sp_when_cloned: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField("when I start as a clone");
      this.setNextStatement(true);
      this.setStyle("control");
      this.setTooltip(blockTooltip("sp_when_cloned"));
    },
  },
  sp_when_signal: {
    init(this: Stateful<SignalExtra>) {
      this.extra = { params: [] };
      this.appendDummyInput("HEAD")
        .appendField("when")
        .appendField(new SenderDropdown("node", nodesWithSignals), "NODE")
        .appendField(new NameDropdown("signal", signalNames), "SIGNAL");
      this.setNextStatement(true);
      this.setStyle("event");
      this.setTooltip(blockTooltip("sp_when_signal"));
    },
    saveExtraState(this: Stateful<SignalExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<SignalExtra>, extra: SignalExtra) {
      this.extra = extra;
      showSignalParams(this);
    },
    onchange(this: Stateful<SignalExtra>, e: Blockly.Events.Abstract) {
      if (!(e instanceof Blockly.Events.BlockChange) || e.blockId !== this.id) return;
      if (e.name === "NODE") followNode(this, "SIGNAL");
      if (e.name !== "NODE" && e.name !== "SIGNAL") return;
      // The payload comes from the scene, so a script's variables match its signal.
      const node = sceneOf(this).nodes[String(this.getFieldValue("NODE"))];
      const params = node?.signals[String(this.getFieldValue("SIGNAL"))];
      if (params) takeSignalParams(this, params);
    },
  },
  sp_when_copy_signal: {
    init(this: Stateful<SignalExtra>) {
      this.extra = { params: [] };
      this.appendDummyInput("HEAD")
        .appendField("when any")
        .appendField(new NameDropdown("prefab", copiesWithSignals), "NODE")
        .appendField(new NameDropdown("signal", copySignals), "SIGNAL");
      this.setNextStatement(true);
      this.setStyle("event");
      this.setTooltip(blockTooltip("sp_when_copy_signal"));
    },
    saveExtraState(this: Stateful<SignalExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<SignalExtra>, extra: SignalExtra) {
      this.extra = extra;
      showSignalParams(this);
    },
    onchange(this: Stateful<SignalExtra>, e: Blockly.Events.Abstract) {
      if (!(e instanceof Blockly.Events.BlockChange) || e.blockId !== this.id) return;
      if (e.name === "NODE") followNode(this, "SIGNAL");
      if ((e.name !== "NODE" && e.name !== "SIGNAL") || !copiesOf(this)) return;
      const [copy, ...sent] = copyParams(
        sceneOf(this),
        String(this.getFieldValue("NODE")),
        String(this.getFieldValue("SIGNAL")),
      );
      // Another signal of the same prefab keeps the name the copy was given.
      const kept = e.name === "SIGNAL" ? (this.extra.params[0] ?? copy!) : copy!;
      takeSignalParams(this, [kept, ...sent]);
    },
  },
  sp_function: {
    init(this: Stateful<FunctionExtra>) {
      this.extra = { params: [], returns: { kind: "void" } };
      this.appendDummyInput("SIGNATURE")
        .appendField("define")
        .appendField(new NameInput("doSomething"), "NAME");
      buildSignature(this);
      this.setNextStatement(true);
      this.setStyle("function");
      this.setTooltip(blockTooltip("sp_function"));
    },
    saveExtraState(this: Stateful<FunctionExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<FunctionExtra>, extra: FunctionExtra) {
      this.extra = extra;
      buildSignature(this);
    },
    customContextMenu: signatureMenu,
  },

  // Stacks --------------------------------------------------------------------

  sp_let: {
    init(this: Stateful<LetExtra>) {
      this.extra = {};
      addHole(
        this.appendValueInput("VALUE")
          .appendField("let")
          .appendField(new Blockly.FieldTextInput("name"), "NAME")
          .appendField("="),
      );
      statement(this, "variable", blockTooltip("sp_let"));
    },
    saveExtraState(this: Stateful<LetExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<LetExtra>, extra: LetExtra) {
      this.extra = extra;
    },
  },
  sp_global: {
    init(this: Stateful<LetExtra>) {
      this.extra = {};
      addHole(
        this.appendValueInput("VALUE")
          .appendField("let")
          .appendField(new VariableName("name"), "NAME")
          .appendField("="),
      );
      this.setStyle("variable");
      this.setTooltip(blockTooltip("sp_global"));
    },
    saveExtraState(this: Stateful<LetExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<LetExtra>, extra: LetExtra) {
      this.extra = extra;
      showAccess(this);
    },
    customContextMenu(
      this: Stateful<LetExtra>,
      options: Blockly.ContextMenuRegistry.LegacyContextMenuOption[],
    ) {
      const toggle = (key: "public" | "saved" | "static") => () => {
        const before = this.extra;
        const { [key]: on, ...rest } = before;
        this.extra = on ? rest : { ...rest, [key]: true };
        // A kind an extension keeps is a kind of saved: no longer saved, no longer kept.
        if (key === "saved" && on) delete this.extra.storage;
        showAccess(this);
        fireMutation(this, before, this.extra);
      };
      const isPublic = !!this.extra.public;
      const scene = sceneOf(this);
      // A script file's variables are always static; a node script's can be shared by its clones.
      const staticToggle = scene.game && !scene.singleton;
      aboveDelete(
        options,
        {
          // Other scripts read a public variable, like a page reading an Autoload's list.
          text: isPublic ? "Make Private" : "Make Public",
          enabled: true,
          callback: toggle("public"),
        },
        ...(staticToggle
          ? [
              {
                text: this.extra.static ? "Make Per Node" : "Make Static",
                enabled: true,
                callback: toggle("static"),
              },
            ]
          : []),
        {
          text: this.extra.saved ? "Stop Saving Between Runs" : "Save Between Runs",
          enabled: true,
          callback: toggle("saved"),
        },
      );
    },
  },
  sp_set: {
    init(this: Blockly.BlockSvg) {
      addHole(
        this.appendValueInput("VALUE")
          .appendField("set")
          .appendField(new NameDropdown("name", sharedVariables), "NAME")
          .appendField("to"),
      );
      statement(this, "variable", blockTooltip("sp_set"));
    },
  },
  sp_set_field: {
    init(this: Blockly.BlockSvg) {
      addHole(
        this.appendValueInput("TARGET")
          .appendField("set")
          .appendField(new NameDropdown("field", allFields), "NAME")
          .appendField("of"),
      );
      addHole(this.appendValueInput("VALUE").appendField("to"));
      statement(this, "variable", blockTooltip("sp_set_field"));
    },
  },
  sp_set_index: {
    init(this: Blockly.BlockSvg) {
      addHole(this.appendValueInput("INDEX").appendField("replace item"));
      addHole(this.appendValueInput("TARGET").appendField("of"));
      addHole(this.appendValueInput("VALUE").appendField("with"));
      statement(this, "list", blockTooltip("sp_set_index"));
    },
  },
  sp_set_prop: {
    init(this: Blockly.BlockSvg) {
      addHole(
        this.appendValueInput("VALUE")
          .appendField("set")
          .appendField(new PropDropdown("text", settablePropNames, true), "PROP")
          .appendField("of")
          .appendField(new NameDropdown("node", propNodes), "NODE")
          .appendField("to"),
      );
      statement(this, "node", blockTooltip("sp_set_prop"));
    },
    onchange(this: Blockly.BlockSvg, e: Blockly.Events.Abstract) {
      if (e instanceof Blockly.Events.BlockChange && e.blockId === this.id && e.name === "NODE")
        followNode(this, "PROP");
    },
  },
  sp_tween: tweenBlock(false),
  sp_tween_wait: tweenBlock(true),
  sp_shake: {
    init(this: Blockly.BlockSvg) {
      addHole(
        this.appendValueInput("STRENGTH")
          .appendField("shake")
          .appendField(new NameDropdown("Camera", nodesThatShake), "NODE")
          .appendField("by"),
      );
      addHole(this.appendValueInput("SECONDS").appendField("for"));
      this.appendDummyInput().appendField("seconds");
      this.setInputsInline(true);
      statement(this, "node", blockTooltip("sp_shake"));
    },
  },
  sp_node_call: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput()
        .appendField(new NameDropdown("submit", methodNames), "METHOD")
        .appendField(new NameDropdown("node", nodesWithMethods), "NODE");
      statement(this, "node", blockTooltip("sp_node_call"));
    },
    onchange(this: Blockly.BlockSvg, e: Blockly.Events.Abstract) {
      if (e instanceof Blockly.Events.BlockChange && e.blockId === this.id && e.name === "NODE")
        followNode(this, "METHOD");
    },
  },
  [SCENE_MENU]: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField(
        new NameDropdown(sceneOf(this).scenes?.[0] ?? "Main", sceneNames),
        "SCENE",
      );
      reporter(this, "control");
      this.setStyle("control_literal");
    },
  },
  sp_change_scene: changeSceneBlock(false),
  sp_change_scene_with: changeSceneBlock(true),
  sp_next_subscene: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField(appWords("next subscene", sceneOf(this).app));
      statement(this, "control", blockTooltip("sp_next_subscene", sceneOf(this).app));
    },
  },
  sp_restart_subscene: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField(appWords("restart subscene", sceneOf(this).app));
      statement(this, "control", blockTooltip("sp_restart_subscene", sceneOf(this).app));
    },
  },
  sp_switch_subscene: switchSubsceneBlock(false),
  sp_switch_subscene_with: switchSubsceneBlock(true),
  sp_start_sound: {
    init(this: Blockly.BlockSvg) {
      const menu = this.appendValueInput("SOUND").appendField("start sound");
      menu.connection?.setShadowState(soundMenu(soundNames(this)[0] ?? ""));
      statement(this, "sound", blockTooltip("sp_start_sound"));
    },
  },
  sp_stop_sound: {
    init(this: Blockly.BlockSvg) {
      const menu = this.appendValueInput("SOUND").appendField("stop sound");
      menu.connection?.setShadowState(soundMenu(soundNames(this)[0] ?? ""));
      statement(this, "sound", blockTooltip("sp_stop_sound"));
    },
  },
  sp_play_sound: {
    init(this: Blockly.BlockSvg) {
      const menu = this.appendValueInput("SOUND").appendField("play sound");
      menu.connection?.setShadowState(soundMenu(soundNames(this)[0] ?? ""));
      this.appendDummyInput().appendField("until done");
      statement(this, "sound", blockTooltip("sp_play_sound"));
    },
  },
  sp_spawn: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput()
        .appendField("spawn prefab")
        .appendField(new NameDropdown(prefabNames(this)[0] ?? "", prefabNames), "SCENE");
      addHole(this.appendValueInput("X").appendField("at x:"));
      addHole(this.appendValueInput("Y").appendField("y:"));
      statement(this, "control", blockTooltip("sp_spawn"));
    },
    ...spawnValues,
  },
  sp_spawn_in: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput()
        .appendField("spawn prefab")
        .appendField(new NameDropdown(prefabNames(this)[0] ?? "", prefabNames), "SCENE")
        .appendField("in")
        .appendField(new NameDropdown("node", nodesThatHold), "NODE");
      statement(this, "control", blockTooltip("sp_spawn_in"));
    },
    ...spawnValues,
  },
  sp_is_a: {
    init(this: Blockly.BlockSvg) {
      addHole(this.appendValueInput("NODE"));
      this.appendDummyInput()
        .appendField("is prefab of")
        .appendField(new NameDropdown(prefabNames(this)[0] ?? "", prefabNames), "SCENE");
      reporter(this, "control", SHAPE.hexagon);
      this.setTooltip(blockTooltip("sp_is_a"));
    },
  },
  sp_call_statement: callDefinition(true),
  sp_eval: {
    init(this: Blockly.BlockSvg) {
      addHole(this.appendValueInput("VALUE").appendField("use"));
      statement(this, "operator");
    },
  },

  // C-blocks and caps -----------------------------------------------------------

  sp_if: {
    init(this: Stateful<IfExtra>) {
      this.extra = { hasElse: false };
      addHole(this.appendValueInput("CONDITION").appendField("if"));
      this.appendDummyInput().appendField("then");
      this.appendStatementInput("THEN");
      statement(this, "control", blockTooltip("sp_if"));
    },
    saveExtraState(this: Stateful<IfExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<IfExtra>, extra: IfExtra) {
      this.extra = extra;
      if (extra.hasElse && !this.getInput("ELSE")) {
        this.appendDummyInput("ELSE_LABEL").appendField("else");
        this.appendStatementInput("ELSE");
      } else if (!extra.hasElse && this.getInput("ELSE")) {
        this.removeInput("ELSE");
        this.removeInput("ELSE_LABEL");
      }
    },
  },
  sp_while: loop(["repeat while"], "CONDITION", blockTooltip("sp_while")),
  sp_repeat: loop(["repeat"], "TIMES", blockTooltip("sp_repeat")),
  sp_for_each: {
    init(this: Blockly.BlockSvg) {
      addHole(
        this.appendValueInput("LIST")
          .appendField("for each")
          .appendField(new Blockly.FieldTextInput("item"), "ITEM")
          .appendField("in"),
      );
      this.appendStatementInput("BODY");
      statement(this, "control", blockTooltip("sp_for_each"));
    },
  },
  sp_count: {
    init(this: Blockly.BlockSvg) {
      addHole(
        this.appendValueInput("FROM")
          .appendField("count")
          .appendField(new Blockly.FieldTextInput("i"), "ITEM")
          .appendField("from"),
      );
      addHole(
        this.appendValueInput("TO").appendField(
          new SearchDropdown([
            ["to", "to"],
            ["until", "until"],
            ["down to", "down"],
          ]),
          "MODE",
        ),
      );
      this.appendStatementInput("BODY");
      statement(this, "control", blockTooltip("sp_count"));
    },
  },
  sp_break: cap("break", blockTooltip("sp_break")),
  sp_continue: cap("continue", blockTooltip("sp_continue")),
  sp_clone: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput()
        .appendField("create clone of")
        .appendField(new NameDropdown(SELF, clonable), "NODE");
      statement(this, "control", blockTooltip("sp_clone"));
    },
  },
  sp_comment: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField("//").appendField(new NoteInput("Note"), "TEXT");
      statement(this, "comment", blockTooltip("sp_comment"));
    },
  },
  sp_delete_clone: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField("delete this clone");
      this.setPreviousStatement(true);
      this.setStyle("control");
      this.setTooltip(blockTooltip("sp_delete_clone"));
    },
  },
  sp_forever: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField("forever");
      this.appendStatementInput("BODY");
      this.setPreviousStatement(true);
      this.setStyle("control");
      this.setTooltip(blockTooltip("sp_forever"));
    },
    saveExtraState(this: Blockly.BlockSvg): ForeverExtra | null {
      return this.nextConnection ? { ends: true } : null;
    },
    loadExtraState(this: Blockly.BlockSvg, extra: ForeverExtra) {
      this.setNextStatement(!!extra.ends);
    },
  },
  sp_return: {
    init(this: Stateful<ReturnExtra>) {
      this.extra = { hasValue: false };
      this.appendDummyInput("LABEL").appendField("return");
      this.setPreviousStatement(true);
      this.setInputsInline(true);
      this.setStyle("control");
      this.setTooltip(blockTooltip("sp_return"));
    },
    saveExtraState(this: Stateful<ReturnExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<ReturnExtra>, extra: ReturnExtra) {
      this.extra = extra;
      buildReturn(this);
    },
    customContextMenu(
      this: Stateful<ReturnExtra>,
      options: Blockly.ContextMenuRegistry.LegacyContextMenuOption[],
    ) {
      const { hasValue } = this.extra;
      aboveDelete(options, {
        text: hasValue ? "Remove Value" : "Add Value",
        enabled: true,
        callback: () => {
          const before = this.extra;
          this.extra = { hasValue: !hasValue };
          buildReturn(this);
          fireMutation(this, before, this.extra);
        },
      });
    },
  },

  // Reporters -------------------------------------------------------------------

  sp_number: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField(new NumberLiteral(0), "NUM");
      reporter(this, "operator");
      this.setStyle("operator_literal");
    },
  },
  sp_text: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField(new TextLiteral(""), "TEXT");
      reporter(this, "operator");
      this.setStyle("operator_literal");
    },
    setShadow(this: Blockly.BlockSvg, shadow: boolean) {
      (Object.getPrototypeOf(this) as Blockly.BlockSvg).setShadow.call(this, shadow);
      this.getField("TEXT")?.forceRerender();
    },
  },
  [CHOICE]: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField(new ChoiceDropdown(), "CHOICE");
      reporter(this, "operator");
      this.setStyle("operator_literal");
    },
    saveExtraState(this: Stateful<ChoiceExtra | null>) {
      return this.extra ?? null;
    },
    loadExtraState(this: Stateful<ChoiceExtra | null>, extra: ChoiceExtra | null) {
      this.extra = extra;
    },
  },
  sp_color: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField(new FieldColour("#000000"), "COLOR");
      reporter(this, "operator");
      this.setStyle("operator_literal");
    },
  },
  sp_boolean: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField(
        new SearchDropdown([
          ["true", "true"],
          ["false", "false"],
        ]),
        "BOOL",
      );
      reporter(this, "operator", SHAPE.hexagon);
    },
  },
  sp_var: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField(new NameDropdown("name", sharedVariables, true), "NAME");
      reporter(this, "variable");
    },
    // The palette says up front whether it's saved; on the canvas it's looked up.
    saveExtraState() {
      return null;
    },
    loadExtraState(
      this: Blockly.BlockSvg & { from?: InputSource },
      extra: { saved?: boolean; from?: InputSource } | null,
    ) {
      showSaved(this, this.inputList[0] ?? null, !!extra?.saved);
      this.from = extra?.from;
      if (this.from) this.setStyle(this.from);
    },
    onchange(this: Blockly.BlockSvg, e: Blockly.Events.Abstract) {
      if (e.isUiEvent || this.isDeadOrDying()) return;
      styleVariable(this);
    },
  },
  sp_binary: {
    init(this: Stateful<BinaryExtra>) {
      this.extra = { terms: 2 };
      const op = new BinaryDropdown((value) => {
        setShape(this, binaryShape(this, value));
        // A comparison can't chain; the menu only offers its own group once there's more.
        setTimeout(() => !this.isDeadOrDying() && buildTerms(this));
        return value;
      });
      addHole(this.appendValueInput("LEFT"));
      addHole(this.appendValueInput("RIGHT").appendField(op, "OP"));
      reporter(this, "operator");
      buildTerms(this);
    },
    saveExtraState(this: Stateful<BinaryExtra>) {
      return this.extra.terms > 2 ? this.extra : null;
    },
    loadExtraState(this: Stateful<BinaryExtra>, extra: BinaryExtra | null) {
      this.extra = extra ?? { terms: 2 };
      buildTerms(this);
    },
    customContextMenu(
      this: Stateful<BinaryExtra>,
      options: Blockly.ContextMenuRegistry.LegacyContextMenuOption[],
    ) {
      if (!chains(String(this.getFieldValue("OP")))) return;
      aboveDelete(
        options,
        { text: "Add Term", enabled: true, callback: () => setTerms(this, this.extra.terms + 1) },
        {
          text: "Remove Term",
          enabled: this.extra.terms > 2,
          disabledWhy: "It needs at least two terms.",
          callback: () => setTerms(this, this.extra.terms - 1),
        },
      );
    },
  },
  sp_unary: {
    init(this: Blockly.BlockSvg) {
      const op = new UnaryLabel("not");
      op.setValidator((value) => {
        setShape(this, value === "not" ? SHAPE.hexagon : SHAPE.round);
        return value;
      });
      addHole(this.appendValueInput("OPERAND").appendField(op, "OP"));
      reporter(this, "operator", SHAPE.hexagon);
    },
  },
  sp_conditional: {
    init(this: Blockly.BlockSvg) {
      addHole(this.appendValueInput("CONDITION").appendField("if"));
      addHole(this.appendValueInput("THEN").appendField("then"));
      addHole(this.appendValueInput("ELSE").appendField("else"));
      this.setInputsInline(true);
      reporter(this, "operator", SHAPE.round);
      this.setTooltip(blockTooltip("sp_conditional"));
    },
  },
  sp_call: callDefinition(false),
  sp_list: {
    init(this: Stateful<ListExtra>) {
      this.extra = { elementType: { kind: "number" }, count: 0 };
      this.appendDummyInput("HEAD").appendField("list of");
      loadList(this, this.extra);
      reporter(this, "list");
      this.setTooltip(blockTooltip("sp_list"));
    },
    saveExtraState(this: Stateful<ListExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<ListExtra>, extra: ListExtra) {
      loadList(this, extra);
    },
    customContextMenu(
      this: Stateful<ListExtra>,
      options: Blockly.ContextMenuRegistry.LegacyContextMenuOption[],
    ) {
      const resize = (count: number) => loadList(this, { ...this.extra, count });
      const removeAt = (i: number) => {
        Blockly.Events.setGroup(true);
        try {
          const slot = (j: number) => this.getInput(`ITEM${j}`)?.connection;
          const removed = slot(i)?.targetBlock();
          if (removed && !removed.isShadow()) removed.dispose(true);
          for (let j = i + 1; j < this.extra.count; j++) {
            const moving = slot(j)?.targetBlock();
            if (!moving || moving.isShadow()) continue;
            moving.unplug();
            slot(j - 1)?.connect(moving.outputConnection!);
          }
          const before = this.extra;
          resize(this.extra.count - 1);
          fireMutation(this, before, this.extra);
        } finally {
          Blockly.Events.setGroup(false);
        }
      };
      aboveDelete(
        options,
        { text: "Add Item", enabled: true, callback: () => resize(this.extra.count + 1) },
        ...choicesMenu(
          "Remove Item",
          Array.from({ length: this.extra.count }, (_, i) => ({
            text: itemText(this.getInput(`ITEM${i}`)?.connection?.targetBlock() ?? null, i),
            callback: () => removeAt(i),
          })),
        ),
      );
    },
  },
  sp_record: {
    init(this: Stateful<RecordExtra>) {
      this.extra = { name: "", fields: [] };
      this.appendDummyInput("HEAD").appendField("new", "LABEL");
      reporter(this, "list");
    },
    saveExtraState(this: Stateful<RecordExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<RecordExtra>, extra: RecordExtra) {
      this.extra = extra;
      this.setFieldValue(`new ${extra.name}`, "LABEL");
      for (const field of extra.fields) {
        if (!this.getInput(`FIELD_${field}`)) {
          addHole(this.appendValueInput(`FIELD_${field}`).appendField(`${field}:`));
        }
      }
    },
  },
  sp_field: {
    init(this: Blockly.BlockSvg) {
      addHole(
        this.appendValueInput("TARGET")
          .appendField(new NameDropdown("field", allFields), "NAME")
          .appendField("of"),
      );
      reporter(this, "variable");
      this.setTooltip(blockTooltip("sp_field"));
    },
  },
  sp_prop: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput()
        .appendField(new PropDropdown("text", propNames, true), "PROP")
        .appendField("of")
        .appendField(new NameDropdown("node", propNodes), "NODE");
      reporter(this, "node");
      this.setTooltip(blockTooltip("sp_prop"));
    },
    onchange(this: Blockly.BlockSvg, e: Blockly.Events.Abstract) {
      if (e instanceof Blockly.Events.BlockChange && e.blockId === this.id && e.name === "NODE")
        followNode(this, "PROP");
    },
  },
  sp_index: {
    init(this: Blockly.BlockSvg) {
      addHole(this.appendValueInput("INDEX").appendField("item"));
      addHole(this.appendValueInput("TARGET").appendField("of"));
      reporter(this, "list");
      this.setTooltip(blockTooltip("sp_index"));
    },
  },

  // Classes -------------------------------------------------------------------

  sp_class: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput("HEAD")
        .appendField("class", "KIND")
        .appendField(new NameInput("Thing"), "NAME");
      this.setNextStatement(true, MEMBER);
      this.setStyle("function");
      this.setTooltip(blockTooltip("sp_class"));
    },
    saveExtraState(this: Blockly.BlockSvg): ClassExtra {
      const parent = this.getField("PARENT")?.getValue() as string | undefined;
      return {
        ...(parent && { extends: parent }),
        ...(isAbstract(this) && { abstract: true }),
      };
    },
    loadExtraState(this: Blockly.BlockSvg, extra: ClassExtra) {
      showParent(this, extra.extends);
      this.setFieldValue(extra.abstract ? ABSTRACT : "class", "KIND");
    },
    onchange: keepMembersApart,
    customContextMenu(
      this: Blockly.BlockSvg,
      options: Blockly.ContextMenuRegistry.LegacyContextMenuOption[],
    ) {
      const parent = this.getField("PARENT")?.getValue() as string | undefined;
      const others = otherClasses(this);
      const change = (next: string | undefined) => {
        const before = this.saveExtraState!() as ClassExtra;
        showParent(this, next);
        fireMutation(this, before, this.saveExtraState!() as ClassExtra);
      };
      const abstract = isAbstract(this);
      aboveDelete(
        options,
        parent
          ? { text: `Stop Extending ${parent}`, enabled: true, callback: () => change(undefined) }
          : {
              text: others.length > 0 ? "Extend Another Class" : "No Classes to Extend",
              enabled: others.length > 0,
              callback: () => change(others[0]),
            },
        {
          text: abstract ? "Make Not Abstract" : "Make Abstract",
          enabled: true,
          callback: () => {
            const before = this.saveExtraState!() as ClassExtra;
            this.setFieldValue(abstract ? "class" : ABSTRACT, "KIND");
            fireMutation(this, before, this.saveExtraState!() as ClassExtra);
          },
        },
      );
    },
  },
  sp_class_field: {
    init(this: Blockly.BlockSvg) {
      addHole(
        this.appendValueInput("VALUE")
          .appendField(new OptionDropdown(FIELD_MODIFIERS, "public"), "MODIFIERS")
          .appendField(new Blockly.FieldTextInput("name"), "NAME")
          .appendField(":")
          .appendField(
            new TypeDropdown({ kind: "number" }, (type) => fitLiteral(this, "VALUE", type)),
            "TYPE",
          )
          .appendField("="),
      );
      member(this, "variable", blockTooltip("sp_class_field"));
    },
    onchange: keepMembersApart,
  },
  sp_method: {
    init(this: Stateful<FunctionExtra>) {
      this.extra = { params: [], returns: { kind: "void" } };
      this.appendDummyInput("SIGNATURE")
        .appendField(new OptionDropdown(MODIFIERS, "public"), "MODIFIERS")
        .appendField("method", "ABSTRACT")
        .appendField(new NameInput("doSomething"), "NAME");
      this.appendStatementInput("BODY");
      buildSignature(this);
      member(this, "function", blockTooltip("sp_method"));
    },
    saveExtraState(this: Stateful<FunctionExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<FunctionExtra>, extra: FunctionExtra) {
      this.extra = extra;
      showBody(this);
      buildSignature(this);
    },
    onchange: keepMembersApart,
    customContextMenu(
      this: Stateful<FunctionExtra>,
      options: Blockly.ContextMenuRegistry.LegacyContextMenuOption[],
    ) {
      signatureMenu.call(this, options);
      const { abstract, ...rest } = this.extra;
      if (!abstract && !isAbstract(this.getRootBlock())) return;
      const plain = !String(this.getFieldValue("MODIFIERS")).match(/static|private/);
      aboveDelete(options, {
        text: abstract ? "Make Concrete (unabstract)" : "Make Abstract",
        enabled: !!abstract || (plain && !this.getInputTargetBlock("BODY")),
        callback: () => {
          const before = this.extra;
          this.extra = abstract ? rest : { ...rest, abstract: true };
          showBody(this);
          buildSignature(this);
          fireMutation(this, before, this.extra);
        },
      });
    },
  },
  sp_constructor: {
    init(this: Stateful<FunctionExtra>) {
      this.extra = { params: [], returns: { kind: "void" } };
      this.appendDummyInput("SIGNATURE").appendField("constructor");
      this.appendStatementInput("BODY");
      buildSignature(this);
      member(this, "function", blockTooltip("sp_constructor"));
    },
    saveExtraState(this: Stateful<FunctionExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<FunctionExtra>, extra: FunctionExtra) {
      this.extra = extra;
      buildSignature(this);
    },
    onchange: keepMembersApart,
    customContextMenu: signatureMenu,
  },
  sp_super: {
    init(this: Stateful<ArgsExtra>) {
      this.extra = { arity: 0 };
      this.appendDummyInput("HEAD").appendField("super");
      statement(this, "function", blockTooltip("sp_super"));
    },
    saveExtraState(this: Stateful<ArgsExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<ArgsExtra>, extra: ArgsExtra) {
      this.extra = extra;
      const parent = this.getRootBlock().getField("PARENT")?.getValue() as string | undefined;
      const params = parent ? paramsOfConstructor(classesOf(this), parent) : [];
      showArgs(this, params);
    },
  },
  sp_this: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField("this");
      reporter(this, "variable");
      this.setTooltip(blockTooltip("sp_this"));
    },
  },
  sp_parent: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField("super");
      reporter(this, "variable");
      this.setTooltip(blockTooltip("sp_parent"));
    },
  },
  sp_new: {
    init(this: Stateful<ArgsExtra>) {
      this.extra = { arity: 0 };
      this.appendDummyInput("HEAD")
        .appendField("new")
        .appendField(new NameDropdown("Thing", classNames), "CLASS");
      reporter(this, "function");
      this.setTooltip(blockTooltip("sp_new"));
    },
    saveExtraState(this: Stateful<ArgsExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<ArgsExtra>, extra: ArgsExtra) {
      this.extra = extra;
      showArgs(this, paramsOfConstructor(classesOf(this), this.getFieldValue("CLASS") as string));
    },
    onchange(this: Stateful<ArgsExtra>, e: Blockly.Events.Abstract) {
      if (e instanceof Blockly.Events.BlockChange && e.blockId === this.id && e.name === "CLASS")
        followArgs(
          this,
          paramsOfConstructor(classesOf(this), this.getFieldValue("CLASS") as string),
        );
    },
  },
  sp_method_value: methodCall(false, false),
  sp_method_call: methodCall(true, false),
  sp_static_value: methodCall(false, true),
  sp_static_call: methodCall(true, true),
  sp_static_field: {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput()
        .appendField(new NameDropdown("field", (b) => membersOf(b, "field", true)), "NAME")
        .appendField("of")
        .appendField(new NameDropdown("Thing", classNames), "CLASS");
      reporter(this, "variable");
      this.setTooltip(blockTooltip("sp_static_field"));
    },
  },
  sp_set_static: {
    init(this: Blockly.BlockSvg) {
      addHole(
        this.appendValueInput("VALUE")
          .appendField("set")
          .appendField(new NameDropdown("field", (b) => membersOf(b, "field", true)), "NAME")
          .appendField("of")
          .appendField(new NameDropdown("Thing", classNames), "CLASS")
          .appendField("to"),
      );
      statement(this, "variable", blockTooltip("sp_set_static"));
    },
  },
};

const MEMBER_TYPES = new Set(["sp_class", "sp_class_field", "sp_method", "sp_constructor"]);

// Blockly lets an unchecked statement meet a checked one, so members and statements are kept
// apart here: whichever was dropped in the wrong place is bumped away.
function keepMembersApart(this: Blockly.Block, e: Blockly.Events.Abstract) {
  if (this.isInFlyout || !(e instanceof Blockly.Events.BlockMove)) return;
  const above = this.previousConnection?.targetConnection;
  const host = above?.getSourceBlock();
  if (host && (host.nextConnection !== above || !MEMBER_TYPES.has(host.type))) this.unplug(true);
  const next = this.getNextBlock();
  if (next && !MEMBER_TYPES.has(next.type)) next.unplug(false);
}

function member(block: Blockly.Block, style: string, tooltip: string) {
  block.setPreviousStatement(true, MEMBER);
  block.setNextStatement(true, MEMBER);
  block.setInputsInline(true);
  block.setStyle(style);
  block.setTooltip(tooltip);
}

const ABSTRACT = "abstract class";
const isAbstract = (hat: Blockly.Block | null) => hat?.getFieldValue("KIND") === ABSTRACT;

function showBody(block: Stateful<FunctionExtra>) {
  const has = !!block.getInput("BODY");
  if (block.extra.abstract && has) block.removeInput("BODY");
  else if (!block.extra.abstract && !has) block.appendStatementInput("BODY");
  const field = block.getField("ABSTRACT");
  field?.setValue(block.extra.abstract ? "abstract method" : "method");
}

function showParent(block: Blockly.Block, parent: string | undefined) {
  if (block.getInput("PARENT_ROW")) block.removeInput("PARENT_ROW");
  if (!parent) return;
  block
    .appendDummyInput("PARENT_ROW")
    .appendField("extends")
    .appendField(new NameDropdown(parent, otherClasses), "PARENT");
}

function showArgs(block: Stateful<ArgsExtra>, params: Param[]) {
  const { arity } = block.extra;
  for (let i = arity; block.getInput(`ARG${i}`); i++) block.removeInput(`ARG${i}`);
  for (let i = 0; i < arity; i++) {
    const label = arity > 1 ? `${params[i]?.name ?? `input ${i + 1}`}:` : "";
    const input = block.getInput(`ARG${i}`) ?? addHole(block.appendValueInput(`ARG${i}`));
    const field = block.getField(`LABEL${i}`);
    if (field) field.setValue(label);
    else input.appendField(new Blockly.FieldLabel(label), `LABEL${i}`);
  }
}

function followArgs(block: Stateful<ArgsExtra>, params: Param[]) {
  if (params.length === block.extra.arity) return showArgs(block, params);
  const before = block.extra;
  block.extra = { ...block.extra, arity: params.length };
  showArgs(block, params);
  fireMutation(block, before, block.extra);
}

function methodCall(isStatement: boolean, isStatic: boolean) {
  return {
    init(this: Stateful<ArgsExtra>) {
      this.extra = { arity: 0 };
      const method = new NameDropdown("method", (b) => membersOf(b, "method", isStatic));
      if (isStatic) {
        this.appendDummyInput("HEAD")
          .appendField("call")
          .appendField(method, "METHOD")
          .appendField("on")
          .appendField(new NameDropdown("Thing", classNames), "CLASS");
      } else {
        addHole(
          this.appendValueInput("TARGET")
            .appendField("call")
            .appendField(method, "METHOD")
            .appendField("on"),
        );
      }
      if (isStatement) statement(this, "function");
      else reporter(this, "function");
      this.setTooltip(blockTooltip(isStatic ? "sp_static_call" : "sp_method_call"));
    },
    saveExtraState(this: Stateful<ArgsExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<ArgsExtra>, extra: ArgsExtra) {
      this.extra = extra;
      showArgs(this, paramsOfMethod(this, isStatic));
    },
    onchange(this: Stateful<ArgsExtra>, e: Blockly.Events.Abstract) {
      if (!(e instanceof Blockly.Events.BlockChange) || e.blockId !== this.id) return;
      if (e.name === "CLASS") {
        const offered = membersOf(this, "method", true);
        const current = this.getFieldValue("METHOD") as string;
        if (offered.length && !offered.includes(current)) this.setFieldValue(offered[0]!, "METHOD");
      }
      if (e.name === "METHOD") followArgs(this, paramsOfMethod(this, isStatic));
    },
  };
}

function signatureMenu(
  this: Stateful<FunctionExtra>,
  options: Blockly.ContextMenuRegistry.LegacyContextMenuOption[],
) {
  aboveDelete(options, { text: "Add Input", enabled: true, callback: () => addParam(this) });
  // Optional inputs come last, so only the one at the boundary can switch.
  const params = this.extra.params;
  const { required } = arityOf(params);
  const lastRequired = params[required - 1];
  const start = lastRequired && startingDefault(lastRequired.type);
  if (lastRequired && start !== undefined)
    aboveDelete(
      options,
      ...choicesMenu("Make Optional", [
        {
          text: `“${lastRequired.name}”`,
          callback: () =>
            setSignature(this, {
              ...this.extra,
              params: params.map((p) => (p === lastRequired ? { ...p, default: start } : p)),
            }),
        },
      ]),
    );
  const firstOptional = params[required];
  if (firstOptional)
    aboveDelete(
      options,
      ...choicesMenu("Make Required", [
        {
          text: `“${firstOptional.name}”`,
          callback: () =>
            setSignature(this, {
              ...this.extra,
              params: params.map((p) => (p === firstOptional ? { name: p.name, type: p.type } : p)),
            }),
        },
      ]),
    );
  if (this.extra.params.length > 1) {
    const column = stacksInputs(this.extra);
    aboveDelete(options, {
      text: column ? "Put Inputs in a Row" : "Stack Inputs",
      enabled: true,
      callback: () => setSignature(this, { ...this.extra, inputs: column ? "row" : "column" }),
    });
  }
  aboveDelete(
    options,
    ...choicesMenu(
      "Remove Input",
      this.extra.params.map((param, i) => ({
        text: `“${param.name}”`,
        callback: () =>
          setSignature(this, {
            ...this.extra,
            params: this.extra.params.filter((_, j) => j !== i),
          }),
      })),
    ),
  );
}

// A public variable shows in the Inspector, where each node with this script sets its own.
function showAccess(block: Stateful<LetExtra>) {
  const input = block.getInput("VALUE");
  if (!input) return;
  showType(block, input);
  const words = [block.extra.public && "public", block.extra.static && "static"]
    .filter(Boolean)
    .join(" ");
  const field = block.getField("ACCESS");
  if (field && field.getValue() !== words) input.removeField("ACCESS");
  if (words && block.getField("ACCESS")?.getValue() !== words)
    input.insertFieldAt(block.getField("SAVED") ? 1 : 0, new Blockly.FieldLabel(words), "ACCESS");
  const { saved, storage } = block.extra;
  showSaved(block, input, !!saved, storage);
  const kind = variableKind(storage);
  const kept = !saved
    ? ""
    : storage
      ? ` ${kind ? `${kind.title}: ${kind.description}` : blockTooltip("sp_global_kept_off")}`
      : ` ${blockTooltip("sp_global_saved")}`;
  const shared = block.extra.static ? ` ${blockTooltip("sp_global_static")}` : "";
  block.setTooltip(
    blockTooltip(block.extra.public ? "sp_global_public" : "sp_global") + shared + kept,
  );
}

function showType(block: Stateful<LetExtra>, input: Blockly.Input) {
  const { type } = block.extra;
  const wanted = type && JSON.stringify(type);
  const field = block.getField("TYPE");
  if (field?.getValue() === wanted) return;
  if (!type) {
    for (const name of input.fieldRow.map((field) => field.name))
      if (name?.startsWith("TYPE")) input.removeField(name);
    return;
  }
  const at = input.fieldRow.findIndex((f) => f.name === "NAME") + 1;
  if (!block.getField("TYPE_COLON"))
    input.insertFieldAt(at, new Blockly.FieldLabel(":"), "TYPE_COLON");
  showTypeParts(input, at + 1, type, (next) => setVariableType(block, next));
}

/** Colors a variable by where it comes from: an event's or function's inputs have its color. */
export function styleVariable(block: Blockly.Block & { from?: InputSource }) {
  const name = String(block.getFieldValue("NAME"));
  const declared = declarationOf(block, name);
  const program = programOf(block);
  const shared = [...(program?.globals ?? []), ...(program?.stores ?? [])].some(
    (d) => d.name === name,
  );
  // A block that isn't in a script yet still belongs to what it came from.
  const from = declared
    ? inputSource(declared)
    : shared
      ? undefined
      : (block.from ?? sourceNamed(block.workspace, name));
  const style = from ?? "variable";
  if (block.getStyleName() !== style) block.setStyle(style);
  // The palette's says so itself.
  if (hooks.has(block.workspace))
    showSaved(block, block.inputList[0] ?? null, !declared && isSavedName(block, name));
}

function takeSignalParams(block: Stateful<SignalExtra>, params: Param[]) {
  const filter = !!signalFilters(block);
  const before = block.extra;
  if (JSON.stringify(params) === JSON.stringify(before.params) && filter === !!before.filter)
    return;
  block.extra = { params, ...(filter && { filter }) };
  showSignalParams(block);
  fireMutation(block, before, block.extra);
}

function showSignalParams(block: Stateful<SignalExtra>) {
  // A signal like animationEvent waits for one of its values, picked from a dropdown.
  const head = block.getInput("HEAD");
  if (block.extra.filter && !block.getField("FILTER")) {
    head?.appendField(new FilterDropdown(), "FILTER");
  } else if (!block.extra.filter && block.getField("FILTER")) head?.removeField("FILTER");
  showSignalInputs(block);
}

function showSignalInputs(block: Stateful<SignalExtra>) {
  if (block.getInput("PARAMS")) block.removeInput("PARAMS");
  // The picked value is already in the dropdown. In a copy's signal the copy comes first.
  const picked = String(block.getFieldValue("FILTER") ?? ANY) !== ANY;
  const known = picked ? (block.type === "sp_when_copy_signal" ? 1 : 0) : -1;
  const shown = block.extra.params.map((param, i) => ({ param, i })).filter(({ i }) => i !== known);
  if (!shown.length) return;
  const row = block.appendDummyInput("PARAMS").appendField("with");
  for (const { param, i } of shown)
    row.appendField(new ParamChip(param, (chip) => editSignalParam(block, i, chip)));
}

function editSignalParam(block: Stateful<SignalExtra>, i: number, chip: ParamChip) {
  const params = block.extra.params;
  const param = params[i];
  if (!param) return;
  openParamMenu(block, chip, {
    param,
    taken: params.filter((_, j) => j !== i).map((p) => p.name),
    anchor: () => chip.getSvgRoot() ?? null,
    stacked: false,
    fixed: true,
    canToggleDefault: false,
    canMoveBack: false,
    canMoveForward: false,
    set: (next) => {
      if (block.isDeadOrDying()) return;
      const before = block.extra;
      block.extra = { ...before, params: before.params.map((p, j) => (j === i ? next : p)) };
      chip.show(next);
      fireMutation(block, before, block.extra);
    },
    move: () => {},
    remove: () => {},
  });
}

function showFrameParam(chip: ParamChip) {
  const block = chip.getSourceBlock();
  if (!block) return;
  openParamMenu(block, chip, {
    param: FRAME_PARAMS[0]!,
    taken: [],
    anchor: () => chip.getSvgRoot() ?? null,
    stacked: false,
    fixed: true,
    about: "The seconds since the last frame.",
    canToggleDefault: false,
    canMoveBack: false,
    canMoveForward: false,
    set: () => {},
    move: () => {},
    remove: () => {},
  });
}

function openParamMenu(block: Blockly.Block, chip: ParamChip, request: Omit<ParamRequest, "done">) {
  const open = hooks.get(block.workspace)?.editParam;
  const root = chip.getSvgRoot();
  if (!open || !root) return;
  const focus = Blockly.getFocusManager();
  const release = focus.ephemeralFocusTaken() ? undefined : focus.takeEphemeralFocus(root);
  let released = false;
  // Focus goes to the menu, so the input it's for is marked here.
  const mark = (on: boolean) => request.anchor()?.classList.toggle("sp-param-open", on);
  mark(true);
  open({
    colors: blockColors(block),
    ...request,
    set: (param) => {
      request.set(param);
      mark(true);
    },
    done: (restore) => {
      if (released) return;
      released = true;
      mark(false);
      root.classList.remove("sp-param-open");
      release?.(restore);
    },
  });
}

function stacksInputs(extra: FunctionExtra) {
  return extra.inputs === "column";
}

function paramBlockOf(block: Blockly.Block | undefined, i: number) {
  const found = block?.getInput(`PARAM${i}`)?.connection?.targetBlock();
  return found?.type === PARAM ? (found as Stateful<Param>) : undefined;
}

function editOwnParam(chip: ParamChip) {
  const input = chip.getSourceBlock()?.outputConnection?.targetConnection?.getParentInput();
  const owner = input?.getSourceBlock() as Stateful<FunctionExtra> | undefined;
  if (input && owner) editParam(owner, Number(input.name.slice("PARAM".length)), chip);
}

function buildSignature(block: Stateful<FunctionExtra>) {
  for (let i = 0; block.getInput(`PARAM${i}`); i++) block.removeInput(`PARAM${i}`);
  for (let i = 0; block.getInput(`BREAK${i}`); i++) block.removeInput(`BREAK${i}`);
  if (block.getInput("END")) block.removeInput("END");
  const { params } = block.extra;
  // Stacked inputs each end their row; inputs stay inline, so the parameters sit in the header.
  const column = stacksInputs(block.extra) && params.length > 0;
  const added: string[] = [];
  let breaks = 0;
  const breakRow = () => {
    if (column) added.push(block.appendEndRowInput(`BREAK${breaks++}`).name);
  };
  breakRow();
  params.forEach((param, i) => {
    const input = block.appendValueInput(`PARAM${i}`).setCheck(PARAM);
    input.connection?.setShadowState({ type: PARAM, extraState: param });
    added.push(input.name);
    breakRow();
  });
  added.push("END");
  const end = block.appendDummyInput("END");
  end.appendField(
    new FieldIcon("add", 18, "Add an input", (field) => {
      const source = field.getSourceBlock();
      if (source) addParam(source as Stateful<FunctionExtra>);
    }),
  );
  if (block.type !== "sp_constructor")
    end.appendField("returns").appendField(
      new TypeDropdown(
        block.extra.returns,
        (returns) => {
          block.extra = { ...block.extra, returns };
        },
        true,
      ),
    );
  if (block.getInput("BODY")) for (const name of added) block.moveInputBefore(name, "BODY");
  block.setInputsInline(true);
}

function buildReturn(block: Stateful<ReturnExtra>) {
  const has = !!block.getInput("VALUE");
  if (block.extra.hasValue && !has) {
    block.removeInput("LABEL");
    addHole(block.appendValueInput("VALUE").appendField("return"));
  } else if (!block.extra.hasValue && has) {
    block.removeInput("VALUE");
    block.appendDummyInput("LABEL").appendField("return");
  }
}

function buildTerms(block: Stateful<BinaryExtra>) {
  const { terms } = block.extra;
  for (let i = 2; block.getInput(`ARG${i}`); i++) {
    if (i < terms) continue;
    for (let j = i; block.getInput(`ARG${j}`); j++) block.removeInput(`ARG${j}`);
    break;
  }
  if (block.getInput("END")) block.removeInput("END");
  for (let i = 2; i < terms; i++) {
    if (block.getInput(`ARG${i}`)) continue;
    const previous = String(block.getFieldValue(i === 2 ? "OP" : `OP${i - 1}`) ?? "+");
    const op = new BinaryDropdown();
    const input = block.appendValueInput(`ARG${i}`).appendField(op, `OP${i}`);
    // Same kind of empty slot as the right side: a number slot in math, a hole in and/or.
    const shadow = block.getInput("RIGHT")?.connection?.getShadowState(false);
    input.connection?.setShadowState({ type: shadow?.type ?? HOLE });
    op.setValue(previous);
  }
  if (!getSetting("editor.inputButtons") || !chains(String(block.getFieldValue("OP")))) return;
  const end = block.appendDummyInput("END");
  if (terms > 2)
    end.appendField(
      new FieldIcon("remove", 18, "Remove the last term", (field) => {
        const source = field.getSourceBlock() as Stateful<BinaryExtra> | null;
        if (source) setTerms(source, source.extra.terms - 1);
      }),
    );
  end.appendField(
    new FieldIcon("add", 18, "Add a term", (field) => {
      const source = field.getSourceBlock() as Stateful<BinaryExtra> | null;
      if (source) setTerms(source, source.extra.terms + 1);
    }),
  );
}

function setTerms(block: Stateful<BinaryExtra>, terms: number) {
  if (terms < 2) return;
  Blockly.Events.setGroup(true);
  try {
    const removed = block.getInput(`ARG${terms}`)?.connection?.targetBlock();
    if (removed && !removed.isShadow()) removed.dispose(true);
    const before = block.extra;
    const ids = before.ids?.slice(0, terms - 1);
    block.extra = { terms, ...(ids && { ids }) };
    buildTerms(block);
    fireMutation(block, before, block.extra);
  } finally {
    Blockly.Events.setGroup(false);
  }
}

function setSignature(block: Stateful<FunctionExtra>, extra: FunctionExtra) {
  const before = block.extra;
  block.extra = extra;
  buildSignature(block);
  fireMutation(block, before, extra);
}

/** Typed-in text, in quotes to tell it from a number or a name. */
class TextLiteral extends Blockly.FieldTextInput {
  protected override getDisplayText_() {
    const text = super.getDisplayText_();
    return this.isBeingEdited_ ? text : `“${this.getValue() ? text : ""}”`;
  }
}

/** A typed-in number. Typing something that isn't one makes it text, instead of losing it. */
class NumberLiteral extends Blockly.FieldNumber {
  protected override widgetDispose_() {
    const block = this.getSourceBlock();
    const typed = this.isTextValid_ ? "" : (this.htmlInput_?.value ?? "");
    super.widgetDispose_();
    if (!block || !typed.trim()) return;
    // Once Blockly has put the editor away and given focus back to this field.
    setTimeout(() => !block.isDeadOrDying() && turnIntoText(block, typed));
  }
}

const SLOT_CHANGE = "sprocket_slot_change";

interface SlotChangeJson extends Blockly.Events.BlockBaseJson {
  input: string;
  before: BlockState;
  after: BlockState;
}

// Blockly leaves everything about shadows out of undo, so what's typed in a slot can't come back.
class SlotChange extends Blockly.Events.BlockBase {
  override type = SLOT_CHANGE;
  constructor(
    owner?: Blockly.Block,
    private input = "",
    private before: BlockState = { type: HOLE },
    private after: BlockState = { type: HOLE },
  ) {
    super(owner);
  }
  override toJson(): SlotChangeJson {
    const { input, before, after } = this;
    return { ...super.toJson(), input, before, after };
  }
  static fromJson(json: SlotChangeJson, workspace: Blockly.Workspace, event?: unknown) {
    const made = super.fromJson(json, workspace, event ?? new SlotChange()) as SlotChange;
    made.input = json.input;
    made.before = json.before;
    made.after = json.after;
    return made;
  }
  override run(forward: boolean) {
    const owner = this.getEventWorkspace_().getBlockById(this.blockId ?? "");
    owner?.getInput(this.input)?.connection?.setShadowState(forward ? this.after : this.before);
  }
}

/** Puts `text` where a typed-in number is, as one step to undo. */
export function turnIntoText(literal: Blockly.Block, text: string) {
  const slot = literal.outputConnection?.targetConnection;
  const after: BlockState = { type: "sp_text", id: literal.id, fields: { TEXT: text } };
  const group = Blockly.Events.getGroup();
  if (!group) Blockly.Events.setGroup(true);
  try {
    if (literal.isShadow()) {
      if (slot) setSlot(slot, after);
      return;
    }
    const { workspace } = literal;
    const { x, y } = literal.getRelativeToSurfaceXY();
    literal.dispose(false);
    const typed: BlockState = { type: after.type, fields: after.fields };
    if (slot) appendTo(slot, typed);
    else
      Blockly.serialization.blocks.append(
        { ...(typed as Blockly.serialization.blocks.State), x, y },
        workspace,
        { recordUndo: true },
      );
  } finally {
    Blockly.Events.setGroup(group);
  }
}

// Scratch's number slots are round, and a short number is a short oval.
class RoundNumberField extends Blockly.FieldNumber {
  protected override updateSize_(margin?: number) {
    super.updateSize_(margin);
    const { width, height } = this.size_;
    const min = height * SLOT_MIN_RATIO;
    if (width >= min) return;
    const pad = margin ?? this.getConstants()!.FIELD_BORDER_RECT_X_PADDING;
    super.updateSize_(pad + (min - width) / 2);
  }
  protected override positionBorderRect_() {
    super.positionBorderRect_();
    const radius = String(this.size_.height / 2);
    this.borderRect_?.setAttribute("rx", radius);
    this.borderRect_?.setAttribute("ry", radius);
  }
}

function widgetField(field: FieldDefinition): Blockly.Field | undefined {
  if (field.options) return undefined;
  if (field.widget === "color" && field.type === "text")
    return new FieldColour(String(field.default));
  if (field.type !== "number") return undefined;
  const value = Number(field.default);
  if (field.widget === "angle")
    return new FieldAngle(value, undefined, {
      min: field.min,
      max: field.max,
      precision: field.step,
    });
  if (field.widget === "slider" && field.min !== undefined && field.max !== undefined)
    return new FieldSlider(value, field.min, field.max, field.step);
  return undefined;
}

function editParam(block: Stateful<FunctionExtra>, i: number, chip: ParamChip) {
  const params = block.extra.params;
  const param = params[i];
  if (!param) return;
  // Changing a signature reloads the script, which swaps in new blocks with the same ids.
  const { workspace, id } = block;
  const live = () => {
    const found = workspace.getBlockById(id) as Stateful<FunctionExtra> | null;
    return found && !found.isDeadOrDying() ? found : undefined;
  };
  const chipOf = (b: Blockly.Block | undefined) =>
    paramBlockOf(b, i)?.getField("PARAM") as ParamChip | null | undefined;
  const { required } = arityOf(params);
  const optional = (j: number) => params[j]?.default !== undefined;
  const canMove = (j: number) => j >= 0 && j < params.length && optional(j) === optional(i);
  const write = (next: (params: Param[]) => Param[]) => {
    const b = live();
    if (b) setSignature(b, { ...b.extra, params: next(b.extra.params) });
  };
  openParamMenu(block, chip, {
    param,
    taken: params.filter((_, j) => j !== i).map((p) => p.name),
    anchor: () => chipOf(live())?.getSvgRoot() ?? null,
    stacked: stacksInputs(block.extra),
    canToggleDefault: optional(i)
      ? i === required
      : i === required - 1 && startingDefault(param.type) !== undefined,
    canMoveBack: canMove(i - 1),
    canMoveForward: canMove(i + 1),
    set: (next) => {
      const b = live();
      if (!b) return;
      const before = b.extra;
      b.extra = { ...before, params: before.params.map((p, j) => (j === i ? next : p)) };
      const shown = paramBlockOf(b, i);
      if (shown) shown.extra = next;
      chipOf(b)?.show(next);
      fireMutation(b, before, b.extra);
    },
    move: (by) =>
      write((list) => {
        const next = [...list];
        [next[i], next[i + by]] = [next[i + by]!, next[i]!];
        return next;
      }),
    remove: () => write((list) => list.filter((_, j) => j !== i)),
  });
}

function addParam(block: Stateful<FunctionExtra>) {
  const taken = new Set(block.extra.params.map((p) => p.name));
  let n = block.extra.params.length + 1;
  while (taken.has(`input${n}`)) n++;
  const params = block.extra.params;
  // After an optional input, a new one is optional too: required ones can't follow it.
  const added: Param = {
    name: `input${n}`,
    type: { kind: "number" },
    ...(params.at(-1)?.default !== undefined && { default: 0 }),
  };
  setSignature(block, { ...block.extra, params: [...params, added] });
}

function loop(labels: string[], input: string, tooltip: string) {
  return {
    init(this: Blockly.BlockSvg) {
      const head = addHole(this.appendValueInput(input));
      for (const label of labels) head.appendField(label);
      this.appendStatementInput("BODY");
      statement(this, "control", tooltip);
    },
  };
}

/** A block that ends its stack. */
function cap(label: string, tooltip: string) {
  return {
    init(this: Blockly.BlockSvg) {
      this.appendDummyInput().appendField(label);
      this.setPreviousStatement(true);
      this.setStyle("control");
      this.setTooltip(tooltip);
    },
  };
}

const LOOP_BLOCKS = new Set(["sp_repeat", "sp_while", "sp_for_each", "sp_count", "sp_forever"]);

/** A "forever" takes blocks under it only while a "break" inside can end it. */
export function fitForevers(blocks: readonly Blockly.Block[]) {
  const ending = new Set<Blockly.Block>();
  for (const block of blocks) {
    if (block.type !== "sp_break") continue;
    let loop = block.getSurroundParent();
    while (loop && !LOOP_BLOCKS.has(loop.type)) loop = loop.getSurroundParent();
    if (loop) ending.add(loop);
  }
  for (const block of blocks) {
    if (block.type !== "sp_forever") continue;
    // Blocks already under it stay until someone moves them.
    const ends = ending.has(block) || !!block.getNextBlock();
    if (ends !== !!block.nextConnection) block.setNextStatement(ends);
  }
}

function callDefinition(isStatement: boolean) {
  return {
    init(this: Stateful<CallExtra>) {
      this.extra = { name: "", arity: 0 };
      if (isStatement) statement(this, "function");
      else reporter(this, "function");
    },
    saveExtraState(this: Stateful<CallExtra>) {
      return this.extra;
    },
    loadExtraState(this: Stateful<CallExtra>, extra: CallExtra) {
      this.extra = extra;
      this.setStyle(callCategory(extra.name));
      // Calls are built once; a signature change reloads the canvas.
      if (this.inputList.length === 0) {
        buildSentence(this, sentenceFor(this, extra));
        if (extra.name.startsWith("storage")) showSaved(this, this.inputList[0] ?? null, true);
      }
      this.setTooltip(builtins[extra.name]?.doc ?? `Run \`${extra.name}\`.`);
      if (!isStatement && reportsBoolean(this)) setShape(this, SHAPE.hexagon);
    },
  };
}

const status = kept(import.meta.hot, "status", () => ({ registered: false }));
let stopSettings: (() => void) | undefined;

export function registerBlocks() {
  Blockly.registry.register(Blockly.registry.Type.EVENT, SLOT_CHANGE, SlotChange, true);
  if (status.registered) return;
  status.registered = true;
  defineAll();
}

function defineAll() {
  const all = {
    ...definitions,
    [MISSING.hat]: missing("hat"),
    [MISSING.statement]: missing("statement"),
    [MISSING.value]: missing("value"),
  };
  // A hot update defines them again; replace quietly instead of warning.
  for (const type of Object.keys(all)) delete Blockly.Blocks[type];
  Blockly.common.defineBlocks(all as Parameters<typeof Blockly.common.defineBlocks>[0]);
  for (const extension of extensions()) registerExtensionBlocks(extension);
  onExtensionRegistered(registerExtensionBlocks);
  let buttons = getSetting("editor.inputButtons");
  stopSettings = onSettingsChange(() => {
    if (buttons === getSetting("editor.inputButtons")) return;
    buttons = getSetting("editor.inputButtons");
    Blockly.Events.disable();
    try {
      for (const workspace of Blockly.common.getAllWorkspaces()) {
        for (const block of workspace.getBlocksByType("sp_binary", false))
          buildTerms(block as Stateful<BinaryExtra>);
      }
    } finally {
      Blockly.Events.enable();
    }
  });
}

function missing(kind: "hat" | "statement" | "value") {
  return {
    init(this: Stateful<{ node?: { extension?: string } }>) {
      this.extra = {};
      this.appendDummyInput("LABEL").appendField("missing block", "TEXT");
      if (kind === "hat") this.setNextStatement(true);
      else if (kind === "statement") statement(this, "extension");
      else reporter(this, "extension");
      this.setStyle("extension");
    },
    saveExtraState(this: Stateful<{ node?: { extension?: string } }>) {
      return this.extra;
    },
    loadExtraState(
      this: Stateful<{ node?: { extension?: string } }>,
      extra: { node?: { extension?: string } },
    ) {
      this.extra = extra;
      const id = extra.node?.extension ?? "an extension";
      this.setFieldValue(`missing ${findExtension(id)?.name || id} block`, "TEXT");
      this.setTooltip(
        findExtension(id)
          ? `This block isn't in the ${findExtension(id)?.name || id} extension anymore.${findExtension(id)?.version ? ` Version ${findExtension(id)?.version} is installed.` : ""}`
          : `This block comes from ${id}, which isn't installed. Install it from Extensions.`,
      );
    },
  };
}

export function registerExtensionBlocks(extension: Extension) {
  // Before any block is made: a canvas draws a style it hasn't seen in black.
  extensionStyle(extension);
  const blocks = Object.fromEntries(
    extension.blocks.map((block) => [
      extensionType(extension.id, block.opcode),
      {
        init(this: Blockly.BlockSvg) {
          const style = extensionStyle(extension);
          const argNames = Object.keys(block.args ?? {});
          // An input draws its fields before its slot, so words wait for the next slot, or the end.
          let waiting: ((input: Blockly.Input) => void)[] = [];
          const place = (input: Blockly.Input) => {
            for (const add of waiting) add(input);
            waiting = [];
            return input;
          };
          for (const part of blockParts(block.text)) {
            if ("word" in part) {
              waiting.push((input) => input.appendField(part.word));
              continue;
            }
            const field = block.fields?.[part.input];
            if (field) {
              const made =
                widgetField(field) ??
                (field.options
                  ? new OptionDropdown(field.options, String(field.default))
                  : field.type === "number"
                    ? new RoundNumberField(Number(field.default), field.min)
                    : new Blockly.FieldTextInput(String(field.default)));
              waiting.push((input) => input.appendField(made, part.input));
            } else if (argNames.includes(part.input)) {
              addHole(place(this.appendValueInput(`ARG${argNames.indexOf(part.input)}`)));
            }
          }
          if (waiting.length) place(this.appendDummyInput());
          if (block.kind === "c-block") this.appendStatementInput("BODY");
          if (block.kind === "c-block" && block.catch) {
            this.appendDummyInput("CATCH_LABEL").appendField(block.catch);
            this.appendStatementInput("CATCH");
          }
          if (block.kind === "hat") {
            this.setNextStatement(true);
            this.setStyle(style);
            this.setTooltip(block.doc);
          } else if (block.kind === "reporter") {
            reporter(this, style, block.returns?.kind === "boolean" ? SHAPE.hexagon : SHAPE.round);
            this.setTooltip(block.doc);
          } else {
            statement(this, style, block.doc);
          }
        },
      },
    ]),
  );
  // Grants and reloads register the same extension again; replace quietly instead of warning.
  for (const type of Object.keys(blocks)) delete Blockly.Blocks[type];
  Blockly.common.defineBlocks(blocks as Parameters<typeof Blockly.common.defineBlocks>[0]);
}

if (import.meta.hot) {
  // @sprocket/ui/blockly patches Blockly once, so its edits reload.
  import.meta.hot.accept();
  import.meta.hot.accept("@sprocket/ui/blockly", () => location.reload());
  import.meta.hot.dispose(() => stopSettings?.());
  if (status.registered) {
    defineAll();
    reloadCanvases();
  }
}
