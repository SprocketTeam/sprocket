import { createRequest } from "../../extensions/requests.ts";
import { getSetting, useSetting } from "../../settings.ts";

export type ViewMode = "edit" | "play";

/** What the one App or Game view shows: the editor, or the screen as players see it. */
export const viewMode = createRequest<ViewMode>("play");

/** Editing stays on with nothing selected, because someone turned it on themselves. */
let pinned = false;

export function switchView() {
  pinned = viewMode.get() !== "edit";
  viewMode.set(pinned ? "edit" : "play");
}

/** Where the published screen was drawn, so the editor starts with it in the same place. */
export interface ScreenSpot {
  /** Its middle, in window pixels. */
  x: number;
  y: number;
  /** Window pixels per game pixel. */
  scale: number;
}

export const screenSpot = createRequest<ScreenSpot | null>(null);

/** Someone picked a node or a scene, so the one view edits, with everything where it was. */
export function startEditing() {
  if (viewMode.get() === "edit") return;
  const stage = [...document.querySelectorAll<HTMLElement>("[data-published] [data-game]")].find(
    (el) => el.offsetWidth > 0,
  );
  if (stage) {
    const box = stage.getBoundingClientRect();
    screenSpot.set({
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
      scale: box.width / stage.offsetWidth,
    });
  }
  viewMode.set("edit");
}

/** Another project opens as players see it. */
export function resetView() {
  pinned = false;
  viewMode.set("play");
}

/** Nothing is picked anymore, so the one view shows what players see. */
export function stopEditing() {
  if (!pinned) viewMode.set("play");
}

const SPLIT_KEY = "sprocket:views-split";

function readSplit() {
  try {
    return localStorage.getItem(SPLIT_KEY) === "1";
  } catch {
    return false;
  }
}

/** Scene split out beside Game from the toolbar, apart from the setting that always splits them. */
export const viewsSplit = createRequest<boolean>(readSplit());

viewsSplit.subscribe(() => {
  try {
    if (viewsSplit.get()) localStorage.setItem(SPLIT_KEY, "1");
    else localStorage.removeItem(SPLIT_KEY);
  } catch {}
});

/** One view shows the published screen, and edits once a node is picked, unless Settings or the toolbar splits it into Scene and Game. */
export const combinedViews = () => !getSetting("editor.splitViews") && !viewsSplit.get();

export function useCombinedViews() {
  const always = useSetting("editor.splitViews");
  const now = viewsSplit.useValue();
  return !always && !now;
}
