import { b, types } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import {
  addModifier,
  cameraView,
  modifiersOf,
  createNode,
  moveModifier,
  updateBase,
  type Project,
  type PropValue,
  type SceneNode,
} from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { defaultsOf } from "../src/project/style.ts";
import { oneScene, rootOf, attach } from "./project.ts";
import { bounce } from "./smallProjects.ts";

function play(project: Project) {
  const lines: string[] = [];
  const session = new AppSession(project, {
    print: (_node, _script, text) => lines.push(text),
    error: (_node, _script, message) => lines.push(`error: ${message}`),
    info: (message) => lines.push(`info: ${message}`),
  });
  session.run();
  return { session, lines };
}

describe("base scripts", () => {
  const held = b.program({
    scripts: [
      b.on("Clickable", "down", {}, [
        b.setProp("Clickable", "opacity", b.op(b.prop("Clickable", "opacity"), "/", b.num(2))),
      ]),
      b.on("Clickable", "up", {}, [
        b.setProp("Clickable", "opacity", b.op(b.prop("Clickable", "opacity"), "*", b.num(2))),
      ]),
    ],
  });

  function twoButtons() {
    const root = createNode("Container", "Main");
    root.children = [createNode("Button", "Save"), createNode("CheckBox", "Agree")];
    return updateBase(oneScene(root), "Clickable", (base) => ({
      ...base,
      scripts: [{ id: "held", name: "Clickable", program: held }],
    }));
  }

  test("runs on every node of the class, each on its own", () => {
    const { session, lines } = play(twoButtons());
    expect(lines).toEqual([]);
    session.pointer("Save", "down");
    expect(session.prop(session.idOf("Save")!, "opacity")).toBe(0.5);
    expect(session.prop(session.idOf("Agree")!, "opacity")).toBe(1);
    session.pointer("Save", "up");
    expect(session.prop(session.idOf("Save")!, "opacity")).toBe(1);
  });

  test("doesn't run on nodes of other classes", () => {
    const project = twoButtons();
    const { session } = play(project);
    expect(session.runtimes).toHaveLength(2);
    expect(rootOf(project).scripts).toBeUndefined();
  });
});

describe("Physics", () => {
  test("moves by velocity, falls with gravity and bounces off the edge", () => {
    const root = createNode("Group2D", "Main");
    const ball = addModifier(createNode("Sprite", "Ball"), "Physics");
    ball.props = {
      ...ball.props,
      x: 100,
      y: 100,
      "physics.velocity.x": 60,
      "physics.gravity": 100,
      "physics.edges": "bounce",
    };
    root.children = [ball];
    const { session } = play(oneScene(root, "2d"));
    const id = session.idOf("Ball")!;
    session.tick(0.5);
    expect(session.prop(id, "x")).toBe(130);
    expect(session.prop(id, "physics.velocity.y")).toBe(50);
    for (let i = 0; i < 100; i++) session.tick(0.1);
    const y = Number(session.prop(id, "y"));
    expect(y).toBeLessThanOrEqual(360 - 24);
  });

  test("keeps an anchored node's box on the screen, not its position", () => {
    const root = createNode("Group2D", "Main");
    const box = addModifier(createNode("Shape2D", "Box"), "Physics");
    box.props = {
      ...box.props,
      anchor: "top-left",
      x: 470,
      y: 10,
      "physics.velocity.x": 100,
      "physics.edges": "stop",
    };
    root.children = [box];
    const { session } = play(oneScene(root, "2d"));
    session.tick(0.5);
    expect(session.prop(session.idOf("Box")!, "x")).toBe(480 - 32);
  });

  test("a node inside a moved group stops at the screen's edge, not the group's", () => {
    const root = createNode("Group2D", "Main");
    const group = createNode("Group2D", "Shifted");
    group.props = { ...group.props, x: 100 };
    const box = addModifier(createNode("Shape2D", "Box"), "Physics");
    box.props = {
      ...box.props,
      anchor: "top-left",
      x: 300,
      y: 10,
      "physics.velocity.x": 400,
      "physics.edges": "stop",
    };
    group.children = [box];
    root.children = [group];
    const { session } = play(oneScene(root, "2d"));
    session.tick(0.5);
    expect(session.prop(session.idOf("Box")!, "x")).toBe(480 - 32 - 100);
  });
});

