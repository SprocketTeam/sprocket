import { Debouncer } from "@tanstack/pacer";
import { createRequest } from "../../extensions/requests.ts";
import type { Look } from "./viewMath.ts";

const KEY = "sprocket:scene-views";

function load(): Record<string, Look> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Look>;
  } catch {
    return {};
  }
}

let looks = load();

const persist = new Debouncer(
  () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(looks));
    } catch {
      // A convenience; losing it is fine.
    }
  },
  { wait: 400 },
);
if (typeof window !== "undefined") window.addEventListener("pagehide", () => persist.flush());

export const sceneViewKey = (workspace: string, sceneId: string) => `${workspace}:${sceneId}`;

export function savedLook(key: string): Look | null {
  const look = looks[key];
  return look && [look.x, look.y, look.zoom].every(Number.isFinite) && look.zoom > 0 ? look : null;
}

export function rememberLook(key: string, look: Look) {
  const old = looks[key];
  if (old && old.x === look.x && old.y === look.y && old.zoom === look.zoom) return;
  looks = { ...looks, [key]: look };
  persist.maybeExecute();
}

/** What the Scene view draws over the nodes, picked in its Show menu. */
export type Overlay = "gizmos" | "camera" | "colliders" | "frame" | "focus";

const OVERLAYS_KEY = "sprocket:scene-overlays";
const OVERLAYS: Record<Overlay, boolean> = {
  gizmos: true,
  camera: true,
  colliders: true,
  frame: true,
  focus: true,
};

function loadOverlays(): Record<Overlay, boolean> {
  try {
    const saved = JSON.parse(localStorage.getItem(OVERLAYS_KEY) ?? "{}") as Record<string, unknown>;
    const all = { ...OVERLAYS };
    for (const k of Object.keys(OVERLAYS) as Overlay[])
      if (typeof saved[k] === "boolean") all[k] = saved[k];
    return all;
  } catch {
    return { ...OVERLAYS };
  }
}

const overlays = createRequest(loadOverlays());

/** Opens the Scene view's Show menu, for tips that point at it. */
export const showMenuOpen = createRequest(false);

export const getOverlay = (name: Overlay) => overlays.get()[name];

export const useOverlay = (name: Overlay) => overlays.useValue()[name];

export function setOverlay(name: Overlay, on: boolean) {
  const next = { ...overlays.get(), [name]: on };
  overlays.set(next);
  try {
    localStorage.setItem(OVERLAYS_KEY, JSON.stringify(next));
  } catch {
    // A convenience; losing it is fine.
  }
}

/** Which nodes the Scene view marks with their anchor point. */
export type AnchorPoints = "selected" | "all" | "off";

const ANCHORS_KEY = "sprocket:scene-anchor-points";

function loadAnchorPoints(): AnchorPoints {
  try {
    const saved = localStorage.getItem(ANCHORS_KEY);
    return saved === "all" || saved === "off" ? saved : "selected";
  } catch {
    return "selected";
  }
}

const anchorPoints = createRequest<AnchorPoints>(loadAnchorPoints());

export const getAnchorPoints = anchorPoints.get;

export const useAnchorPoints = anchorPoints.useValue;

export function setAnchorPoints(show: AnchorPoints) {
  anchorPoints.set(show);
  try {
    localStorage.setItem(ANCHORS_KEY, show);
  } catch {
    // A convenience; losing it is fine.
  }
}
