import { RiPlayMiniLine } from "@remixicon/react";
import { blocksHost } from "../../blocks/host.ts";
import { selectedBlocks } from "../../blocks/selection.ts";
import { activeWorkspace, canRunBlock, scriptOfWorkspace } from "../../blocks/workspace.ts";
import type { Command } from "../shell/commands.ts";

function selected() {
  const workspace = activeWorkspace();
  const blocks = workspace ? selectedBlocks(workspace) : [];
  const [block] = blocks;
  const scriptId = workspace && scriptOfWorkspace.get(workspace);
  return block && blocks.length === 1 && scriptId && canRunBlock(block)
    ? { block, scriptId }
    : undefined;
}

export const CANVAS_COMMANDS: Command[] = [
  {
    id: "blocks.run",
    title: "Run Block",
    group: "Blocks",
    keywords: "run event once test try",
    icon: RiPlayMiniLine,
    when: () => {
      const at = selected();
      return !!at && !!blocksHost.isRunning?.(at.scriptId);
    },
    run: () => {
      const at = selected();
      if (at) blocksHost.runBlock?.(at.scriptId, at.block);
    },
  },
];