describe("Bouncing", () => {
  function ball(props: Record<string, PropValue>, others: SceneNode[] = []) {
    const root = createNode("Group2D", "Main");
    const made = addModifier(addModifier(createNode("Sprite", "Ball"), "Collider"), "Physics");
    made.props = {
      ...made.props,
      x: 240,
      y: 180,
      "collider.shape": "circle",
      "physics.edges": "bounce",
      "physics.velocity.x": 240,
      "physics.velocity.y": 180,
      ...props,
    };
    root.children = [...others, made];
    const { session } = play(oneScene(root, "2d"));
    const id = session.idOf("Ball")!;
    const at = (prop: string) => Number(session.prop(id, prop));
    const speed = () => Math.hypot(at("physics.velocity.x"), at("physics.velocity.y"));
    return { session, at, speed };
  }

  test("a ball with a collider bounces off the edges forever without losing speed", () => {
    const { session, at, speed } = ball({});
    const seen = new Set<string>();
    for (let i = 0; i < 60 * 30; i++) {
      session.tick(1 / 60);
      seen.add(`${Math.sign(at("physics.velocity.x"))},${Math.sign(at("physics.velocity.y"))}`);
      expect(at("x")).toBeGreaterThanOrEqual(24);
      expect(at("x")).toBeLessThanOrEqual(480 - 24);
      expect(at("y")).toBeGreaterThanOrEqual(24);
      expect(at("y")).toBeLessThanOrEqual(360 - 24);
    }
    expect(speed()).toBeCloseTo(300, 6);
    expect(seen.size).toBe(4);
  });

  test("its collider's size, not the sprite's, meets the edge", () => {
    const { session, at } = ball({
      "collider.width": 20,
      "collider.height": 20,
      "physics.velocity.y": 0,
    });
    let least = Infinity;
    let most = -Infinity;
    for (let i = 0; i < 60 * 5; i++) {
      session.tick(1 / 60);
      least = Math.min(least, at("x"));
      most = Math.max(most, at("x"));
    }
    expect(least).toBeCloseTo(10, 6);
    expect(most).toBeCloseTo(470, 6);
  });

  test("a ball pushed past an edge while heading back in isn't turned around", () => {
    const { session, at } = ball({ x: 10, "physics.velocity.x": 240, "physics.velocity.y": 0 });
    for (let i = 0; i < 6; i++) {
      session.tick(1 / 120);
      expect(at("physics.velocity.x")).toBe(240);
    }
    expect(at("x")).toBeGreaterThan(24);
  });

  test("a ball starts moving in code and bounces around the screen", () => {
    const project = bounce();
    const { session, lines } = play(project);
    expect(lines).toEqual([]);
    const id = session.idOf("Ball")!;
    const at = (prop: string) => Number(session.prop(id, prop));
    for (let i = 0; i < 60 * 20; i++) session.tick(1 / 60);
    expect(Math.hypot(at("physics.velocity.x"), at("physics.velocity.y"))).toBeCloseTo(300, 6);
    expect(at("x")).toBeGreaterThanOrEqual(19);
    expect(at("x")).toBeLessThanOrEqual(480 - 19);
    session.press("Ball");
    expect(session.prop(session.idOf("Score")!, "text")).toBe("Hits: 1");
  });

  test("a ball bounces off a solid block forever without losing speed or sticking", () => {
    const block = addModifier(createNode("Shape2D", "Block"), "Collider");
    block.props = {
      ...block.props,
      x: 240,
      y: 180,
      width: 80,
      height: 80,
      "collider.shape": "box",
      "collider.solid": true,
    };
    const { session, at, speed } = ball({ x: 60, y: 60, "physics.velocity.x": 200 }, [block]);
    let hits = 0;
    let last = Math.sign(at("physics.velocity.x"));
    for (let i = 0; i < 60 * 60; i++) {
      session.tick(1 / 60);
      const x = at("x");
      const y = at("y");
      // Never inside the block: its middle is a radius from the block (less the circle's flat sides).
      const gap = Math.hypot(
        Math.max(0, Math.abs(x - 240) - 40),
        Math.max(0, Math.abs(y - 180) - 40),
      );
      expect(gap).toBeGreaterThanOrEqual(24 * Math.cos(Math.PI / 24) - 1e-6);
      const now = Math.sign(at("physics.velocity.x"));
      if (now !== last) hits++;
      last = now;
    }
    expect(speed()).toBeCloseTo(Math.hypot(200, 180), 6);
    expect(hits).toBeGreaterThan(20);
  });
});

