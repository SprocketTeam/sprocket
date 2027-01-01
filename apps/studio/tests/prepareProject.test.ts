import { afterEach, expect, test, vi } from "vite-plus/test";

const held = vi.hoisted(() => ({
  finish: [] as (() => void)[],
  released: 0,
}));
vi.mock("../src/editor/scene/runAssets.ts", () => ({
  holdRunAssets: () => ({
    ready: new Promise<void>((done) => held.finish.push(done)),
    release: () => void held.released++,
  }),
}));

import { isPrepared, prepareProject, projectShown } from "../src/project/prepare.ts";
import { store } from "../src/project/store.ts";

afterEach(() => {
  vi.useRealTimers();
  projectShown(store.state.workspace);
  held.finish.length = 0;
  held.released = 0;
});

test("a project is ready only once its pictures are in, and they load once", async () => {
  const { workspace } = store.state;
  const ready = prepareProject();
  expect(prepareProject()).toBe(ready);
  expect(held.finish).toHaveLength(1);
  expect(isPrepared(workspace)).toBe(false);
  held.finish[0]!();
  await ready;
  expect(isPrepared(workspace)).toBe(true);
  projectShown(workspace);
  expect(held.released).toBe(1);
  // Opening it again loads them again.
  void prepareProject();
  expect(held.finish).toHaveLength(2);
});

test("a picture that never comes doesn't keep it closed", async () => {
  vi.useFakeTimers();
  const ready = prepareProject();
  await vi.advanceTimersByTimeAsync(15_000);
  await ready;
  expect(isPrepared(store.state.workspace)).toBe(true);
});
