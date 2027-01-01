import { findScene, isPrefab, sceneOfNode } from "../../project/model.ts";
import { runsLive } from "../../project/appProject.ts";
import { editedScene, store } from "../../project/store.ts";
import { combinedViews, resetView, startEditing, stopEditing } from "./viewMode.ts";

/**
 * In the one view, what someone does says whether they're editing: picking or adding a node edits
 * it, and letting it go shows the published screen again. A game that plays keeps the view.
 */
export function followIntent() {
  let was = store.state;
  return store.subscribe(() => {
    const before = was;
    const now = (was = store.state);
    if (!combinedViews()) return;
    if (now.workspace !== before.workspace) return resetView();
    if (now.running && !runsLive(now.project)) return;
    const picked = now.picks !== before.picks;
    const added =
      now.selectedId !== before.selectedId &&
      now.project !== before.project &&
      // Not in a scene that came with another project or an older version.
      !!findScene(before.project, now.sceneId) &&
      !sceneOfNode(before.project, now.selectedId);
    if (now.selectedId && (picked || added)) return startEditing();
    // A prefab has no published screen of its own.
    const scene = editedScene(now);
    if (picked && !now.selectedId && !(scene && isPrefab(now.project, scene))) stopEditing();
  });
}
