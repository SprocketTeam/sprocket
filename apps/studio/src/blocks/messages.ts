import * as Blockly from "blockly/core";

export function applyMenuMessages() {
  Object.assign(Blockly.Msg, {
    ADD_COMMENT: "Add Comment",
    REMOVE_COMMENT: "Remove Comment",
    DUPLICATE_BLOCK: "Duplicate",
    DUPLICATE_COMMENT: "Duplicate Comment",
    DELETE_BLOCK: "Delete Block",
    DELETE_X_BLOCKS: "Delete %1 Blocks",
    COLLAPSE_BLOCK: "Collapse Block",
    EXPAND_BLOCK: "Expand Block",
    COLLAPSE_ALL: "Collapse Blocks",
    EXPAND_ALL: "Expand Blocks",
    DISABLE_BLOCK: "Disable Block",
    ENABLE_BLOCK: "Enable Block",
    INLINE_INPUTS: "Inline Inputs",
    EXTERNAL_INPUTS: "External Inputs",
    CLEAN_UP: "Clean Up Blocks",
    UNDO: "Undo",
    REDO: "Redo",
    HELP: "Help",
    COPY_TO_BACKPACK: "Copy to Backpack",
    COPY_ALL_TO_BACKPACK: "Copy All Blocks to Backpack",
    PASTE_ALL_FROM_BACKPACK: "Paste All Blocks from Backpack",
    RENAME_VARIABLE: "Rename the '%1' Variable",
    DELETE_VARIABLE: "Delete the '%1' Variable",
  });
}
