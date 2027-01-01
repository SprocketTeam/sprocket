import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { deleteFiles, deleteFromBackpack, deleteRequest } from "../src/editor/shell/deleteFiles.ts";
import { toasts } from "../src/editor/shell/notifications.ts";
import { commitBackpack, getBackpack, type BackpackItem } from "../src/project/backpackStore.ts";
import { sampleProject } from "../src/project/sample.ts";
import { store } from "../src/project/store.ts";
import { setSetting } from "../src/settings.ts";

let n = 0;
beforeEach(() => {
  vi.stubGlobal("document", { activeElement: null });
  vi.useFakeTimers();
  store.openWorkspace(`delete-${++n}`, sampleProject);
});
afterEach(() => {
  setSetting("editor.confirmDelete", false);
  toasts.dismiss();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const offers = () => toasts.toasts().map((t) => t.title);

test("several files go as one undo step, with one offer to undo", () => {
  const ids = [store.addFolder(), store.addFile()];
  const steps = store.history.steps().done.length;
  deleteFiles(ids);
  expect(store.history.steps().done).toHaveLength(steps + 1);
  expect(store.state.project.folders ?? []).toEqual([]);
  expect(offers()).toEqual(["Deleted 2 items"]);
});

test("the offer goes once something else changes", () => {
  deleteFiles([store.addFile()]);
  expect(offers()).toHaveLength(1);
  store.addFolder();
  vi.runAllTimers();
  expect(offers()).toEqual([]);
});

test("Confirm Before Deleting asks first", () => {
  setSetting("editor.confirmDelete", true);
  const id = store.addFile();
  deleteFiles([id]);
  expect(store.state.project.files?.some((f) => f.id === id)).toBe(true);
  deleteRequest.get()!.run();
  expect(store.state.project.files?.some((f) => f.id === id)).toBe(false);
});

test("Undo puts a Backpack item back where it was, and keeps newer ones", () => {
  const item = (id: string) =>
    ({ id, name: id, kind: "stack", blocks: [] }) as unknown as BackpackItem;
  commitBackpack(["a", "b", "c"].map(item));
  deleteFromBackpack(["b"]);
  commitBackpack([item("new"), ...getBackpack()]);
  const { actions } = toasts.toasts()[0]!.data as { actions: { run: () => void }[] };
  actions[0]!.run();
  expect(getBackpack().map((i) => i.id)).toEqual(["new", "a", "b", "c"]);
});
