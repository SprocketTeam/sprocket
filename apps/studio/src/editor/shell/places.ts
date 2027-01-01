import { useSyncExternalStore } from "react";
import { emit } from "../../listeners.ts";
import { projectSceneWord } from "../../project/appProject.ts";
import { findScene } from "../../project/model.ts";
import { store } from "../../project/store.ts";
import { openScene } from "../scene/prefabMode.ts";
import { activePanel, dockApis } from "./dock/dock.ts";
import { EMPTY_TRAIL, step, visit, type Place, type Trail } from "./placeTrail.ts";

export type { Place };

// Recent Places: where you've been (scene and editor tab), for Go Back and Go Forward.
let trail: Trail = EMPTY_TRAIL;
const titles = new Map<string, string>();
const listeners = new Set<() => void>();

function set(next: Trail) {
  if (next === trail) return;
  trail = next;
  emit(listeners);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useRecentPlaces = () =>
  useSyncExternalStore(
    subscribe,
    () => trail,
    () => EMPTY_TRAIL,
  );

const editorTab = (id: string | null) => (id && !id.startsWith("empty:") ? id : null);

function here(): Place | null {
  const { sceneId } = store.state;
  if (!sceneId) return null;
  return { scene: sceneId, tab: editorTab(activePanel.get()) };
}

// What happens in one go (a double-click opens a scene and brings Scene View up) is one step.
let settling = false;
let moving = false;

function record() {
  const place = here();
  if (!place || moving) return;
  const panel = place.tab && dockApis().main?.getPanel(place.tab);
  if (panel) titles.set(place.tab!, panel.title ?? place.tab!);
  set(visit(trail, place, settling));
  if (settling) return;
  settling = true;
  setTimeout(() => (settling = false));
}

let lastScene = store.state.sceneId;
store.subscribe(() => {
  if (store.state.sceneId === lastScene) return;
  lastScene = store.state.sceneId;
  record();
});
activePanel.subscribe(record);

function reachable(place: Place) {
  return !!findScene(store.state.project, place.scene);
}

function go(at: number) {
  const place = trail.places[at];
  if (!place) return;
  moving = true;
  set({ ...trail, at });
  if (store.state.sceneId !== place.scene) openScene(place.scene, false, !place.tab);
  const panel = place.tab && dockApis().main?.getPanel(place.tab);
  if (panel) panel.api.setActive();
  // Opening a scene can bring Scene View up a moment later.
  setTimeout(() => (moving = false));
}

export const canGoBack = (t = trail) => step(t, -1, reachable) !== null;
export const canGoForward = (t = trail) => step(t, 1, reachable) !== null;

export function goBack() {
  const at = step(trail, -1, reachable);
  if (at !== null) go(at);
  return at !== null;
}

export function goForward() {
  const at = step(trail, 1, reachable);
  if (at !== null) go(at);
  return at !== null;
}

export function placeLabel(place: Place) {
  const { project } = store.state;
  const scene = findScene(project, place.scene)?.name ?? `Deleted ${projectSceneWord(project)}`;
  const tab = place.tab && (titles.get(place.tab) ?? place.tab);
  return { label: scene, detail: tab ?? undefined };
}

export const recentPlaces = () =>
  trail.places
    .map((place, at) => ({ place, at, current: at === trail.at }))
    .filter(({ place }) => reachable(place))
    .reverse();

export function goToPlace(at: number) {
  if (at !== trail.at) go(at);
}
