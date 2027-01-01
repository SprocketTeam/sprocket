import type * as Blockly from "blockly/core";

// What the canvas asks of the editor. The editor's modules fill it in as they load, so the blocks
// modules never import the store or the dock and editing those doesn't reload the page.
export interface BlocksHost {
  /** Whether the project runs, with this script in it. */
  isRunning(scriptId: string): boolean;
  /** Runs a block, or everything under an event, once in the running project. */
  runBlock(scriptId: string, block: Blockly.BlockSvg): void;
  /** Whether `runBlock` is still going on this block. */
  runsBlock(block: Blockly.BlockSvg): boolean;
  /** Opens a script variable's or storage's settings. */
  editVariable(scriptId: string, name: string): void;
  /** Whether a block names a variable, function, or node. */
  hasSymbol(scriptId: string, blockId: string): boolean;
  findReferences(scriptId: string, blockId: string): void;
  renameSymbol(scriptId: string, blockId: string): void;
  openScript(scriptId: string): void;
  goToFunction(functionId: string): void;
  viewBlockIn(view: string, at: { scriptId: string; blockId: string }): void;
  /** Settings > Blocks > the key that opens the block menu on click. */
  clickMenuKey(): string;
  /** Blocks dragged along with the one dropped on the backpack go in with it. */
  dropAlongside(blocks: Blockly.BlockSvg[]): void;
}

export const BACKPACK_ID = "sprocketBackpack";

export const blocksHost: Partial<BlocksHost> = import.meta.hot?.data.blocksHost ?? {};
if (import.meta.hot) {
  import.meta.hot.data.blocksHost = blocksHost;
  import.meta.hot.accept();
}

export function provideBlocksHost(part: Partial<BlocksHost>) {
  Object.assign(blocksHost, part);
}
