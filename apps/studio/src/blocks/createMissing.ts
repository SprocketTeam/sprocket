import * as Blockly from "blockly/core";
import { types, type Type } from "@sprocket/lang";
import { missingType, type NewVariable } from "../project/refactor.ts";
import { programOf, sceneOf } from "./definitions.ts";
import type { BlockState } from "./serialize.ts";
import { declarationOf } from "./variables.ts";

/** The name a block uses when nothing makes a variable called that. */
export function missingVariable(block: Blockly.Block | null | undefined): string | undefined {
  if (!block || block.isInFlyout || (block.type !== "sp_var" && block.type !== "sp_set")) return;
  const program = programOf(block);
  const name = String(block.getFieldValue("NAME") ?? "");
  if (!program || !name || declarationOf(block, name)) return;
  const made = [...program.globals, ...(program.stores ?? [])];
  return made.some((v) => v.name === name) ? undefined : name;
}

/** The statement a block is in, which a local variable goes above. */
export function statementAround(block: Blockly.Block): Blockly.Block | undefined {
  let at: Blockly.Block | null = block;
  while (at && !at.previousConnection) at = at.getParent();
  return at ?? undefined;
}

const START: Partial<Record<Type["kind"], BlockState>> = {
  number: { type: "sp_number", fields: { NUM: 0 } },
  text: { type: "sp_text", fields: { TEXT: "" } },
};

/** The `let` for a variable that a block uses and nothing makes, typed for how it's used. */
export function newVariable(block: Blockly.Block, name: string, kind: NewVariable): BlockState {
  const program = programOf(block);
  const wanted = program && missingType(program, name, sceneOf(block));
  const type = wanted ?? (kind === "local" ? undefined : types.number);
  const start = type && START[type.kind];
  return {
    type: kind === "local" ? "sp_let" : "sp_global",
    fields: { NAME: name },
    extraState: {
      ...(type && kind !== "local" && { type }),
      ...(kind === "saved" && { saved: true }),
    },
    ...(type?.kind === "boolean"
      ? { inputs: { VALUE: { block: { type: "sp_boolean", fields: { BOOL: "false" } } } } }
      : start && { inputs: { VALUE: { shadow: start } } }),
  };
}
