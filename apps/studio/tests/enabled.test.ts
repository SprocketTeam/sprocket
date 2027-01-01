import { b, types } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import {
  addModifier,
  createNode,
  nodeSpec,
  type PropValue,
  type SceneNode,
} from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { attach, lifted, oneScene } from "./project.ts";

const say = (text: string) => b.do(b.call("print", b.text(text)));

function box(name: string, props: Record<string, PropValue>, moves = false): SceneNode {
  const body = addModifier(createNode("Shape2D", name), "Collider");
  const node = moves ? addModifier(body, "Physics") : body;
  return {
    ...node,
    props: { ...node.props, width: 40, height: 40, "collider.shape": "box", ...props },
  };
}

function play(children: SceneNode[]) {
  const root = createNode("Group2D", "Main");
  root.children = children;
  const lines: string[] = [];
  const session = new AppSession(lifted(oneScene(root, "2d")), {
    print: (_n, _s, text) => lines.push(text),
    error: (_n, _s, m) => lines.push(`error: ${m}`),
    info: () => {},
  });
  session.run();
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) session.tick(1 / 60);
  };
  const set = (name: string, prop: string, value: PropValue) =>
    session.setProp(session.idOf(name)!, prop, value);
  const at = (name: string, prop: string) => session.prop(session.idOf(name)!, prop);
  return { session, lines, tick, set, at };
}

const hears = (node: SceneNode) =>
  attach(node, {
    id: node.name,
    name: node.name,
    program: b.program({
      scripts: [
        b.onStart([say(`${node.name} started`)]),
        b.on(node.name, "touched", { other: types.text }, [
          b.do(b.call("print", b.op(b.text(`${node.name} touched `), "+", b.v("other")))),
        ]),
        b.onKey("J", [say(`${node.name} key`)]),
      ],
    }),
  });

describe("Enabled", () => {
  test("every node has it, on by default", () => {
    for (const type of ["Node", "Sprite", "Button", "Timer", "Canvas"] as const)
      expect(nodeSpec(type).props.find((p) => p.name === "enabled")?.default).toBe(true);
  });

  test("a node inside one that's off doesn't start, touch, or hear keys until it's on", () => {
    const group = createNode("Group2D", "Room");
    group.props = { ...group.props, enabled: false };
    group.children = [hears(box("Hero", { x: 100, y: 100 }))];
    const { session, lines, tick, set } = play([group, box("Coin", { x: 100, y: 100 })]);
    const press = () => session.keys.filter((k) => k.key === "J").forEach((k) => k.fire());
    tick(3);
    press();
    expect(lines).toEqual([]);
    set("Room", "enabled", true);
    tick(3);
    press();
    tick();
    expect([...lines].sort()).toEqual(["Hero key", "Hero started", "Hero touched Coin"]);
    set("Room", "enabled", false);
    press();
    tick();
    expect(lines).toHaveLength(3);
  });

  test("a solid that's off doesn't stop a body, and a body that's off doesn't move", () => {
    const wall = box("Wall", { x: 200, y: 100, "collider.solid": true, enabled: false });
    const still = box("Still", { x: 50, y: 300, "physics.velocity.x": 60, enabled: false }, true);
    const hero = box("Hero", { x: 100, y: 100, "physics.velocity.x": 200 }, true);
    const { tick, at } = play([wall, still, hero]);
    tick(60);
    expect(at("Hero", "x")).toBeCloseTo(300, 0);
    expect(at("Still", "x")).toBe(50);
  });

  test("a timer that's off waits", () => {
    const clock = createNode("Timer", "Clock");
    clock.props = { ...clock.props, seconds: 0.1, enabled: false };
    const root = attach(createNode("Group2D", "Ears"), {
      id: "ears",
      name: "Ears",
      program: b.program({ scripts: [b.on("Clock", "timeout", {}, [say("ding")])] }),
    });
    const { lines, tick, set } = play([root, clock]);
    tick(30);
    expect(lines).toEqual([]);
    set("Clock", "enabled", true);
    tick(10);
    expect(lines).toContain("ding");
  });
});

describe("Physics while paused", () => {
  test("only nodes that run while paused move, and kept touches aren't sent again", () => {
    const hero = hears(box("Hero", { x: 100, y: 100, "physics.velocity.x": 60 }, true));
    const coin = box("Coin", { x: 110, y: 100 });
    const ghost = box(
      "Ghost",
      { x: 50, y: 300, "physics.velocity.x": 60, process: "always" },
      true,
    );
    const { session, lines, tick, at } = play([hero, coin, ghost]);
    tick(6);
    const x = at("Hero", "x");
    expect(lines.filter((l) => l.includes("touched"))).toEqual(["Hero touched Coin"]);
    session.setPaused(true);
    tick(60);
    expect(at("Hero", "x")).toBe(x);
    expect(at("Ghost", "x")).toBeCloseTo(116, 0);
    session.setPaused(false);
    tick(6);
    expect(at("Hero", "x")).toBeGreaterThan(Number(x));
    expect(lines.filter((l) => l.includes("touched"))).toEqual(["Hero touched Coin"]);
  });
});
