import * as Blockly from "blockly/core";
import { DISABLED } from "./serialize.ts";

const isStatement = (block: Blockly.Block) =>
  !!block.previousConnection && !block.isShadow() && !block.isInFlyout;

const isEvent = (block: Blockly.Block) =>
  !block.previousConnection &&
  !!block.nextConnection &&
  !["sp_function", "sp_class"].includes(block.type);

/** What turning `blocks` off or on changes: an event is turned off whole, a definition only inside. */
export function disableTargets(blocks: Blockly.Block[]) {
  const found = new Set<Blockly.Block>();
  for (const block of blocks) {
    if (block.isInFlyout) continue;
    if (isStatement(block) || isEvent(block)) found.add(block);
    else if (!block.outputConnection)
      for (let next = block.getNextBlock(); next; next = next.getNextBlock()) found.add(next);
  }
  return [...found];
}

const isOff = (block: Blockly.Block) => block.hasDisabledReason(DISABLED);

/** What holds a block: the block around it, then the event or definition on top. */
function holders(block: Blockly.Block) {
  const found: Blockly.Block[] = [];
  for (let up = block.getSurroundParent(); up; up = up.getSurroundParent()) found.push(up);
  const root = block.getRootBlock();
  if (root !== block && !found.includes(root)) found.push(root);
  return found;
}

export const allDisabled = (targets: Blockly.Block[]) =>
  targets.length > 0 && targets.every((block) => isOff(block) || holders(block).some(isOff));

export function disableLabel(blocks: Blockly.Block[]) {
  const targets = disableTargets(blocks);
  const verb = allDisabled(targets) ? "Enable" : "Disable";
  return targets.length > 1 ? `${verb} ${targets.length} Blocks` : `${verb} Block`;
}

const stackFrom = (first: Blockly.Block | null) => {
  const stack: Blockly.Block[] = [];
  for (let block = first; block; block = block.getNextBlock()) stack.push(block);
  return stack;
};

const bodiesOf = (block: Blockly.Block) =>
  isEvent(block)
    ? stackFrom(block.getNextBlock())
    : block.inputList
        .filter((input) => input.type === Blockly.inputs.inputTypes.STATEMENT)
        .flatMap((input) => stackFrom(input.connection?.targetBlock() ?? null));

// Turns on `targets` and what holds them. The rest of what was off with them stays off.
function enable(targets: Blockly.Block[]) {
  const wanted = new Set(targets);
  const holding = new Set(targets.flatMap(holders));
  const visit = (block: Blockly.Block) => {
    block.setDisabledReason(false, DISABLED);
    if (wanted.has(block)) return;
    for (const inner of bodiesOf(block))
      if (wanted.has(inner) || holding.has(inner)) visit(inner);
      else inner.setDisabledReason(true, DISABLED);
  };
  const outermost = [...holding].filter((b) => isOff(b) && !holders(b).some(isOff));
  for (const block of outermost) if (!wanted.has(block)) visit(block);
  for (const block of targets) block.setDisabledReason(false, DISABLED);
}

export function toggleDisabled(blocks: Blockly.Block[]) {
  const targets = disableTargets(blocks);
  const group = Blockly.Events.getGroup();
  if (!group) Blockly.Events.setGroup(true);
  try {
    if (allDisabled(targets)) enable(targets);
    else for (const block of targets) block.setDisabledReason(true, DISABLED);
  } finally {
    Blockly.Events.setGroup(group);
  }
}
