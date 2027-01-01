import { blockParts, builtins, findBlock, type BlockSwitch } from "@sprocket/lang";
import * as Blockly from "blockly/core";
import { patchContextMenu, type MenuOption } from "./patch.ts";
import { blocksHost } from "./host.ts";
import { kept } from "../hot.ts";
import { appWords } from "./descriptions.ts";
import { callForms } from "./completion.ts";
import { appendTo, changeSceneLabel, nodesThatHold, programOf, sceneOf } from "./definitions.ts";
import {
  extensionType,
  HOLE,
  LITERALS,
  parseExtensionType,
  type BlockState,
  type CallExtra,
  type IfExtra,
  type SpawnExtra,
  type Stateful,
} from "./serialize.ts";

export interface Switch {
  label: string;
  type: string;
  extraState?: unknown;
  rename?: Record<string, string>;
  fields?: Record<string, unknown>;
  /** For the slots that only the new block has. */
  inputs?: Record<string, unknown>;
}

const SLOT = "( )";

const LOOPS: Switch[] = [
  { label: "repeat ( )", type: "sp_repeat" },
  { label: "repeat while ( )", type: "sp_while" },
  { label: "for each item in ( )", type: "sp_for_each" },
  { label: "count i from ( ) to ( )", type: "sp_count" },
  { label: "forever", type: "sp_forever" },
];

// Only what does nearly the same: another event altogether is another block, from Add Block.
const STARTS: Switch[] = [
  { label: "when Run clicked", type: "sp_when_started" },
  { label: "when subscene starts", type: "sp_when_subscene_starts" },
];

const SOUNDS: Switch[] = [
  { label: "start sound ( )", type: "sp_start_sound" },
  { label: "play sound ( ) until done", type: "sp_play_sound" },
  { label: "stop sound ( )", type: "sp_stop_sound" },
];
const otherSounds = (block: Blockly.BlockSvg) => SOUNDS.filter((s) => s.type !== block.type);

const TRANSITION = "with ( ) transition";

function sceneSwitches(block: Blockly.BlockSvg): Switch[] {
  const target = block.getInputTargetBlock("SCENE")?.getFieldValue("SCENE");
  const label = `${changeSceneLabel(sceneOf(block), target && String(target))} ( )`;
  return block.type === "sp_change_scene"
    ? [{ label: `${label} ${TRANSITION}`, type: "sp_change_scene_with" }]
    : [{ label, type: "sp_change_scene" }];
}

const ZERO = { shadow: { type: "sp_number", fields: { NUM: 0 } } };

/** At a point or in a node, and with one more of the prefab's variables. */
function spawnSwitches(block: Blockly.BlockSvg): Switch[] {
  const values = (block as Stateful<SpawnExtra>).extra?.values ?? [];
  const known = sceneOf(block).spawnValues?.[String(block.getFieldValue("SCENE"))] ?? {};
  const inside = block.type === "sp_spawn_in";
  const spawn = (type: string, names: string[]): Switch => ({
    label: [
      `spawn prefab ( ) ${type === "sp_spawn_in" ? "in ( )" : "at x: ( ) y: ( )"}`,
      ...names.map((name) => `${name}: ( )`),
    ].join(" "),
    type,
    extraState: { values: names },
  });
  const [holder] = nodesThatHold(block);
  return [
    ...(values.length ? [spawn(block.type, [])] : []),
    ...Object.keys(known)
      .filter((name) => !values.includes(name))
      .map((name) => spawn(block.type, [...values, name])),
    ...(inside ? [{ ...spawn("sp_spawn", values), inputs: { X: ZERO, Y: ZERO } }] : []),
    ...(!inside && holder ? [{ ...spawn("sp_spawn_in", values), fields: { NODE: holder } }] : []),
  ];
}

function blockLabel(text: string) {
  return blockParts(text)
    .map((part) => ("word" in part ? part.word : SLOT))
    .join(" ");
}