describe("Solid hitboxes", () => {
  function level(player: Record<string, PropValue>) {
    const root = createNode("Group2D", "Main");
    const ground = addModifier(createNode("Shape2D", "Ground"), "Collider");
    ground.props = {
      ...ground.props,
      x: 240,
      y: 300,
      width: 480,
      height: 40,
      "collider.shape": "box",
      "collider.solid": true,
    };
    const wall = addModifier(createNode("Shape2D", "Wall"), "Collider");
    wall.props = {
      ...wall.props,
      x: 400,
      y: 200,
      width: 40,
      height: 160,
      "collider.shape": "box",
      "collider.solid": true,
    };
    const hero = addModifier(addModifier(createNode("Shape2D", "Hero"), "Collider"), "Physics");
    hero.props = {
      ...hero.props,
      width: 32,
      height: 32,
      "collider.shape": "box",
      "physics.bounciness": 0,
      ...player,
    };
    root.children = [ground, wall, hero];
    attach(hero, {
      id: "hero",
      name: "Hero",
      program: b.program({
        scripts: [
          b.on("Hero", "bumped", { other: types.text }, [b.do(b.call("print", b.v("other")))]),
        ],
      }),
    });
    const { session, lines } = play(oneScene(root, "2d"));
    return { session, lines, id: session.idOf("Hero")! };
  }

  test("bumped is sent once when a body hits something solid, not every frame it rests there", () => {
    const { session, lines } = level({ x: 100, y: 100, "physics.gravity": 600 });
    for (let i = 0; i < 120; i++) session.tick(1 / 60);
    expect(lines).toEqual(["Ground"]);
  });

  test("a falling body lands on solid ground and stays there, on the ground", () => {
    const { session, id } = level({ x: 100, y: 100, "physics.gravity": 600 });
    for (let i = 0; i < 120; i++) session.tick(1 / 60);
    // The ground's top is at 280; the hero is 32 tall, centered.
    expect(session.prop(id, "y")).toBeCloseTo(264, 0);
    expect(session.prop(id, "physics.velocity.y")).toBe(0);
    expect(session.prop(id, "physics.onGround")).toBe(true);
  });

  test("a wall stops a body moving into it", () => {
    const { session, id } = level({ x: 300, y: 200, "physics.velocity.x": 200 });
    for (let i = 0; i < 60; i++) session.tick(1 / 60);
    // The wall's left side is at 380.
    expect(session.prop(id, "x")).toBeCloseTo(364, 0);
    expect(session.prop(id, "physics.velocity.x")).toBe(0);
    expect(session.prop(id, "physics.onGround")).toBe(false);
  });
});

describe("Camera2D", () => {
  const props = (n: SceneNode) => ({ ...defaultsOf(n.type), ...n.props });

  test("looks at its spot, its 2D parents' positions added, at its zoom", () => {
    const root = createNode("Group2D", "Main");
    const player = createNode("Sprite", "Player");
    player.props = { ...player.props, x: 300, y: 40 };
    const camera = createNode("Camera2D", "Camera");
    camera.props = { ...camera.props, x: 10, zoom: 2 };
    player.children = [camera];
    root.children = [player];
    expect(cameraView(root, props)).toMatchObject({ x: 310, y: 40, zoom: 2 });
  });

  test("the first current camera wins; none, or one in a Canvas, leaves the screen as it is", () => {
    const root = createNode("Group2D", "Main");
    const off = createNode("Camera2D", "Off");
    off.props = { ...off.props, current: false, x: 5 };
    const on = createNode("Camera2D", "On");
    on.props = { ...on.props, x: 7 };
    root.children = [off, on];
    expect(cameraView(root, props)).toMatchObject({ x: 7 });
    const page = createNode("Container", "Page");
    const canvas = createNode("Canvas", "Game");
    canvas.children = [createNode("Camera2D", "Inside")];
    page.children = [canvas];
    expect(cameraView(page, props)).toBeNull();
    expect(cameraView(createNode("Group2D", "Empty"), props)).toBeNull();
  });
});

describe("Camera2D limits", () => {
  const props = (n: SceneNode) => ({ ...defaultsOf(n.type), ...n.props });

  test("the view stops at the world's edges, and a small world is centered", () => {
    const root = createNode("Group2D", "Main");
    const camera = createNode("Camera2D", "Camera");
    camera.props = {
      ...camera.props,
      x: 20,
      y: 900,
      limitLeft: 0,
      limitRight: 1000,
      limitTop: 0,
      limitBottom: 300,
    };
    root.children = [camera];
    expect(cameraView(root, props, { w: 480, h: 360 })).toMatchObject({ x: 240, y: 150 });
  });

  test("Physics keeps a body inside the camera's limits instead of the first screen", () => {
    const root = createNode("Group2D", "Main");
    const camera = createNode("Camera2D", "Camera");
    camera.props = { ...camera.props, limitLeft: 0, limitRight: 1000 };
    const box = addModifier(createNode("Shape2D", "Box"), "Physics");
    box.props = {
      ...box.props,
      x: 400,
      y: 100,
      width: 40,
      height: 40,
      "physics.velocity.x": 300,
      "physics.edges": "stop",
    };
    root.children = [camera, box];
    const { session } = play(oneScene(root, "2d"));
    for (let i = 0; i < 180; i++) session.tick(1 / 60);
    expect(session.prop(session.idOf("Box")!, "x")).toBe(1000 - 20);
  });
});

