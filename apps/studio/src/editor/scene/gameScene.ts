import {
  findScene,
  mainScene,
  SCENE_SETTINGS,
  settingsOf,
  type Scene,
} from "../../project/model.ts";
import { useStudio } from "../../project/store.ts";

/** The color behind a page. */
export function pageBackground(scene: Scene | undefined) {
  return String(settingsOf(SCENE_SETTINGS.ui, scene?.settings ?? {}).background || "#ffffff");
}

/** The page or scene the Game shows: the playing one, or before Run the one Run starts. */
export function useShownScene(): Scene | undefined {
  return useStudio((s) => {
    const playing = s.running && s.playingScene && findScene(s.project, s.playingScene);
    return playing || mainScene(s.project);
  });
}