const BUILT_IN: Record<string, (block: Blockly.BlockSvg) => Switch[]> = {
  sp_if: (block) =>
    (block as Stateful<IfExtra>).extra.hasElse
      ? [{ label: "if ( ) then", type: "sp_if", extraState: { hasElse: false } }]
      : [
          { label: "if ( ) then … else", type: "sp_if", extraState: { hasElse: true } },
          // { label: "repeat while ( )", type: "sp_while", rename: { THEN: "BODY" } },
        ],
  sp_while: () => [
    { label: "if ( ) then", type: "sp_if", rename: { BODY: "THEN" } },
    ...LOOPS.filter((s) => s.type !== "sp_while"),
  ],
  sp_repeat: () => LOOPS.filter((s) => s.type !== "sp_repeat"),
  sp_for_each: () => LOOPS.filter((s) => s.type !== "sp_for_each"),
  sp_count: () => LOOPS.filter((s) => s.type !== "sp_count"),
  sp_break: () => [{ label: "continue", type: "sp_continue" }],
  sp_continue: () => [{ label: "break", type: "sp_break" }],
  sp_forever: () => LOOPS.filter((s) => s.type !== "sp_forever"),
  sp_when_started: () => STARTS.filter((s) => s.type !== "sp_when_started"),
  sp_when_subscene_starts: () => STARTS.filter((s) => s.type !== "sp_when_subscene_starts"),
  sp_next_subscene: () => [{ label: "restart subscene", type: "sp_restart_subscene" }],
  sp_restart_subscene: () => [{ label: "next subscene", type: "sp_next_subscene" }],
  sp_switch_subscene: () => [
    { label: `switch to subscene ( ) ${TRANSITION}`, type: "sp_switch_subscene_with" },
  ],
  sp_switch_subscene_with: () => [{ label: "switch to subscene ( )", type: "sp_switch_subscene" }],
  sp_change_scene: sceneSwitches,
  sp_change_scene_with: sceneSwitches,
  sp_start_sound: otherSounds,
  sp_play_sound: otherSounds,
  sp_stop_sound: otherSounds,
  sp_spawn: spawnSwitches,
  sp_spawn_in: spawnSwitches,
  sp_tween: () => [{ label: "tween … secs and wait", type: "sp_tween_wait" }],
  sp_tween_wait: () => [{ label: "tween … secs", type: "sp_tween" }],
  sp_let: () => [{ label: "set ( ) to ( )", type: "sp_set" }],
  sp_set: () => [{ label: "let ( ) = ( )", type: "sp_let", extraState: {} }],
  sp_number: (block) => [
    {
      label: `"${block.getFieldValue("NUM")}"`,
      type: "sp_text",
      fields: { TEXT: String(block.getFieldValue("NUM")) },
    },
  ],
  sp_text: (block) => {
    const text = String(block.getFieldValue("TEXT")).trim();
    const value = Number(text);
    return text && Number.isFinite(value)
      ? [{ label: String(value), type: "sp_number", fields: { NUM: value } }]
      : [];
  },
  sp_call: callSwitches,
  sp_call_statement: callSwitches,
};

function callSwitches(block: Blockly.BlockSvg): Switch[] {
  const { name, arity } = (block as Stateful<CallExtra>).extra;
  const program = programOf(block);
  if (!program) return [];
  const asValue = block.type === "sp_call";
  const fits = (other: string) => {
    const forms = callForms(program, other);
    return asValue ? forms.value : forms.statement;
  };
  if (program.functions.some((f) => f.name === name)) return [];
  const names = builtins[name]?.switches ?? [];
  return names
    .filter((other) => other !== name && fits(other))
    .map((other) => ({
      label: [other, ...Array<string>(arity).fill(SLOT)].join(" "),
      type: block.type,
      extraState: { name: other, arity },
    }));
}

