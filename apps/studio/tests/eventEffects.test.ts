import { b, types } from "@sprocket/lang";
import { expect, test } from "vite-plus/test";
import { changesAt, eventHandlers, scriptKeys, withKeyValue } from "../src/project/eventEffects.ts";
import type { Project, SceneNode } from "../src/project/model.ts";

const node = (type: string, name: string, rest: Partial<SceneNode> = {}) =>
  ({ id: name, type, name, props: {}, children: [], ...rest }) as SceneNode;
const inputs = { event: types.text, animation: types.text };
const on = (name: string, body: Parameters<typeof b.on>[3], filter?: string) =>
  b.on(name, "animationEvent", inputs, body, filter);

const sprite = node("Sprite", "Hero", { props: { x: 10, opacity: 1 }, scripts: ["own"] });
const events = [
  { name: "step", time: 0.2 },
  { name: "land", time: 0.5 },
];
const at = (project: Project, time: number) =>
  changesAt(eventHandlers(project, "Hero"), sprite, { name: "run", events }, time);

const projectWith = (own: ReturnType<typeof on>[], other: ReturnType<typeof on>[] = []) =>
  ({
    scenes: [
      {
        id: "main",
        name: "Main",
        settings: {},
        root: node("Group2D", "Main", { children: [sprite], scripts: ["other"] }),
      },
    ],
    files: [
      { id: "own", name: "Own", program: b.program({ scripts: own }) },
      { id: "other", name: "Other", program: b.program({ scripts: other }) },
    ],
  }) as unknown as Project;

test("an event's scripts change the sprite from its time on", () => {
  const more = b.op({ kind: "prop", id: "p", node: "self", name: "x" }, "+", b.num(5));
  const project = projectWith(
    [on("self", [b.setProp("self", "x", more)], "step")],
    [on("Hero", [b.setProp("Hero", "opacity", b.num(0.5))], "land")],
  );
  expect(at(project, 0.1)).toEqual({});
  expect(at(project, 0.2)).toEqual({ x: 15 });
  expect(at(project, 0.6)).toEqual({ x: 15, opacity: 0.5 });
});

test("waits, tweens, and the event's name are followed", () => {
  const isLand = b.op(b.v("event"), "==", b.text("land"));
  const project = projectWith([
    on("self", [
      b.if(isLand, [
        b.tween("self", "x", b.num(20), b.num(1), "linear", true),
        b.do(b.call("wait", b.num(0.5))),
        b.setProp("self", "opacity", b.num(0)),
      ]),
    ]),
  ]);
  expect(at(project, 0.4)).toEqual({});
  expect(at(project, 1).x).toBeCloseTo(15);
  expect(at(project, 1.9)).toEqual({ x: 20 });
  expect(at(project, 2)).toEqual({ x: 20, opacity: 0 });
});

test("what depends on the running game is skipped", () => {
  const project = projectWith([
    on("self", [
      b.setProp("self", "x", b.call("random", b.num(1), b.num(9))),
      b.setProp("Someone", "x", b.num(3)),
      b.setProp("self", "opacity", b.num(0.2)),
    ]),
  ]);
  expect(at(project, 1)).toEqual({ opacity: 0.2 });
});

const keys = (project: Project, time = 5) =>
  scriptKeys(eventHandlers(project, "Hero"), sprite, { name: "run", events }, time);

test("the names that scripts use are the sprite's own props", () => {
  const project = projectWith([on("self", [b.setProp("self", "position.x", b.num(7))], "step")]);
  expect(at(project, 1)).toEqual({ x: 7 });
});

test("a block that's turned off changes nothing", () => {
  const project = projectWith([
    on("self", [{ ...b.setProp("self", "x", b.num(7)), disabled: true }], "step"),
  ]);
  expect(at(project, 1)).toEqual({});
  expect(keys(project)).toEqual([]);
});

test("each change is a key, and a tween's is at its end", () => {
  const set = b.setProp("self", "x", b.num(4));
  const slide = b.tween("self", "x", b.num(20), b.num(1), "linear", true);
  const unknown = b.setProp("self", "opacity", b.call("random", b.num(0), b.num(1)));
  const project = projectWith([on("self", [set, slide, unknown], "land")]);
  expect(keys(project)).toMatchObject([
    { blockId: set.id, prop: "x", time: 0.5, value: 4, editable: true },
    { blockId: slide.id, prop: "x", start: 0.5, time: 1.5, value: 20, editable: true },
    { prop: "opacity", time: 1.5, value: undefined, editable: false },
  ]);
  expect(keys(project, 0.4)).toEqual([]);
});

test("a block that runs twice has two keys with ids of their own", () => {
  const project = projectWith([on("self", [b.setProp("self", "x", b.num(4))])]);
  expect(new Set(keys(project).map((key) => key.id)).size).toBe(2);
});

test("changing a key's value changes its block and nothing else", () => {
  const set = b.setProp("self", "x", b.num(4));
  const hide = b.nodeCall("self", "hide");
  const other = b.setProp("self", "opacity", b.num(0.5));
  const program = b.program({ scripts: [on("self", [set, hide, other], "step")] });
  const read = (next: typeof program) =>
    keys(projectWith(next.scripts as never)).map((key) => key.value);
  expect(read(program)).toEqual([4, false, 0.5]);
  expect(read(withKeyValue(program, set.id, -9))).toEqual([-9, false, 0.5]);
  expect(read(withKeyValue(program, hide.id, true))).toEqual([4, true, 0.5]);
});
