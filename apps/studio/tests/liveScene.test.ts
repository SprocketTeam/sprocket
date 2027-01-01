// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vite-plus/test";
import { SceneTree } from "../src/editor/panels/hierarchy/SceneTree.tsx";
import { enterGroup } from "../src/editor/scene/groupEdit.ts";
import { enterLiveGroup, inLiveGroup, liveGroup } from "../src/editor/scene/liveGroup.ts";
import { sourceOf } from "../src/editor/scene/pickNode.ts";
import { ScreenView } from "../src/editor/scene/screen/ScreenView.tsx";
import { expandTree } from "../src/project/instances.ts";
import { allNodes, showsSubscenes, type SceneNode } from "../src/project/model.ts";
import { clonesIn, madeIn, runningPrefix } from "../src/project/runningIn.ts";
import { AppSession, type CloneView } from "../src/project/session.ts";
import { copiesByHolder } from "../src/project/spawned.ts";
import { editedScene, shownSceneId, store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";

vi.hoisted(() => {
  const list = { matches: false, addEventListener() {}, removeEventListener() {} };
  Object.assign(globalThis, {
    matchMedia: () => list,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  Element.prototype.scrollIntoView = () => {};
});

// The theme reads its cookies on the server unless it's built for the browser.
vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => undefined }));

let workspaces = 0;
let session: AppSession;

const publish = (clones: CloneView[] = session.clones) =>
  store.setApp(session.live, clones, session.view, session.sceneId || null, session.tree);

function play(id: string) {
  store.setRunning(false);
  store.openWorkspace(`live-scene-${++workspaces}`, TEMPLATES.find((t) => t.id === id)!.make);
  const holding = store.state.project.scenes.find((s) =>
    allNodes(s.root).some((n) => showsSubscenes(n.type)),
  );
  session = new AppSession(store.state.project, { print() {}, error() {}, info() {} });
  session.run(holding?.id);
  store.setRunning(true);
  session.tick(0.016);
  publish();
}

const running = () => expandTree(store.state.project, store.state.playingTree).root!;
const holder = () => allNodes(running()).find((n) => showsSubscenes(n.type))!;
const shown = () => holder().children[0]!;
const subscene = () => store.state.project.scenes.find((s) => s.id === shown().instance)!;

function render(element: React.ReactElement) {
  const box = document.createElement("div");
  const root = createRoot(box);
  act(() => root.render(element));
  return { box, close: () => act(() => root.unmount()) };
}

describe("picking a node in the game", () => {
  test("a spawned copy goes to its prefab", () => {
    play("brick-breaker");
    const [[, bricks]] = copiesByHolder(store.state) as unknown as [[string, SceneNode[]]];
    const brick = bricks!.find((n) => n.name === "Brick")!;
    const found = sourceOf(store.state, brick.id)!;
    expect(found.scene.name).toBe("Brick");
    expect(found.node).toBe(found.scene.root);
  });

  test("a node in the scene is itself, running or not", () => {
    play("brick-breaker");
    const node = editedScene(store.state)!.root!.children[0]!;
    expect(sourceOf(store.state, node.id)!.node.id).toBe(node.id);
    store.setRunning(false);
    expect(sourceOf(store.state, node.id)!.node.id).toBe(node.id);
    expect(sourceOf(store.state, "gone")).toBeNull();
  });

  test("a node in a shown subscene is the one in that subscene", () => {
    play("website");
    const inner = shown().children[0]!;
    const found = sourceOf(store.state, inner.id)!;
    expect(found.scene).toBe(subscene());
    expect(`${shown().id}/${found.node.id}`).toBe(inner.id);
    expect(sourceOf(store.state, shown().id)!.node).toBe(subscene().root);
  });
});

describe("what the scene tree lists while running", () => {
  beforeEach(() => play("website"));

  test("Live Changes picks whether an app's copies and clones show", () => {
    store.setRunning(false);
    play("brick-breaker");
    // The tree renders only the rows in view, and jsdom has no layout.
    const view = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(5000);
    onTestFinished(() => view.mockRestore());
    const rows = () => {
      const { box, close } = render(createElement(SceneTree));
      const count = box.querySelectorAll("[data-spawned]").length;
      close();
      return count;
    };
    expect(rows()).toBeGreaterThan(0);
    store.setLiveChanges(false);
    expect(rows()).toBe(0);
    store.setLiveChanges(true);
  });

  test("a subscene that's open lists its own clones", () => {
    const inner = shown().children[0]!;
    const local = inner.id.slice(shown().id.length + 1);
    publish([{ key: "c1", of: inner.id, within: "", ids: { [inner.id]: `${inner.id}~c1` } }]);
    const prefix = runningPrefix(store.state, subscene());
    expect(prefix).toBe(`${shown().id}/`);
    const clones = clonesIn(store.state, prefix);
    expect(clones).toEqual([
      { key: "c1", of: local, within: "", ids: { [local]: `${inner.id}~c1` } },
    ]);
    expect(clonesIn(store.state, prefix)).toBe(clones);
    // Its parent lists it under the node that shows the subscene.
    const parent = editedScene(store.state)!;
    expect(madeIn(store.state, parent).get(holder().id)).toContainEqual({
      key: "c1",
      node: inner,
      clone: true,
    });
  });

  test("a subscene that's open lists the copies spawned in it, under its own nodes", () => {
    const made = madeIn(store.state, subscene());
    const own = new Set(allNodes(subscene().root).map((n) => n.id));
    expect(made.size).toBeGreaterThan(0);
    for (const id of made.keys()) expect(own).toContain(id);
  });

  test("a subscene that isn't showing has nothing running", () => {
    const other = store.state.project.scenes.find((s) => s.parent && s.id !== subscene().id)!;
    expect(runningPrefix(store.state, other)).toBeNull();
    expect(clonesIn(store.state, null)).toEqual([]);
  });
});

describe("a subscene used inside its parent", () => {
  beforeEach(() => {
    play("website");
    store.setLiveChanges(true);
  });

  const html = () => {
    const scene = editedScene(store.state)!;
    return render(createElement(ScreenView, { scene, selectedId: store.state.selectedId }));
  };

  test("a double-click uses it in place, and only its own nodes", () => {
    const parent = shownSceneId(store.state);
    const inner = shown().children[0]!;
    expect(enterGroup(inner.id)).toBe(true);
    expect(liveGroup()).toBe(holder().id);
    expect(shownSceneId(store.state)).toBe(parent);
    const { box, close } = html();
    const el = (id: string) => box.querySelector(`[data-node="${CSS.escape(id)}"]`)!;
    expect(inLiveGroup(el(inner.id))).toBe(true);
    expect(inLiveGroup(el(holder().id))).toBe(false);
    expect(el(inner.id).className).not.toContain("select-none");
    close();
  });

  test("ends when another node is selected, Live Changes is off, or the run stops", () => {
    const { id } = holder();
    enterLiveGroup(id);
    store.select(editedScene(store.state)!.root!.id);
    expect(liveGroup()).toBeNull();
    enterLiveGroup(id);
    store.setLiveChanges(false);
    expect(liveGroup()).toBeNull();
    store.setLiveChanges(true);
    enterLiveGroup(id);
    store.setRunning(false);
    expect(liveGroup()).toBeNull();
  });

  test("with Live Changes off, a double-click opens it", () => {
    store.setLiveChanges(false);
    const target = subscene().id;
    expect(enterGroup(shown().children[0]!.id)).toBe(true);
    expect(liveGroup()).toBeNull();
    expect(shownSceneId(store.state)).toBe(target);
  });
});
