import { activeWorkspace, freeSpotInView, scriptOfWorkspace } from "../../blocks/workspace.ts";
import { store } from "../../project/store.ts";
import { BLOCKS } from "../panels/scriptView.ts";
import { activeScriptTab, openScript } from "../shell/dock/dock.ts";

/** Makes a variable as a block to fill in, or asks in a dialog where the script shows as code. */
export function createVariable(scriptId: string) {
  openScript(scriptId);
  const tab = activeScriptTab();
  if (tab?.scriptId !== scriptId || tab.view !== BLOCKS)
    return store.openDialog({ kind: "variable", scriptId });
  const canvas = activeWorkspace();
  const shown = canvas && scriptOfWorkspace.get(canvas) === scriptId;
  store.makeVariable(scriptId, shown ? freeSpotInView(canvas) : undefined);
}