function extensionSwitches(block: Blockly.BlockSvg): Switch[] {
  const parsed = parseExtensionType(block.type);
  const found = parsed && findBlock(parsed.extension, parsed.block);
  if (!found) return [];
  const { extension, block: from } = found;
  const switches = (from.switches ?? []).flatMap((entry): Switch[] => {
    const spec: BlockSwitch = typeof entry === "string" ? { opcode: entry } : entry;
    const to = extension.blocks.find((b) => b.opcode === spec.opcode);
    if (!to || to.kind !== from.kind || to === from) return [];
    // Arguments are inputs named by position, so carry them over by name.
    const fromArgs = Object.keys(from.args ?? {});
    const toArgs = Object.keys(to.args ?? {});
    const rename: Record<string, string> = {};
    for (const [name, target] of Object.entries(spec.rename ?? {}))
      if (!fromArgs.includes(name)) rename[name] = target;
    fromArgs.forEach((arg, i) => {
      const index = toArgs.indexOf(spec.rename?.[arg] ?? arg);
      if (index >= 0) rename[`ARG${i}`] = `ARG${index}`;
    });
    return [
      {
        label: to.catch ? `${blockLabel(to.text)} … ${to.catch}` : blockLabel(to.text),
        type: extensionType(extension.id, to.opcode),
        rename,
        fields: spec.fields,
      },
    ];
  });
  return dedupe(switches);
}

