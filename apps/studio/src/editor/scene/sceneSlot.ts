import type { ComponentType } from "react";
import type { SceneNode } from "../../project/model.ts";

export interface SceneViewProps {
  node: SceneNode;
  selectedId?: string;
  group?: string;
  ids?: Record<string, string>;
}

let SceneViewSlot: ComponentType<SceneViewProps> = () => null;

export const getSceneView = () => SceneViewSlot;

// Set by screen/SceneView.tsx; Node2DView can't import it without a cycle.
export const setSceneView = (next: ComponentType<SceneViewProps>) => {
  SceneViewSlot = next;
};
