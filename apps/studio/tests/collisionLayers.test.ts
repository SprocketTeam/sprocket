import { b, types } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { canMeet, meetsOf } from "../src/project/collider.ts";
import { collisionLayers, renameCollisionLayer } from "../src/project/layers.ts";
import { migrateProject } from "../src/project/migrate.ts";
import { addModifier, createNode, type PropValue, type SceneNode } from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { attach, oneScene, rootOf } from "./project.ts";

const layers = ["Default", "Player", "Enemies", "Walls"];
const meets = (layer: string, ...hits: string[]) =>
  meetsOf({ "collider.layer": layer, "collider.hits": hits }, layers);

test("two colliders meet when each hits the other's layer", () => {
  expect(canMeet(meets(""), meets("Enemies"))).toBe(true);
  expect(canMeet(meets("Enemies", "Player"), meets("Enemies", "Player"))).toBe(false);
  expect(canMeet(meets("Enemies", "Player"), meets("Player"))).toBe(true);
  expect(canMeet(meets("Player", "Walls"), meets("Enemies", "Player"))).toBe(false);
  expect(canMeet(meets("Gone"), meets("Player", "Default"))).toBe(true);
});

const box = (name: string, props: Record<string, PropValue>, physics = false): SceneNode => {
  const shape = addModifier(createNode("Shape2D", name), "Collider");
  const node = physics ? addModifier(shape, "Physics") : shape;
  return { ...node, props: { ...node.props, ...props } };
};

function play(...nodes: SceneNode[]) {
  const lines: string[] = [];
  const hero = attach(nodes[0]!, {
    id: "f",
    name: "f",
    program: b.program({
      scripts: [
        b.on("Hero", "touched", { other: types.text }, [b.do(b.call("print", b.v("other")))]),
      ],
    }),
  });
  const root = { ...createNode("Group2D", "Main"), children: [hero, ...nodes.slice(1)] };
  const session = new AppSession(oneScene(root, "2d"), {
    print: (_n, _s, text) => lines.push(text),
    error: (_n, _s, message) => {
      throw new Error(message);
    },
    info: () => {},
  });
  session.run();
  for (let i = 0; i < 60; i++) session.tick(1 / 60);
  return { lines, y: Number(session.prop(session.idOf("Hero")!, "y")) };
}

describe("in a running game", () => {
  const at = { x: 100, y: 100 };

  test("a node touches only the layers it hits", () => {
    const enemy = box("Enemy", { ...at, "collider.layer": "Enemies" });
    expect(play(box("Hero", at), enemy).lines).toEqual(["Enemy"]);
    expect(play(box("Hero", { ...at, "collider.hits": ["Walls"] }), enemy).lines).toEqual([]);
  });

  test("a body falls through ground on a layer it doesn't hit", () => {
    const ground = box("Ground", {
      x: 100,
      y: 160,
      width: 200,
      height: 20,
      "collider.solid": true,
      "collider.layer": "Walls",
    });
    const hero = { ...at, "physics.gravity": 600, "physics.edges": "none" };
    expect(play(box("Hero", { ...hero, "collider.hits": ["Walls"] }, true), ground).y).toBeLessThan(
      150,
    );
    expect(
      play(box("Hero", { ...hero, "collider.hits": ["Enemies"] }, true), ground).y,
    ).toBeGreaterThan(200);
  });
});

test("a rename moves the colliders on a layer and the ones that hit it", () => {
  const root = {
    ...createNode("Group2D", "Main"),
    children: [
      box("Enemy", { "collider.layer": "Enemies" }),
      box("Bullet", { "collider.hits": ["Enemies", "Walls"] }),
    ],
  };
  const renamed = renameCollisionLayer(oneScene(root, "2d"), "Enemies", "Monsters");
  const [enemy, bullet] = rootOf(renamed).children;
  expect(enemy!.props["collider.layer"]).toBe("Monsters");
  expect(bullet!.props["collider.hits"]).toEqual(["Monsters", "Walls"]);
});

test("a project saved before collision layers opens with every collider hitting all", () => {
  const { "collider.layer": _, "collider.hits": __, ...props } = box("Hero", {}).props;
  const old = oneScene(
    { ...createNode("Group2D", "Main"), children: [{ ...box("Hero", {}), props }] },
    "2d",
  );
  const { collisionLayers: ___, ...settings } = old.settings;
  const opened = migrateProject({ ...old, settings });
  const hero = rootOf(opened).children[0]!;
  expect(collisionLayers(opened.settings)).toEqual(layers);
  expect(meetsOf(hero.props, layers)).toEqual({ layer: "Default", hits: null });
});
