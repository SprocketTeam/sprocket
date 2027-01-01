import type { RudeFile } from "./sharedText.ts";
import { findFolder } from "../project/folders.ts";
import { findScene, findScript, findStyle, locateNode } from "../project/model.ts";
import { store } from "../project/store.ts";
import { revealInAssets } from "../editor/scene/sceneMenu.ts";
import { openScene } from "../editor/scene/prefabMode.ts";
import { openProjectSettings, openSceneSettings } from "../editor/shell/commands.ts";
import { openScript, revealInspector } from "../editor/shell/dock/dock.ts";

/** Opens the part of the project that has a word it can't be shared with. */
export function openRudeFile({ id }: RudeFile) {
  const { project } = store.state;
  const node = locateNode(project, id ?? "");
  if (!id) openProjectSettings();
  else if (findScript(project, id)) openScript(id);
  else if (node) {
    openScene(node.scene.id);
    revealInspector(id);
  } else if (findScene(project, id)) openSceneSettings(id);
  else if (findStyle(project, id)) store.inspectStyle(id);
  else if (findFolder(project, id)) revealInAssets(id);
  else openProjectSettings();
}
