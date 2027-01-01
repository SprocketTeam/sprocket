import { dropZoneRect } from "@sprocket/ui/blockly";
import * as Blockly from "blockly/core";
import { attempt } from "../../blocks/attempt.ts";
import type { BlockTheme } from "../../blocks/palette.ts";
import { parseExtensionType } from "../../blocks/serialize.ts";
import { projectExtensions } from "../../blocks/completion.ts";
import { renderPreview } from "../../blocks/preview.ts";
import {
  addToBackpack,
  BACKPACK_FULL,
  foldersIn,
  getBackpack,
  isBlockItem,
  moveInBackpack,
  newFolderName,
  removeFromBackpack,
  renameBackpackFolder,
  renameInBackpack,
  useBackpackItems,
  type BackpackKind,
  type BlockItem,
} from "../../project/backpackStore.ts";
import { notify } from "../shell/notifications.ts";
import { BACKPACK_ID, provideBlocksHost } from "../../blocks/host.ts";

type BlockState = Blockly.serialization.blocks.State;

export type { BackpackKind, BlockItem };
export { foldersIn, removeFromBackpack, renameInBackpack };

const orFull = (saved: boolean) => {
  if (!saved) notify({ ...BACKPACK_FULL, kind: "warning" });
  return saved;
};

export const moveToFolder = (id: string, folder?: string) => orFull(moveInBackpack(id, folder));

export const renameFolder = (from: string, to?: string) => orFull(renameBackpackFolder(from, to));

/** Puts the item in a new folder, and gives back the folder's name. */
export function moveToNewFolder(id: string) {
  const name = newFolderName(foldersIn(getBackpack()));
  return moveToFolder(id, name) ? name : null;
}

let cached: { from: ReturnType<typeof getBackpack>; blocks: BlockItem[] } | null = null;
// A stable array per change, so subscribers don't re-render on every read.
function blocksOnly(all: ReturnType<typeof getBackpack>) {
  if (cached?.from !== all) cached = { from: all, blocks: all.filter(isBlockItem) };
  return cached.blocks;
}

export function useBackpack() {
  // Passed on, because the React Compiler keeps the first answer of a call without inputs.
  return blocksOnly(useBackpackItems());
}

function kindOf(block: Blockly.Block): BackpackKind {
  if (block.type === "sp_function") return "function";
  if (block.outputConnection) return "value";
  if (!block.previousConnection) return "script";
  return "stack";
}

export function saveToBackpack(blocks: Blockly.BlockSvg[]) {
  const [first, ...rest] = blocks;
  if (!first) return;
  const origin = first.getRelativeToSurfaceXY();
  const state = (block: Blockly.BlockSvg) =>
    Blockly.serialization.blocks.save(block, { addCoordinates: false, saveIds: false })!;
  const count = blocks
    .flatMap((b) => b.getDescendants(false))
    .filter((b) => !b.isShadow() && !b.isInsertionMarker()).length;
  const label = first.toString();
  const short = label.length > 48 ? `${label.slice(0, 47)}…` : label;
  const name = short + (rest.length ? ` + ${rest.length} more` : "");
  const item: BlockItem = {
    id: Blockly.utils.idGenerator.genUid(),
    name,
    kind: kindOf(first),
    count,
    savedAt: Date.now(),
    blocks: [
      state(first),
      ...rest.map((block) => {
        const at = block.getRelativeToSurfaceXY();
        return { ...state(block), dx: at.x - origin.x, dy: at.y - origin.y };
      }),
    ],
  };
  if (!addToBackpack(item)) notify({ ...BACKPACK_FULL, kind: "warning" });
}

// A multi-block drag reports the blocks that came along just before the grabbed one drops.
let alongside: Blockly.BlockSvg[] = [];
function dropAlongside(blocks: Blockly.BlockSvg[]) {
  alongside = blocks;
}

provideBlocksHost({ dropAlongside });

export function registerBackpackTarget(
  workspace: Blockly.WorkspaceSvg,
  element: () => HTMLElement | null,
  on: { hot: (hot: boolean) => void; saved: () => void },
) {
  class Target extends Blockly.DragTarget {
    override id = BACKPACK_ID;
    override getClientRect() {
      return dropZoneRect(element());
    }
    override onDragEnter() {
      on.hot(true);
    }
    override onDragExit() {
      on.hot(false);
    }
    override onDrop(dragged: Blockly.IDraggable) {
      on.hot(false);
      const extra = alongside;
      alongside = [];
      if (!(dragged instanceof Blockly.BlockSvg)) return;
      saveToBackpack([dragged, ...extra]);
      on.saved();
    }
    override shouldPreventMove() {
      return true;
    }
  }
  const target = new Target();
  const { Capability } = Blockly.ComponentManager;
  workspace.getComponentManager().addComponent({
    component: target,
    weight: 1,
    capabilities: [Capability.DRAG_TARGET],
  });
  return () => {
    workspace.getComponentManager().removeComponent(target.id);
  };
}

function typesIn(state: BlockState, into = new Set<string>()) {
  into.add(state.type);
  for (const input of Object.values(state.inputs ?? {})) {
    if (input.block) typesIn(input.block, into);
    if (input.shadow) typesIn(input.shadow, into);
  }
  if (state.next?.block) typesIn(state.next.block, into);
  return into;
}

export function missingExtensions(item: BlockItem) {
  const missing = new Set<string>();
  for (const state of item.blocks)
    for (const type of typesIn(state))
      if (!Blockly.Blocks[type]) missing.add(parseExtensionType(type)?.extension ?? type);
  return [...missing];
}

/** Extensions to add before the blocks work here: unknown ones, and ones this project doesn't have. */
export function extensionsToAdd(item: BlockItem) {
  const have = new Set(projectExtensions());
  const used = item.blocks.flatMap((state) =>
    [...typesIn(state)].flatMap((type) => parseExtensionType(type)?.extension ?? []),
  );
  return [...new Set([...missingExtensions(item), ...used.filter((id) => !have.has(id))])];
}

export function unpack(
  workspace: Blockly.WorkspaceSvg,
  item: BlockItem,
  { recordUndo = true, at }: { recordUndo?: boolean; at?: Blockly.utils.Coordinate } = {},
) {
  const [first, ...rest] = item.blocks;
  if (!first) return null;
  const append = (state: BlockState) =>
    attempt(
      workspace,
      () =>
        Blockly.serialization.blocks.append(state, workspace, { recordUndo }) as Blockly.BlockSvg,
    );
  const block = append(at ? { ...first, x: at.x, y: at.y } : first);
  if (!block) return null;
  const placeRest = () => {
    if (block.isDeadOrDying()) return;
    const at = block.getRelativeToSurfaceXY();
    for (const { dx = 0, dy = 0, ...state } of rest)
      append({ ...state, x: at.x + dx, y: at.y + dy });
  };
  return { block, placeRest };
}

export function previewOf(item: BlockItem, theme: BlockTheme) {
  if (missingExtensions(item).length) return null;
  return renderPreview(item.id, theme, (workspace) =>
    unpack(workspace, item, { recordUndo: false })?.placeRest(),
  );
}
