import * as Blockly from "blockly/core";
import type { BlockState, ConnectionState, Layout, WorkspaceState } from "./serialize.ts";

const drawable = (block: BlockState): boolean =>
  block.type in Blockly.Blocks &&
  [...Object.values(block.inputs ?? {}), block.next].every(
    (at?: ConnectionState) =>
      (!at?.block || drawable(at.block)) && (!at?.shadow || drawable(at.shadow)),
  );

/**
 * Takes out loose blocks that can't be drawn now, such as an extension's that isn't here: one would
 * stop the whole canvas from loading. `apart` is their part of the layout, to keep when saving.
 */
export function withoutUndrawable(
  state: WorkspaceState,
  layout: Layout = {},
): { state: WorkspaceState; apart: Layout } {
  const apart: Layout = {};
  const blocks = (state.blocks?.blocks ?? []).filter((top) => {
    const at = layout[top.id!];
    if (!at?.loose || drawable(top)) return true;
    apart[top.id!] = at;
    return false;
  });
  return Object.keys(apart).length
    ? { state: { ...state, blocks: { languageVersion: 0, blocks } }, apart }
    : { state, apart };
}
