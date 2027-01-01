import { beforeEach, describe, expect, test } from "vite-plus/test";
import { selectionOf } from "../src/editor/scene/groupEdit.ts";
import { imageOfNode } from "../src/editor/panels/sprite/nodeImage.ts";
import { locateNode } from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { copiesByHolder, copyOf, holdersOf, nodeInScene } from "../src/project/spawned.ts";
import { store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";

let workspaces = 0;
let session: AppSession;

const publish = () =>
  store.setApp(session.live, session.clones, session.view, session.sceneId || null, session.tree);

function play(id: string) {
  store.setRunning(false);
  store.openWorkspace(`spawned-test-${++workspaces}`, TEMPLATES.find((t) => t.id === id)!.make);
  session = new AppSession(store.state.project, {
    print() {},
    error() {},
    info() {},
    changed: publish,
  });
  session.run();
  store.setRunning(true);
  session.tick(0.016);
  publish();
}

const root = () => store.state.project.scenes.find((s) => s.name === "Game")!.root!;
const holder = () => root().children.find((n) => n.name === "Bricks")!;
const bricks = () =>
  (copiesByHolder(store.state).get(holder().id) ?? []).filter((n) => n.name === "Brick");

describe("copies spawned while Brick Breaker runs", () => {
  beforeEach(() => play("brick-breaker"));

  test("are listed under the node they're in", () => {
    expect(bricks().length).toBe(50);
    expect(holdersOf(store.state)).toContain(holder().id);
  });

  test("a click on one picks it, not the scene's root", () => {
    const [brick] = bricks();
    expect(selectionOf(brick!.id)).toBe(brick!.id);
    expect(selectionOf(`${brick!.id}/inner`)).toBe(brick!.id);
    store.select(selectionOf(brick!.id));
    expect(store.state.selectedId).toBe(brick!.id);
    expect(nodeInScene(store.state, brick!.id)?.name).toBe("Brick");
  });

  test("a placed scene still picks up whole", () => {
    expect(selectionOf("placed/inner")).toBe("placed");
    expect(copyOf("placed/inner")).toBeNull();
  });

  test("the Sprite Editor shows the picture the copy has now", () => {
    const yellow = bricks().find((b) => store.state.live![b.id]!.image !== b.props.image)!;
    store.select(yellow.id);
    expect(imageOfNode(store.state, yellow.id)).toBe(
      String(store.state.live![yellow.id]!.image).replace("asset:", ""),
    );
    expect(store.state.selectedId).toBe(yellow.id);
  });

  test("an edit elsewhere, an undo, and other copies going keep it selected", () => {
    const [brick, other] = bricks();
    store.select(brick!.id);
    const before = store.state.project;
    store.setProp(root().id, "x", 5);
    session.update(store.state.project);
    expect(store.state.selectedId).toBe(brick!.id);
    store.restoreProject(before, "Undo");
    expect(store.state.selectedId).toBe(brick!.id);
    session.update(store.state.project);
    session["removeSpawned"](other!.id);
    publish();
    expect(store.state.selectedId).toBe(brick!.id);
  });

  test("one that's removed, or a game that stops, leaves nothing selected", () => {
    const [brick, other] = bricks();
    store.select(brick!.id);
    session["removeSpawned"](brick!.id);
    publish();
    expect(store.state.selectedId).toBe("");
    store.select(other!.id);
    store.setRunning(false);
    expect(store.state.selectedId).toBe("");
  });

  test("changing one lasts for the run and leaves the project alone", () => {
    const [brick] = bricks();
    const project = store.state.project;
    session.setProp(brick!.id, "size", 90);
    publish();
    expect(store.state.live![brick!.id]!.size).toBe(90);
    expect(store.state.project).toBe(project);
    expect(locateNode(project, brick!.id)).toBeUndefined();
  });

  test("one made unpickable stays so for the run, and through an edit to the project", () => {
    const [brick, other] = bricks();
    const project = store.state.project;
    const unpickable = (id: string) => nodeInScene(store.state, id)?.unpickable;
    session.setPickable(brick!.id, false);
    publish();
    expect(unpickable(brick!.id)).toBe(true);
    expect(unpickable(other!.id)).toBeUndefined();
    expect(bricks().find((b) => b.id === brick!.id)?.unpickable).toBe(true);
    expect(store.state.project).toBe(project);
    store.setProp(root().id, "x", 5);
    session.update(store.state.project);
    session.tick(0.016);
    publish();
    expect(unpickable(brick!.id)).toBe(true);
    session.setPickable(brick!.id, true);
    publish();
    expect(unpickable(brick!.id)).toBeUndefined();
    session["removeSpawned"](brick!.id);
    publish();
    expect(bricks().length).toBe(49);
  });

  test("copies of a prefab that's unpickable start that way", () => {
    const prefab = store.state.project.scenes.find((s) => s.name === "Brick")!;
    store.setPickable(prefab.root!.id, false);
    session = new AppSession(store.state.project, { print() {}, error() {}, info() {} });
    session.run();
    session.tick(0.016);
    publish();
    expect(bricks().length).toBe(50);
    expect(bricks().every((b) => b.unpickable)).toBe(true);
  });
});
