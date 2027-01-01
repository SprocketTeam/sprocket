import * as Blockly from "blockly/core";
import { patchMethod } from "./patch.ts";

/**
 * Blockly only lets go of a queued block by rendering it, so one that's disposed of first stays for
 * good, with its workspace and page elements. That's a slot's block: made, replaced before it shows.
 */
export function installRenderQueue() {
  patchMethod<Blockly.BlockSvg, [], Promise<void>>(
    "renderQueue",
    Blockly.BlockSvg.prototype,
    "queueRender",
    (queueRender) =>
      function () {
        // Coming out of its slot to be disposed of, or not built yet: it queues again once it is.
        if (this.isDeadOrDying() || !this.initialized)
          return Blockly.renderManagement.finishQueuedRenders();
        return queueRender.call(this);
      },
  );
}