function dedupe(switches: Switch[]) {
  const seen = new Set<string>();
  return switches.filter((s) => {
    const key = `${s.type}:${JSON.stringify(s.extraState)}:${JSON.stringify(s.fields)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function switchesFor(block: Blockly.BlockSvg): Switch[] {
  if (block.isShadow() || block.isInFlyout || block.workspace.isReadOnly()) return [];
  if (!block.isEditable() || !block.isMovable()) return [];
  const own = BUILT_IN[block.type]?.(block) ?? extensionSwitches(block);
  return own.flatMap((s) => (switchedState(block, s) ? [s] : []));
}

interface Shape {
  inputs: Map<string, number>;
  fields: Set<string>;
  previous: boolean;
  next: boolean;
  output: boolean;
}

let scratch: Blockly.Workspace | null = null;

function shapeOf(type: string, extraState: unknown): Shape | null {
  scratch ??= new Blockly.Workspace();
  Blockly.Events.disable();
  try {
    const block = Blockly.serialization.blocks.append(
      { type, ...(extraState !== undefined && { extraState }) },
      scratch,
      { recordUndo: false },
    );
    const shape = describe(block);
    block.dispose(false);
    return shape;
  } catch {
    return null;
  } finally {
    Blockly.Events.enable();
  }
}

function describe(block: Blockly.Block): Shape {
  const fields = new Set<string>();
  const inputs = new Map<string, number>();
  for (const input of block.inputList) {
    if (input.connection) inputs.set(input.name, input.type);
    for (const field of input.fieldRow) if (field.name) fields.add(field.name);
  }
  return {
    inputs,
    fields,
    previous: !!block.previousConnection,
    next: !!block.nextConnection,
    output: !!block.outputConnection,
  };
}

function disposable(state: BlockState | undefined) {
  if (!state || state.type === HOLE) return true;
  return LITERALS.has(state.type) && !state.inputs;
}

function switchedState(block: Blockly.BlockSvg, change: Switch): BlockState | null {
  const sameType = change.type === block.type;
  const extraState =
    change.extraState ?? (sameType ? (block.saveExtraState?.(false) ?? undefined) : undefined);
  const to = shapeOf(change.type, extraState);
  if (!to) return null;
  const from = describe(block);
  if (to.output !== from.output || to.previous !== from.previous) return null;
  if (block.getNextBlock() && !to.next) return null;

  const saved = Blockly.serialization.blocks.save(block, {
    addCoordinates: false,
    addNextBlocks: true,
  }) as BlockState | null;
  if (!saved) return null;
  const rename = change.rename ?? {};

  const fields: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(saved.fields ?? {})) {
    const target = rename[name] ?? name;
    if (to.fields.has(target)) fields[target] = value;
  }
  Object.assign(fields, change.fields);

  const inputs: Record<string, unknown> = { ...change.inputs };
  for (const [name, input] of Object.entries(saved.inputs ?? {}) as [
    string,
    { block?: BlockState; shadow?: BlockState },
  ][]) {
    const target = rename[name] ?? name;
    if (to.inputs.has(target) && to.inputs.get(target) === from.inputs.get(name)) {
      inputs[target] = input;
    } else if (!disposable(input.block)) {
      return null;
    }
  }

  return {
    ...saved,
    type: change.type,
    extraState,
    fields,
    inputs,
  } as BlockState;
}

export function applySwitch(block: Blockly.BlockSvg, change: Switch) {
  const state = switchedState(block, change);
  if (!state) return;
  const workspace = block.workspace;
  const parent =
    block.previousConnection?.targetConnection ?? block.outputConnection?.targetConnection ?? null;
  const at = block.getRelativeToSurfaceXY();
  Blockly.Events.setGroup(true);
  try {
    block.dispose(false);
    const made = (
      parent
        ? appendTo(parent, state)
        : Blockly.serialization.blocks.append(
            { ...(state as Blockly.serialization.blocks.State), x: at.x, y: at.y },
            workspace,
            { recordUndo: true },
          )
    ) as Blockly.BlockSvg;
    made.render();
    Blockly.getFocusManager().focusNode(made);
  } finally {
    Blockly.Events.setGroup(false);
  }
}

export function definitionOf(block: Blockly.Block) {
  if (block.type !== "sp_call" && block.type !== "sp_call_statement") return undefined;
  if (block.isInFlyout) return undefined;
  const { name } = (block as Stateful<CallExtra>).extra;
  return programOf(block)?.functions.find((f) => f.name === name);
}

function goToDefinition(block: Blockly.BlockSvg, fn: { id: string; name: string }) {
  const workspace = block.workspace as Blockly.WorkspaceSvg;
  const target = workspace.getBlockById(fn.id);
  if (target) {
    workspace.centerOnBlock(target.id);
    Blockly.getFocusManager().focusNode(target);
    return;
  }
  blocksHost.goToFunction?.(fn.id);
}

// Patched in once; a hot update swaps in the new transform.
const menu = kept(import.meta.hot, "menu", () => ({
  installed: false,
  transform: (_block: Blockly.BlockSvg, options: MenuOption[] | null) => options,
}));

export function installBlockSwitching() {
  if (menu.installed) return;
  menu.installed = true;
  patchContextMenu("switching", (block, options) => menu.transform(block, options));
}

// More than these go in a submenu.
const MOST_LISTED = 2;

menu.transform = (block, options) => {
  if (!options) return options;
  const switches = switchesFor(block);
  const definition = definitionOf(block);
  const items = switches.map((change) => ({
    text: change.type.includes("subscene")
      ? appWords(change.label, sceneOf(block).app)
      : change.label,
    enabled: true,
    callback: () => applySwitch(block, change),
  }));
  const extra: MenuOption[] = [
    ...(definition
      ? [
          {
            text: "Go to Definition",
            enabled: true,
            callback: () => goToDefinition(block, definition),
          },
        ]
      : []),
    ...(items.length > MOST_LISTED
      ? [{ text: "Change To", enabled: true, callback: () => {}, submenu: items }]
      : items),
  ];
  if (!extra.length) return options;
  return [...options, { separator: true as const }, ...extra];
};

if (import.meta.hot) {
  import.meta.hot.accept();
  // A hot update leaves the scratch workspace behind; shapes are read again on the next one.
  import.meta.hot.dispose(() => scratch?.dispose());
}
