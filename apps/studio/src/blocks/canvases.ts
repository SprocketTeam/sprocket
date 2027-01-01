import * as Blockly from "blockly/core";
import { kept } from "../hot.ts";

export const CANVASES_RELOADED = "sprocket:canvases-reloaded";

const own = kept(import.meta.hot, "own", () => new WeakMap<Blockly.Workspace, () => void>());
const pending = kept(import.meta.hot, "pending", () => ({
  timer: undefined as ReturnType<typeof setTimeout> | undefined,
}));

/** How a canvas that shows something kept elsewhere loads it again. */
export const setCanvasReload = (workspace: Blockly.Workspace, reload: () => void) =>
  own.set(workspace, reload);

// Blocks take their definition's methods when made, so open canvases load again to pick up new
// ones. A big update calls this from many modules, some before the rest are in, so it waits.
export function reloadCanvases() {
  clearTimeout(pending.timer);
  pending.timer = setTimeout(reloadNow, 100);
}

function reloadNow() {
  for (const workspace of Blockly.common.getAllWorkspaces()) {
    if (!(workspace instanceof Blockly.WorkspaceSvg) || workspace.isFlyout || workspace.isMutator)
      continue;
    const reload = own.get(workspace);
    if (reload) {
      reload();
      continue;
    }
    const state = Blockly.serialization.workspaces.save(workspace);
    Blockly.Events.disable();
    try {
      Blockly.serialization.workspaces.load(state, workspace);
    } catch (error) {
      console.error(error);
    } finally {
      Blockly.Events.enable();
    }
  }
  window.dispatchEvent(new Event(CANVASES_RELOADED));
}

if (import.meta.hot) import.meta.hot.accept();
