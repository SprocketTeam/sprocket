import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { saveFileNow, saveNow } from "../src/editor/projects/actions.ts";
import { addProject, findEntry } from "../src/project/files.ts";
import { findScript } from "../src/project/model.ts";
import { registerPendingEdit } from "../src/project/pendingEdits.ts";
import { sampleProject } from "../src/project/sample.ts";
import { scriptUnsaved } from "../src/project/savedScripts.ts";
import { deviceSave } from "../src/project/saveStatus.ts";
import { store } from "../src/project/store.ts";

let data: Map<string, string>;
let quota: number;
const size = () => [...data].reduce((n, [k, v]) => n + k.length + v.length, 0);

beforeEach(() => {
  data = new Map();
  quota = Infinity;
  vi.stubGlobal("localStorage", {
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      const old = data.has(k) ? k.length + data.get(k)!.length : 0;
      if (size() - old + k.length + v.length > quota)
        throw new DOMException("full", "QuotaExceededError");
      data.set(k, v);
    },
    removeItem: (k: string) => void data.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

function openWithEmptyScript() {
  const workspace = addProject(sampleProject(), "empty");
  store.openWorkspace(workspace, sampleProject);
  const id = store.addFile(undefined, "code");
  store.flushSave();
  const unsaved = () => scriptUnsaved(workspace, findScript(store.state.project, id)!.script);
  return { workspace, id, unsaved };
}

test("an empty new script saves when storage is nearly full", async () => {
  const { workspace, id, unsaved } = openWithEmptyScript();
  expect(unsaved()).toBe(true);
  quota = size() + 20;
  await saveFileNow(id);
  expect(unsaved()).toBe(false);
  expect(findEntry(workspace)?.unsaved).toBe(false);
  expect(data.get(`sprocket:saved-scripts:${workspace}`)).toContain(id);
  expect(deviceSave.get().status).toBe("idle");
});

test("a save that storage refuses says so, and the next one that works clears it", async () => {
  const { workspace, id, unsaved } = openWithEmptyScript();
  const { savedAt } = store.state;
  vi.spyOn(console, "error").mockImplementation(() => {});
  quota = 0;
  await saveFileNow(id);
  expect(deviceSave.get()).toMatchObject({ status: "failed", workspace });
  expect(store.state.savedAt).toBe(savedAt);
  expect(unsaved()).toBe(true);
  quota = Infinity;
  await saveFileNow(id);
  expect(deviceSave.get().status).toBe("idle");
  expect(unsaved()).toBe(false);
});

test("a save takes what was just typed", async () => {
  const { id, unsaved } = openWithEmptyScript();
  const stop = registerPendingEdit(() => store.setDraft(id, { text: "let a", base: "" }));
  await saveFileNow(id);
  stop();
  expect(findScript(store.state.project, id)!.script.draft?.text).toBe("let a");
  expect(unsaved()).toBe(false);
});

test("without the file picker, a project from a file saves in the browser", async () => {
  vi.stubGlobal("window", {});
  const workspace = addProject(sampleProject(), undefined, "Game.sprocket");
  store.openWorkspace(workspace, sampleProject);
  store.addFile(undefined, "code");
  await saveNow();
  expect(findEntry(workspace)?.unsaved).toBe(false);
});

test("the first upload's project id doesn't undo a save", async () => {
  const { workspace, id } = openWithEmptyScript();
  await saveNow();
  store.projectId();
  expect(findEntry(workspace)?.unsaved).toBe(false);
  store.setDraft(id, { text: "let b", base: "" });
  await saveFileNow(id);
  expect(findEntry(workspace)?.unsaved).toBe(false);
});
