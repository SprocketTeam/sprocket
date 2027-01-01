import * as Blockly from "blockly/core";

/**
 * Makes blocks all or nothing. When Blockly throws partway it keeps the blocks made so far, and
 * leaves its event group and undo flag as they were in the middle of it.
 */
export function attempt<T>(workspace: Blockly.Workspace, make: () => T): T | null {
  const before = new Set(workspace.getAllBlocks(false));
  const group = Blockly.Events.getGroup();
  const recordUndo = Blockly.Events.getRecordUndo();
  const enabled = Blockly.Events.isEnabled();
  try {
    return make();
  } catch (error) {
    console.error(error);
    Blockly.Events.disable();
    try {
      for (const block of workspace.getAllBlocks(false))
        if (!before.has(block) && !block.isDeadOrDying()) block.dispose(false);
    } finally {
      Blockly.Events.enable();
    }
    if (enabled && !Blockly.Events.isEnabled()) Blockly.Events.enable();
    return null;
  } finally {
    Blockly.Events.setGroup(group);
    Blockly.Events.setRecordUndo(recordUndo);
  }
}
