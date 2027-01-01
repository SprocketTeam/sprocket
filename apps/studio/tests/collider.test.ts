import { describe, expect, test } from "vite-plus/test";
import {
  colliderOutline,
  convexPieces,
  overlaps,
  pushOut,
  reach,
  type Point,
} from "../src/project/collider.ts";
import { addModifier, createNode, type PropValue } from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { oneScene } from "./project.ts";

const square = (x: number, y: number, s: number): Point[] => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

// An L: a 20-wide bar down the left and a 20-tall bar along the bottom of a 60 square.
const ell: Point[] = [
  [0, 0],
  [20, 0],
  [20, 40],
  [60, 40],
  [60, 60],
  [0, 60],
];

describe("collider geometry", () => {
  test("outlines overlap when they cross or one is inside, even concave ones", () => {
    expect(overlaps(square(0, 0, 10), square(5, 5, 10))).toBe(true);
    expect(overlaps(square(0, 0, 10), square(2, 2, 2))).toBe(true);
    expect(overlaps(square(0, 0, 10), square(20, 0, 10))).toBe(false);
    // In the L's empty corner: inside its bounds, but not touching it.
    expect(overlaps(ell, square(30, 10, 10))).toBe(false);
    expect(overlaps(ell, square(30, 35, 10))).toBe(true);
  });

  test("a concave polygon splits into convex pieces that cover it", () => {
    const pieces = convexPieces(ell);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.every((p) => p.length === 3)).toBe(true);
    expect(convexPieces(square(0, 0, 10))).toHaveLength(1);
  });

  test("the push out of a solid is the shortest way, pointing away from it", () => {
    const push = pushOut(square(0, -8, 10), square(-50, 0, 100))!;
    expect(push.ny).toBeCloseTo(-1);
    expect(push.depth).toBeCloseTo(2);
    expect(pushOut(square(0, -20, 10), square(-50, 0, 100))).toBeNull();
  });

  test("box, circle and polygon outlines follow the collider's props, and reach counts rotation", () => {
    const node = addModifier(createNode("Shape2D", "Thing"), "Collider");
    const p = { ...node.props, width: 40, height: 20 } as Record<string, PropValue>;
    expect(colliderOutline(node, p)).toEqual([
      [-20, -10],
      [20, -10],
      [20, 10],
      [-20, 10],
    ]);
    expect(colliderOutline(node, { ...p, "collider.width": 10, "collider.x": 5 })[0]).toEqual([
      0, -10,
    ]);
    expect(colliderOutline(node, { ...p, "collider.shape": "circle" })).toHaveLength(24);
    expect(
      colliderOutline(node, {
        ...p,
        "collider.shape": "polygon",
        "collider.points": ["0,-10", "10,10", "-10,10"],
      }),
    ).toEqual([
      [0, -10],
      [10, 10],
      [-10, 10],
    ]);
    const turned = reach(node, { ...p, rotation: 90 });
    expect(turned.top).toBeCloseTo(20);
    expect(turned.left).toBeCloseTo(10);
  });
});

describe("colliders in a running game", () => {
  test("a body slides onto a slope and stands on it", () => {
    const root = createNode("Group2D", "Main");
    const ramp = addModifier(createNode("Shape2D", "Ramp"), "Collider");
    ramp.props = {
      ...ramp.props,
      x: 240,
      y: 300,
      width: 480,
      height: 120,
      "collider.shape": "polygon",
      "collider.points": ["-240,60", "240,-60", "240,60"],
      "collider.solid": true,
    };
    const hero = addModifier(addModifier(createNode("Shape2D", "Hero"), "Collider"), "Physics");
    hero.props = {
      ...hero.props,
      x: 300,
      y: 100,
      width: 20,
      height: 20,
      "physics.gravity": 600,
      "physics.bounciness": 0,
    };
    root.children = [ramp, hero];
    const session = new AppSession(oneScene(root, "2d"), {
      print: () => {},
      error: (_n, _s, message) => {
        throw new Error(message);
      },
      info: () => {},
    });
    expect(session.run()).toBe(true);
    const id = session.idOf("Hero")!;
    let grounded = false;
    for (let i = 0; i < 90; i++) {
      session.tick(1 / 60);
      grounded ||= session.prop(id, "physics.onGround") === true;
    }
    expect(grounded).toBe(true);
    // The ramp's top at x is 300 - (x - 240) / 4; the hero rests above it, not inside.
    const x = Number(session.prop(id, "x"));
    const top = 300 - (x - 240) / 4;
    expect(Number(session.prop(id, "y"))).toBeLessThan(top);
  });
});
