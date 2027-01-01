import { isRecord } from "../isRecord.ts";
import { runsLive } from "./appProject.ts";
import type { Project } from "./model.ts";

/** Apps and games differ: an app always runs, so its edit views start with the saved scene. */
export type LiveChanges = Record<"app" | "game", boolean>;

const KEY = "sprocket:live-changes";
const DEFAULTS: LiveChanges = { app: false, game: true };

export const viewKind = (project: Project) => (runsLive(project) ? "app" : "game");

export function readLiveChanges(): LiveChanges {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!isRecord(saved)) return DEFAULTS;
    return {
      app: typeof saved.app === "boolean" ? saved.app : DEFAULTS.app,
      game: typeof saved.game === "boolean" ? saved.game : DEFAULTS.game,
    };
  } catch {
    return DEFAULTS;
  }
}

export function keepLiveChanges(value: LiveChanges) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // A convenience; losing it is fine.
  }
}
