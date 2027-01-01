// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { ScreenView } from "../src/editor/scene/screen/ScreenView.tsx";
import { editState } from "../src/project/editState.ts";
import { findNode, type Project } from "../src/project/model.ts";
import { sampleProject } from "../src/project/sample.ts";
import { AppSession } from "../src/project/session.ts";
import { shownSceneId, store } from "../src/project/store.ts";

vi.hoisted(() => {
  const list = { matches: false, addEventListener() {}, removeEventListener() {} };
  Object.assign(globalThis, {
    matchMedia: () => list,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
});

let workspaces = 0;
let session: AppSession;
let label = "";

const publish = (follow = true) =>
  store.setApp(
    session.live,
    session.clones,
    session.view,
    session.sceneId || null,
    session.tree,
    follow,
  );

function open(type: Project["type"]) {
  store.setRunning(false);
  store.openWorkspace(`saved-while-running-${++workspaces}`, () => ({ ...sampleProject(), type }));
  const page = store.addScene("Test");
  store.editScene(page);
  store.addNode(null, type === "app" ? "Container" : "Group2D");
  const root = store.state.project.scenes.find((s) => s.id === page)!.root!;
  store.addNode(root.id, "Label", undefined, { text: "Ready" });
  label = store.state.selectedId;
  session = new AppSession(store.state.project, { print() {}, error() {}, info() {} });
  session.run(page);
  store.setRunning(true);
  session.setProp(label, "text", "");
  publish();
  return page;
}

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function html(selectedId?: string) {
  const box = document.createElement("div");
  const root = createRoot(box);
  const scene = store.state.project.scenes.find((s) => s.name === "Test")!;
  act(() => root.render(createElement(ScreenView, { scene, selectedId })));
  const drawn = box.innerHTML;
  act(() => root.unmount());
  return drawn;
}
const paragraph = (text: string) => /<p[^>]*>(.*?)<\/p>/.exec(text)?.[1];

describe("an app that's running", () => {
  beforeEach(() => void open("app"));

  test("shows the saved scene while editing, and what scripts did in the app", () => {
    expect(paragraph(html(label))).toBe("Ready");
    expect(paragraph(html())).toBe("");
  });

  test("keeps running, and takes an edit made meanwhile", () => {
    store.setProp(label, "text", "Set");
    session.update(store.state.project);
    publish();
    expect(paragraph(html(label))).toBe("Set");
    expect(paragraph(html())).toBe("Set");
    expect(editState(store.state).running).toBe(false);
    expect(store.state.running).toBe(true);
  });

  test("doesn't move the page being edited when it goes to another", () => {
    const editing = shownSceneId(store.state);
    const other = store.state.project.scenes.find((s) => s.id !== editing)!;
    store.setApp({}, [], null, other.id, null, false);
    expect(shownSceneId(store.state)).toBe(editing);
    store.setApp({}, [], null, editing, null);
    store.setApp({}, [], null, other.id, null);
    expect(shownSceneId(store.state)).toBe(other.id);
  });
});

test("a running game's Scene view still shows the live scene", () => {
  open("game");
  expect(editState(store.state)).toBe(store.state);
  expect(store.state.live![label]!.text).toBe("");
  expect(findNode(store.currentScene()!.root, label)!.props.text).toBe("Ready");
});

describe("empty text", () => {
  const line = /<p[^>]*class="[^"]*min-h-\[1lh\][^"]*"[^>]*><\/p>/;
  const mark = /<p[^>]*class="[^"]*after:outline-dashed[^"]*"[^>]*>/;

  test("takes no height, or keeps its line when that's on", () => {
    open("app");
    expect(html()).toMatch(/<p[^>]*><\/p>/);
    expect(html()).not.toMatch(line);
    session.setProp(label, "reserve", true);
    publish();
    expect(html()).toMatch(line);
  });

  test("is marked in the editor only, and only while it's empty", () => {
    open("app");
    expect(html(label)).not.toMatch(mark);
    store.setProp(label, "text", "");
    expect(html(label)).toMatch(mark);
    expect(html(label)).not.toMatch(line);
    expect(html()).not.toMatch(mark);
  });
});

describe("Live Changes", () => {
  test("picks saved or running values, for apps and games apart", () => {
    for (const [type, starts] of [
      ["app", false],
      ["game", true],
    ] as const) {
      open(type);
      expect(!!editState(store.state).live).toBe(starts);
      store.setLiveChanges(!starts);
      expect(!!editState(store.state).live).toBe(!starts);
      store.setLiveChanges(starts);
    }
  });
});
