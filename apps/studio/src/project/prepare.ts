import { holdRunAssets } from "../editor/scene/runAssets.ts";
import { store } from "./store.ts";

// A project shows only once its pictures and fonts are in, so nobody sees a scene that's half drawn.

/** A picture that never comes doesn't keep the project closed. */
const LONGEST = 15_000;

let current: { workspace: string; ready: Promise<void>; done: boolean; release(): void } | null =
  null;

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Loads what the open project shows. Asking again for the same one waits for the same loading. */
export function prepareProject(): Promise<void> {
  const { workspace, project } = store.state;
  if (current?.workspace === workspace) return current.ready;
  const held = holdRunAssets(workspace, project);
  const next = {
    workspace,
    done: false,
    release: held.release,
    ready: Promise.race([held.ready, wait(LONGEST)]),
  };
  void next.ready.then(() => (next.done = true));
  current?.release();
  current = next;
  return next.ready;
}

export const isPrepared = (workspace: string) => current?.workspace === workspace && current.done;

/** Once it's drawn, what's on screen keeps its own pictures, and opening it again loads them again. */
export function projectShown(workspace: string) {
  if (current?.workspace !== workspace) return;
  current.release();
  current = null;
}

// What still loads under the loading screen, like a panel that isn't in the first download.
const pending = new Set<symbol>();

export function keepLoading() {
  const id = Symbol();
  pending.add(id);
  return () => void pending.delete(id);
}

const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

/** Once the editor has drawn the project. */
export async function projectDrawn() {
  const drawn = async () => {
    do {
      await frame();
      await frame();
      await document.fonts.ready;
    } while (pending.size);
    await frame();
  };
  // A hidden tab has no frames.
  await Promise.race([drawn(), wait(5000)]);
}
