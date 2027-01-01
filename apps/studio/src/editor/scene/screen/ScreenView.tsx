import {
  PROJECT_SETTINGS,
  SCENE_SETTINGS,
  sceneKind,
  settingsOf,
  type Scene,
} from "../../../project/model.ts";
import { useStudio } from "../../../project/store.ts";
import { seenBy } from "../../../project/editState.ts";
import { expandTree } from "../../../project/instances.ts";
import { emitSignal } from "../runner.ts";
import { rootShown } from "../drawPlan.ts";
import { liveCamera, sameCamera } from "../camera.ts";
import { SceneFonts } from "../SceneFonts.tsx";
import { GameStage } from "./GameStage.tsx";
import { SceneView } from "./SceneView.tsx";
import type { Screen } from "./types.ts";

export type { Screen };

/** One scene: a page of controls, or a 2D screen with its sprites. */
export function ScreenView({
  scene,
  selectedId,
  screen,
  zoom,
  onZoom,
  onFit,
}: {
  scene: Scene;
  selectedId?: string;
  screen?: Screen;
  /** Screen pixels per game pixel, or "fill" to cover the panel; fits the panel when left out. */
  zoom?: number | "fill";
  onZoom?: (zoom: number) => void;
  onFit?: (fits: { fit: number; fill: number }) => void;
}) {
  const game = sceneKind(scene) === "2d";
  const settings = useStudio((s) => s.project.settings);
  const project = useStudio((s) => s.project);
  const tree = useStudio((state) => {
    const s = seenBy(state, selectedId !== undefined);
    return s.running && s.playingScene === scene.id ? s.playingTree : null;
  });
  const root = expandTree(project, tree ?? scene.root).root;
  // While editing, the whole scene shows; playing, the screen looks where the camera is.
  const camera = useStudio(
    (s) => (game && selectedId === undefined ? liveCamera(s, root, true) : null),
    sameCamera,
  );
  if (!root) return null;
  if (!game)
    return (
      <>
        <SceneFonts />
        <SceneView node={root} selectedId={selectedId} />
      </>
    );
  const p = {
    ...settingsOf(PROJECT_SETTINGS, settings),
    ...settingsOf(SCENE_SETTINGS["2d"], scene.settings),
  };
  const press = (x: number, y: number) => {
    if (selectedId === undefined && root.type === "Group2D")
      emitSignal(root.name, "pressed", [x, y]);
  };
  return (
    <>
      <SceneFonts />
      <GameStage
        selectAs={root.id}
        props={p}
        shown={rootShown(root)}
        selectedId={selectedId}
        screen={screen ?? { report: false }}
        onPress={press}
        zoom={zoom}
        onZoom={onZoom}
        onFit={onFit}
        camera={camera}
      />
    </>
  );
}
