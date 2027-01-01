import { createElement } from "react";
import { getSceneView, type SceneViewProps } from "./sceneSlot.ts";

export function NestedScene(props: SceneViewProps) {
  return createElement(getSceneView(), props);
}
