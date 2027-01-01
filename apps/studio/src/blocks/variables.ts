import type * as Blockly from "blockly/core";
import { FRAME_PARAMS, type Param } from "@sprocket/lang";

const EVENT_HATS = new Set(["sp_when_signal", "sp_when_copy_signal", "sp_when_frame"]);
const FUNCTIONS = new Set(["sp_function", "sp_method", "sp_constructor"]);
const LOOPS = new Set(["sp_for_each", "sp_count"]);

/** The event or function whose input a variable is; it has that block's color. */
export type InputSource = "event" | "function";

export const inputSource = (owner: Blockly.Block | null | undefined): InputSource | undefined =>
  !owner
    ? undefined
    : EVENT_HATS.has(owner.type)
      ? "event"
      : FUNCTIONS.has(owner.type)
        ? "function"
        : undefined;

/** The source of an input with this name anywhere on the canvas, for a block that isn't in a script. */
export function sourceNamed(workspace: Blockly.Workspace, name: string): InputSource | undefined {
  for (const type of [...EVENT_HATS, ...FUNCTIONS])
    for (const owner of workspace.getBlocksByType(type, false))
      if (handsOver(owner, name)) return inputSource(owner);
  return undefined;
}

const inputsOf = (block: Blockly.Block): Param[] =>
  block.type === "sp_when_frame"
    ? FRAME_PARAMS
    : ((block as Blockly.Block & { extra?: { params?: Param[] } }).extra?.params ?? []);

const handsOver = (hat: Blockly.Block, name: string) => inputsOf(hat).some((p) => p.name === name);

/** The block around or above this one that makes the variable it names: a `let`, a loop, or a hat's or function's input. */
export function declarationOf(block: Blockly.Block, name: string): Blockly.Block | undefined {
  let from = block;
  for (let up = block.getParent(); up; from = up, up = up.getParent()) {
    const below = up.getNextBlock() === from;
    if (below && up.type === "sp_let" && up.getFieldValue("NAME") === name) return up;
    if (!below && LOOPS.has(up.type) && up.getFieldValue("ITEM") === name) return up;
    // A hat's blocks hang below it; a method's are inside, with the next method below.
    const hat = !up.previousConnection;
    if (below === hat && handsOver(up, name)) return up;
  }
  return undefined;
}

/** A block in a script that makes or sets a variable. */
export const isVariableStatement = (block: Blockly.Block | undefined) =>
  block?.type === "sp_let" || block?.type === "sp_set";

const NAMED = new Set(["sp_var", "sp_set", "sp_global", "sp_let"]);

/** What Edit Variable edits: a script variable or storage by name, or a field on the block that makes it. */
export function editableVariable(
  block: Blockly.Block | null | undefined,
  shared: (name: string) => boolean,
): { name: string } | { field: Blockly.Field } | undefined {
  if (!block || !NAMED.has(block.type) || block.isInFlyout) return undefined;
  const name = String(block.getFieldValue("NAME") ?? "");
  const from = block.type === "sp_let" ? block : declarationOf(block, name);
  if (!from) return shared(name) ? { name } : undefined;
  const field =
    from.type === "sp_let"
      ? from.getField("NAME")
      : LOOPS.has(from.type)
        ? from.getField("ITEM")
        : inputField(from, name);
  return field?.isClickable() ? { field } : undefined;
}

function inputField(block: Blockly.Block, name: string) {
  for (const input of block.inputList)
    for (const field of [
      ...input.fieldRow,
      ...(input.connection?.targetBlock()?.inputList[0]?.fieldRow ?? []),
    ])
      if ((field as Blockly.Field & { inputName?: string }).inputName === name) return field;
  return undefined;
}
