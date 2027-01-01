import { holdRunAssets } from "../editor/scene/runAssets.ts";
import { prepareSounds, run } from "../editor/scene/runner.ts";
import { store } from "../project/store.ts";

const WAIT = 4000;

/** Runs once the pictures, sounds, and fonts are in, or soon after when some are slow. */
export async function runReady() {
  const assets = holdRunAssets(store.state.workspace, store.state.project);
  const ready = Promise.all([assets.ready, prepareSounds(store.state.project)]);
  await Promise.race([ready, new Promise((done) => setTimeout(done, WAIT))]);
  run();
  assets.release();
}
