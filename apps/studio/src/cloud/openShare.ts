import { shareRequest } from "./share.ts";
import { createRequest } from "../extensions/requests.ts";
import { runsLive } from "../project/appProject.ts";
import { store } from "../project/store.ts";
import { autoStart, stop, stopThen } from "../editor/scene/runner.ts";

/** Asks before Share stops a running game. */
export const stopToShareRequest = createRequest(false);

// The dialog plays the project, so the one in the editor stops first. An app runs by itself all the
// time, so nobody is asked about it, and it starts again after.
let startAgain = false;

export function openShare() {
  const { running, project } = store.state;
  if (running && !runsLive(project)) return stopToShareRequest.set(true);
  startAgain = running;
  if (running) stop("discard");
  shareRequest.set(true);
}

export function stopAndShare() {
  stopToShareRequest.set(false);
  stopThen(() => shareRequest.set(true));
}

export function closeShare() {
  shareRequest.set(false);
  if (startAgain && !store.state.running) autoStart();
  startAgain = false;
}
