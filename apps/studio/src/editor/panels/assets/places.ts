import { findFolder, placeOf } from "../../../project/folders.ts";
import type { Project, Scene } from "../../../project/model.ts";

export const BACKPACK = "backpack";

// The folder each project was last showing, kept for the session.
export const places = new Map<string, string>();

type Place = { id: string; name: string; up: string | undefined };

// A place is a folder, or a scene with things inside it.
function placeInfo(project: Project, id: string | undefined): Place | undefined {
  const folder = findFolder(project, id);
  if (folder) return { id: folder.id, name: folder.name, up: folder.parent };
  const scene = project.scenes.find((s) => s.id === id);
  return scene && { id: scene.id, name: scene.name, up: scene.parent ?? scene.folder };
}

/** The folders and scenes from the top level down to this one. */
export function chainOf(project: Project, id: string | undefined): { id: string; name: string }[] {
  const chain: Place[] = [];
  for (let p = placeInfo(project, id); p && !chain.some((c) => c.id === p!.id);) {
    chain.unshift(p);
    p = placeInfo(project, p.up);
  }
  return chain;
}

export const pathOf = (project: Project, id: string | undefined) =>
  chainOf(project, id)
    .map((f) => f.name)
    .join(" / ");

/** The place a scene shows in: its scene when it's a subscene, else its folder. */
export const sceneHome = (project: Project, scene: Scene) =>
  scene.parent ?? placeOf(project, scene.folder);

/** The place above this one. */
export const placeAbove = (project: Project, id: string | undefined) =>
  placeOf(project, placeInfo(project, id)?.up);