describe("Draggable", () => {
  test("Physics leaves a held node alone, and it starts still when let go", () => {
    const root = createNode("Group2D", "Main");
    const ball = addModifier(addModifier(createNode("Sprite", "Ball"), "Physics"), "Draggable");
    ball.props = {
      ...ball.props,
      x: 100,
      y: 100,
      "physics.velocity.x": 60,
      "physics.gravity": 100,
    };
    root.children = [ball];
    const { session } = play(oneScene(root, "2d"));
    const id = session.idOf("Ball")!;
    session.hold(id, true);
    session.setProp(id, "x", 200);
    session.tick(0.5);
    expect(session.prop(id, "x")).toBe(200);
    expect(session.prop(id, "y")).toBe(100);
    expect(session.prop(id, "physics.velocity.x")).toBe(0);
    session.hold(id, false);
    session.tick(0.5);
    expect(session.prop(id, "x")).toBe(200);
    expect(Number(session.prop(id, "y"))).toBeGreaterThan(100);
  });
});

describe("Hitbox touching", () => {
  function game(coin: Partial<Record<string, PropValue>> = {}) {
    const root = createNode("Group2D", "Main");
    const player = addModifier(addModifier(createNode("Sprite", "Player"), "Collider"), "Physics");
    player.props = {
      ...player.props,
      x: 100,
      y: 100,
      "physics.velocity.x": 200,
      "physics.edges": "none",
    };
    const target = addModifier(createNode("Sprite", "Coin"), "Collider");
    target.props = { ...target.props, x: 300, y: 100, ...coin } as SceneNode["props"];
    attach(target, {
      id: "coin",
      name: "Coin",
      program: b.program({
        scripts: [
          b.on("Coin", "touched", { other: types.text }, [b.do(b.call("print", b.v("other")))]),
        ],
      }),
    });
    root.children = [player, target];
    return play(oneScene(root, "2d"));
  }

  test("sends touched once when two hitboxes start to overlap", () => {
    const { session, lines } = game();
    for (let i = 0; i < 60; i++) session.tick(1 / 60);
    // It passed right through, touching once along the way.
    expect(Number(session.prop(session.idOf("Player")!, "x"))).toBeGreaterThan(290);
    for (let i = 0; i < 120; i++) session.tick(1 / 60);
    expect(lines).toEqual(["Player"]);
  });

  test("a hidden node touches nothing", () => {
    const { session, lines } = game({ visible: false });
    for (let i = 0; i < 180; i++) session.tick(1 / 60);
    expect(lines).toEqual([]);
  });

  test("touches again after moving apart", () => {
    const { session, lines } = game();
    for (let i = 0; i < 180; i++) session.tick(1 / 60);
    session.setProp(session.idOf("Player")!, "x", 300);
    session.tick(1 / 60);
    expect(lines).toEqual(["Player", "Player"]);
  });
});

describe("moveModifier", () => {
  test("reorders modifiers", () => {
    const node = addModifier(addModifier(createNode("Sprite", "a"), "Collider"), "Physics");
    expect(modifiersOf(node)).toEqual(["Collider", "Physics"]);
    expect(modifiersOf(moveModifier(node, 0, 1))).toEqual(["Physics", "Collider"]);
    expect(moveModifier(node, 0, 5)).toBe(node);
  });
});

describe("position and scale", () => {
  test("scripts read and set them as Vector2s, kept as x, y, scaleX and scaleY", () => {
    const root = createNode("Group2D", "Main");
    const ball = createNode("Sprite", "Ball");
    ball.props = { ...ball.props, x: 10, y: 20 };
    attach(ball, {
      id: "ball",
      name: "Ball",
      program: b.program({
        scripts: [
          b.onStart([
            b.setProp("Ball", "position.x", b.op(b.prop("Ball", "position.x"), "+", b.num(5))),
            b.setProp("Ball", "scale", b.rec("Vector2", { x: b.num(2), y: b.num(3) })),
            b.do(b.call("print", b.call("toText", b.field(b.prop("Ball", "position"), "y")))),
          ]),
        ],
      }),
    });
    root.children = [ball];
    const { session, lines } = play(oneScene(root, "2d"));
    session.tick(1 / 60);
    const id = session.idOf("Ball")!;
    expect(lines).toEqual(["20"]);
    expect(session.prop(id, "x")).toBe(15);
    expect(session.prop(id, "scaleX")).toBe(2);
    expect(session.prop(id, "scaleY")).toBe(3);
  });
});
