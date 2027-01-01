// TODO: THIS ISNT WORKING

import * as Blockly from "blockly/core";

const WIDTH = 280;
// Blockly's comment bubble starts at this size, so anything else was saved.
const DEFAULT_WIDTH = 160;
const DEFAULT_HEIGHT = 80;

export function fitComment(block: Blockly.BlockSvg) {
  const icon = block.getIcon(Blockly.icons.IconType.COMMENT) as
    | Blockly.icons.CommentIcon
    | undefined;
  const bubble = icon?.getBubble();
  if (!icon || !bubble) return;
  const area = bubble.getEditor().getDom().querySelector("textarea");
  if (!area) return;
  area.style.overflowY = "hidden";
  const size = bubble.getSize();
  bubble.setSize(new Blockly.utils.Size(WIDTH, size.height), true);
  // The textarea reports its own wrapped height once it has the new width.
  const chrome = bubble.getSize().height - area.clientHeight;
  const height = Math.ceil(area.scrollHeight + chrome);
  bubble.setSize(new Blockly.utils.Size(WIDTH, height), true);
  icon.setBubbleSize(new Blockly.utils.Size(WIDTH, height));
}

function hasSavedSize(block: Blockly.BlockSvg) {
  const icon = block.getIcon(Blockly.icons.IconType.COMMENT) as
    | Blockly.icons.CommentIcon
    | undefined;
  const size = icon?.getBubbleSize();
  return !!size && (size.width !== DEFAULT_WIDTH || size.height !== DEFAULT_HEIGHT);
}

export function fitComments(workspace: Blockly.WorkspaceSvg) {
  workspace.addChangeListener((e) => {
    let id: string | undefined;
    let opening = false;
    if (e instanceof Blockly.Events.BubbleOpen && e.isOpen && e.bubbleType === "comment") {
      id = e.blockId;
      opening = true;
    } else if (e instanceof Blockly.Events.BlockChange && e.element === "comment") id = e.blockId;
    const block = id ? (workspace.getBlockById(id) as Blockly.BlockSvg | null) : null;
    if (!block) return;
    // A saved size wins when the bubble opens; typing still refits it.
    if (opening && hasSavedSize(block)) return;
    fitComment(block);
  });
}
