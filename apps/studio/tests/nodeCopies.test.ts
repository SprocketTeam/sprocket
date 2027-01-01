import { codeName } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { undo } from "../src/blocks/undoBridge.ts";
import { allNodes, attachedTo, findFile, type SceneNode } from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";

let workspaces = 0;

function fresh() {
  const template = TEMPLATES.find((t) => t.id === "brick-breaker")!;
  store.openWorkspace(`node-copies-test-${++workspaces}`, () => template.make());
}
const project = () => store.state.project;
const nodes = () => project().scenes.flatMap((s) => allNodes(s.root));
const named = (name: string) => nodes().find((n) => n.name === name)!;
const byId = (id: string) => nodes().find((n) => n.id === id)!;
const scriptOf = (node: SceneNode) => findFile(project(), node.scripts![0]!)!;
const heard = (node: SceneNode) =>
  scriptOf(node).program.scripts.flatMap((s) => (s.event.kind === "signal" ? [s.event.node] : []));

describe("a copied node's scripts", () => {
  test("duplicating makes a script of its own, named after the copy and about it", async () => {
    fresh();
    const copy = byId(store.duplicateNode(named("Ball").id)!);
    expect(copy.name).toBe("Ball2");
    expect(copy.scripts).not.toEqual(named("Ball").scripts);
    expect(scriptOf(copy).name).toBe("Ball2");
    expect(heard(copy)).toEqual(["Ball2", "Ball2"]);
    expect(heard(named("Ball"))).toEqual(["Ball", "Ball"]);
    undo();
    await expect.poll(() => project().files!.some((f) => f.name === "Ball2")).toBe(false);
  });

  test("a group's copies mean each other, and the class follows a new name", () => {
    fresh();
    const hud = byId(store.duplicateNode(named("HUD").id)!);
    const text = JSON.stringify(scriptOf(hud).program);
    expect(text).toContain('"Life4"');
    expect(text).not.toContain('"Score"');
    store.renameNode(hud.id, "Top Bar Two");
    expect(scriptOf(byId(hud.id)).name).toBe(codeName("Top Bar Two"));
  });

  test("a script that's on several nodes stays shared", () => {
    fresh();
    const file = scriptOf(named("Ball")).id;
    const other = store.addNode(null, "Sprite", named("Game").id)!;
    store.attachScript(other, file);
    const copy = byId(store.duplicateNode(other)!);
    expect(copy.scripts).toEqual([file]);
    // The first node it's on is gone, so its events take the next one's name.
    store.deleteNode(named("Ball").id);
    expect(attachedTo(project(), file)).toHaveLength(2);
    expect(heard(byId(other))).toEqual([byId(other).name, byId(other).name]);
  });

  test("pasting copies the script, and a cut keeps it until the second paste", () => {
    fresh();
    const file = scriptOf(named("Ball")).id;
    store.copyNodes([named("Ball").id]);
    const [pasted] = store.pasteNodes(named("Game").id);
    expect(byId(pasted!).scripts).not.toContain(file);
    store.cutNodes([named("Ball").id]);
    const [moved] = store.pasteNodes(named("Game").id);
    expect(byId(moved!).scripts).toEqual([file]);
    expect(scriptOf(byId(moved!)).name).toBe("Ball");
    const [again] = store.pasteNodes(named("Game").id);
    expect(byId(again!).scripts).not.toContain(file);
  });
});

function play() {
  const errors: string[] = [];
  const session = new AppSession(project(), {
    print: () => {},
    error: (node, _script, message) => errors.push(`${node.name}: ${message}`),
    info: (message) => errors.push(message),
    keyDown: () => false,
  });
  expect(session.run()).toBe(true);
  const script = (name: string) => session.runtimes.find((r) => r.node.name === name)!.runtime;
  return { session, errors, script };
}

test("a duplicated ball breaks bricks, and hears only its own bumps", () => {
  fresh();
  store.duplicateNode(named("Ball").id);
  const { session, errors, script } = play();
  script("Game").writeGlobal("playing", true);
  session.tick(1 / 60);
  const bricks = () => session.runtimes.filter((r) => r.node.name === "Brick").length;
  const before = bricks();
  const brick = session.runtimes.find((r) => r.node.name === "Brick")!.node;
  for (const name of ["Ball", "Ball2"]) script(name).writeGlobal("moving", true);
  session.emit("Ball2", "bumped", ["Brick"]);
  session.emit("Brick", "bumped", ["Ball2"], "", brick.id);
  expect(script("Ball2").readGlobal("extra")).toBe(3);
  expect(script("Ball").readGlobal("extra")).toBe(0);
  expect(bricks()).toBe(before - 1);
  expect(errors).toEqual([]);
});

test("a shared script waits for the signals of the node it runs on", () => {
  fresh();
  const other = store.duplicateNode(named("Ball").id)!;
  store.detachScript(other, scriptOf(byId(other)).id);
  store.attachScript(other, scriptOf(named("Ball")).id);
  const { name } = byId(other);
  const { session, script } = play();
  script("Game").writeGlobal("playing", true);
  session.tick(1 / 60);
  for (const each of ["Ball", name]) script(each).writeGlobal("moving", true);
  session.emit(name, "bumped", ["Brick"]);
  expect(script(name).readGlobal("extra")).toBe(3);
  expect(script("Ball").readGlobal("extra")).toBe(0);
});
