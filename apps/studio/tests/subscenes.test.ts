import { b, parseTypeScript, printTypeScript, SELF, types } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { attach, lifted, scriptOn } from "./project.ts";
import { expandTree } from "../src/project/instances.ts";
import {
  addModifier,
  allNodes,
  createNode,
  defaultsFor,
  PROJECT_SETTINGS,
  propShown,
  SCENE_SETTINGS,
  sceneInfo,
  type Project,
  type Scene,
  type SceneNode,
} from "../src/project/model.ts";
import { AppSession, type Transition } from "../src/project/session.ts";
import { soundItem } from "../src/project/sounds.ts";
import { formatEvent, SHOWN } from "../src/project/keyframes.ts";

const scene = (id: string, root: SceneNode, prefab = false): Scene => ({
  id,
  name: root.name,
  root,
  settings: defaultsFor(SCENE_SETTINGS["2d"]),
  ...(prefab && { folder: "prefabs" }),
});

const node = (type: Parameters<typeof createNode>[0], name: string, props = {}) => {
  const made = createNode(type, name);
  return { ...made, props: { ...made.props, ...props } };
};

const script = (target: SceneNode, program: ReturnType<typeof b.program>): SceneNode =>
  attach({ ...target }, { id: `${target.name}-script`, name: target.name, program });

// A Game with a Player and a Subscenes node over two levels; each level has a Spawn and a Coin
// that counts itself in when it starts.
// Old saves hold events and statements the current program types no longer have.
function project(): Project {
  const coin = script(addModifier(node("Sprite", "Coin", { size: 20 }), "Collider"), {
    ...b.program({
      scripts: [
        b.onStart([b.do(b.call("print", b.text("coin")))]),
        b.on("Coin", "touched", { other: types.text }, [
          b.if(b.isA(b.v("other"), "Player"), [b.do(b.call("print", b.text("got")))]),
        ]),
      ],
    }),
  });
  const level = (id: string, spawnX: number): Scene => ({
    ...scene(id, {
      ...node("Group2D", id === "l1" ? "Level1" : "Level2"),
      children: [
        node("Group2D", "Spawn", { x: spawnX, y: 50 }),
        { ...createNode("Sprite", "Coin"), instance: "coin", children: [] },
      ],
    }),
    parent: "game",
  });
  const player = script(addModifier(node("Sprite", "Player", { x: 0, y: 0 }), "Collider"), {
    ...b.program({}),
  });
  const game = script(
    {
      ...node("Group2D", "Game"),
      children: [
        { ...node("Subscenes", "Levels", { x: 10 }), id: "levels" },
        { ...player, id: "player", instance: "player", children: [] },
      ],
    },
    b.program({
      scripts: [
        b.onSubsceneStart([
          b.do(
            b.call(
              "print",
              b.op(b.text("level "), "+", b.call("toText", b.call("subsceneNumber"))),
            ),
          ),
          b.setProp("Player", "position.x", b.prop("Levels", "spawn.x")),
        ]),
        b.onKey("N", [b.nextSubscene()]),
        b.onKey("R", [b.restartSubscene()]),
        b.onKey("G", [b.switchSubscene(b.num(2))]),
        b.onKey("L", [b.switchSubscene(b.text("Level2"))]),
        b.onKey("S", [b.spawn("Coin", b.num(400), b.num(300))]),
      ],
    }),
  );
  return lifted({
    name: "Game",
    scenes: [
      scene("game", game),
      level("l1", 100),
      level("l2", 200),
      scene("coin", coin, true),
      scene("player", player, true),
    ],
    main: "game",
    settings: defaultsFor(PROJECT_SETTINGS),
    folders: [{ id: "prefabs", name: "Prefabs" }],
  });
}

function play(p = project(), sceneId?: string, alone = false) {
  const lines: string[] = [];
  const session = new AppSession(lifted(p), {
    print: (_node, _script, text) => lines.push(text),
    error: (_node, _script, message) => lines.push(`error: ${message}`),
    info: (message) => lines.push(`info: ${message}`),
  });
  expect(session.run(sceneId, alone)).toBe(true);
  session.tick(1 / 60);
  const press = (key: string) => {
    session.keys.filter((k) => k.key === key).forEach((k) => k.fire());
    session.tick(1 / 60);
  };
  const nodes = () => allNodes(expandTree(p, session.tree).root);
  return { session, lines, press, nodes };
}

test("a spawned copy can remove itself, and the original can't", () => {
  const p = project();
  const file = p.files!.find((f) => f.name === "Coin")!;
  file.program = b.program({ scripts: [b.onKey("X", [b.deleteClone()])] });
  const { press, nodes } = play(p);
  const coins = () => nodes().filter((n) => n.name === "Coin").length;
  press("S");
  press("S");
  expect(coins()).toBe(3);
  press("X");
  expect(coins()).toBe(1);
});

describe("Subscenes", () => {
  test("the editor shows the start subscene inside the Subscenes node", () => {
    const p = project();
    const root = expandTree(p, p.scenes[0]!.root).root!;
    const levels = root.children[0]!;
    expect(levels.children.map((c) => c.name)).toEqual(["Level1"]);
    expect(levels.children[0]!.id).toBe("levels/L");
  });

  test("a subscene starts fresh: its scripts run, then when subscene starts, with the Spawn's place", () => {
    const { session, lines } = play();
    expect(lines.toSorted()).toEqual(["coin", "level 1"]);
    expect(session.subsceneInfo).toEqual({ number: 1, count: 2, name: "Level1" });
    expect(session.prop("levels", "spawnX")).toBe(110);
    expect(session.prop("player", "x")).toBe(110);
  });

  test("running a subscene runs its scene, showing that subscene", () => {
    const { session, lines } = play(project(), "l2");
    expect(session.sceneId).toBe("game");
    expect(lines.toSorted()).toEqual(["coin", "level 2"]);
    expect(session.subsceneInfo).toEqual({ number: 2, count: 2, name: "Level2" });
    expect(session.prop("player", "x")).toBe(210);
  });

  test("running a subscene alone leaves out its scene", () => {
    const { session, nodes } = play(project(), "l2", true);
    expect(session.sceneId).toBe("l2");
    expect(nodes().some((n) => n.name === "Player")).toBe(false);
    expect(nodes().some((n) => n.name === "Coin")).toBe(true);
  });

  test("next subscene swaps it; restart places it again; on the last one, next does nothing", () => {
    const { session, lines, press, nodes } = play();
    const firstCoin = nodes().find((n) => n.name === "Coin")!.id;
    lines.length = 0;
    press("N");
    expect(lines.toSorted()).toEqual(["coin", "level 2"]);
    expect(session.prop("player", "x")).toBe(210);
    expect(nodes().some((n) => n.id === firstCoin)).toBe(false);
    expect(session.live[firstCoin]).toBeUndefined();
    const coin = nodes().find((n) => n.name === "Coin")!.id;
    press("R");
    expect(nodes().find((n) => n.name === "Coin")!.id).not.toBe(coin);
    expect(session.subsceneInfo.number).toBe(2);
    lines.length = 0;
    press("N");
    expect(lines).toEqual(["info: This is the last subscene, so next subscene does nothing."]);
    expect(session.subsceneInfo.number).toBe(2);
  });

  test("switch to subscene goes by number or name; one that isn't there says so", () => {
    const p = project();
    const game = p.scenes[0]!.root!;
    scriptOn(p, game).program.scripts.push(
      b.onKey("X", [b.switchSubscene(b.num(7))]),
      b.onKey("Y", [b.switchSubscene(b.call("toText", b.num(3)))]),
    );
    const { session, lines, press } = play(p);
    press("G");
    expect(session.subsceneInfo.number).toBe(2);
    press("R");
    press("X");
    expect(lines.at(-1)).toBe("info: There's no subscene 7. They go from 1 to 2.");
    press("Y");
    expect(lines.at(-1)).toBe("info: There's no subscene named 3 here.");
    const fresh = play();
    fresh.press("L");
    expect(fresh.session.subsceneInfo.name).toBe("Level2");
  });

  test("a Subscenes node's transition is announced before the switch, with which way it goes", () => {
    const p = project();
    const levels = p.scenes[0]!.root!.children[0]!;
    levels.props = { ...levels.props, transition: "slide", transitionTime: 0.3 };
    const seen: { t: Transition; showing: number }[] = [];
    const session: AppSession = new AppSession(lifted(p), {
      print: () => {},
      error: () => {},
      info: () => {},
      transition: (t) => seen.push({ t, showing: session.subsceneInfo.number }),
    });
    session.run();
    const press = (key: string) => {
      session.keys.filter((k) => k.key === key).forEach((k) => k.fire());
      session.tick(1 / 60);
    };
    press("N");
    press("R");
    press("G");
    expect(seen.map((s) => s.t.direction)).toEqual([1, 1, 1]);
    expect(seen[0]).toEqual({
      t: {
        kind: "slide",
        seconds: 0.3,
        ease: "auto",
        toward: "left",
        stagger: 0.06,
        textLines: false,
        order: "top-down",
        color: "#000000",
        origin: "center",
        originX: 0.5,
        originY: 0.5,
        zoom: 1.35,
        blur: 6,
        rules: [],
        within: "levels",
        direction: 1,
      },
      showing: 1,
    });
    session.switchSubscene(1);
    session.tick(1 / 60);
    expect(seen.at(-1)!.t.direction).toBe(-1);
  });

  test("a with ( ▾ ) transition block's kind is used for that one switch, the node's options for the rest", () => {
    const p = project();
    const levels = p.scenes[0]!.root!.children[0]!;
    levels.props = { ...levels.props, transition: "slide", transitionTime: 0.3 };
    const seen: Transition[] = [];
    const session = new AppSession(lifted(p), {
      print: () => {},
      error: () => {},
      info: () => {},
      transition: (t) => seen.push(t),
    });
    session.run();
    session.switchSubscene(2, "iris");
    session.tick(1 / 60);
    session.switchSubscene(1);
    session.tick(1 / 60);
    session.switchSubscene(2, "none");
    session.tick(1 / 60);
    expect(seen.map((t) => [t.kind, t.seconds])).toEqual([
      ["iris", 0.3],
      ["slide", 0.3],
    ]);
    expect(session.subsceneInfo.number).toBe(2);
  });

  test("with no transition, or none, nothing is announced; its time only shows with one", () => {
    const seen: Transition[] = [];
    const session = new AppSession(lifted(project()), {
      print: () => {},
      error: () => {},
      info: () => {},
      transition: (t) => seen.push(t),
    });
    session.run();
    session.switchSubscene("next");
    session.tick(1 / 60);
    expect(seen).toEqual([]);
    const time = SCENE_SETTINGS["2d"].find((prop) => prop.name === "transitionTime")!;
    expect(propShown(time, { transition: "none" })).toBe(false);
    expect(propShown(time, { transition: "morph" })).toBe(true);
    const stagger = SCENE_SETTINGS["2d"].find((prop) => prop.name === "transitionStagger")!;
    const direction = SCENE_SETTINGS["2d"].find((prop) => prop.name === "transitionDirection")!;
    expect(propShown(stagger, { transition: "cascade" })).toBe(true);
    expect(propShown(stagger, { transition: "slide" })).toBe(false);
    expect(propShown(direction, { transition: "slide" })).toBe(true);
    expect(propShown(direction, { transition: "fade" })).toBe(false);
  });

  test("change scene to a subscene starts its scene showing it", () => {
    const p = project();
    p.scenes.push(
      scene(
        "other",
        script(
          node("Group2D", "Other"),
          b.program({
            scripts: [b.onKey("B", [b.changeScene("Level2")])],
          }),
        ),
      ),
    );
    const info = sceneInfo(p, p.scenes.at(-1));
    expect(info.scenes).toEqual(["Game", "Level1", "Level2", "Other"]);
    const { session, press } = play(p, "other");
    press("B");
    expect(session.sceneId).toBe("game");
    expect(session.subsceneInfo.name).toBe("Level2");
  });

  test("hide and show mouse cursor reach the host and read back from TypeScript", () => {
    const p = project();
    scriptOn(p, p.scenes[0]!.root!).program.scripts.push(
      b.onKey("H", [b.do(b.call("hideCursor"))]),
      b.onKey("V", [b.do(b.call("showCursor"))]),
    );
    const seen: boolean[] = [];
    const session = new AppSession(lifted(p), {
      print: () => {},
      error: () => {},
      info: () => {},
      setCursorHidden: (hidden) => seen.push(hidden),
    });
    session.run();
    for (const key of ["H", "V"]) {
      session.keys.filter((k) => k.key === key).forEach((k) => k.fire());
      session.tick(1 / 60);
    }
    expect(seen).toEqual([true, false]);
    const program = b.program({ scripts: [b.onStart([b.do(b.call("hideCursor"))])] });
    const { code } = printTypeScript(program);
    expect(code).toContain("game.cursorHidden = true");
    const back = parseTypeScript(code);
    expect(back.problem).toBeUndefined();
    if (!back.problem) expect(printTypeScript(back.program).code).toBe(code);
  });

  test("blocks print as subscenes calls in TypeScript", () => {
    const program = b.program({
      scripts: [
        b.onSubsceneStart([
          b.switchSubscene(b.call("subsceneCount")),
          b.spawn("Coin", b.num(1), b.num(2)),
        ]),
        b.onKey("N", [b.nextSubscene(), b.restartSubscene()]),
      ],
    });
    const { code } = printTypeScript(program);
    expect(code).toContain("subscenes.started.listen(() => {");
    expect(code).toContain("subscenes.switchTo(subscenes.count);");
    expect(code).toContain("spawn(Coin, 1, 2);");
    expect(code).toContain('import { Coin } from "./scenes";');
    expect(code).toContain("subscenes.next();");
    expect(code).toContain("subscenes.restart();");
    const withKind = b.program({
      scripts: [
        b.onKey("T", [
          b.switchSubscene(b.text("Level2"), "iris"),
          b.changeScene("Game", "fade"),
          b.changeSceneTo(b.v("next"), "slide"),
        ]),
      ],
      globals: [b.let("next", b.text("Game"), types.text)],
    });
    const printed = printTypeScript(withKind).code;
    expect(printed).toContain('subscenes.switchTo("Level2", { transition: "iris" });');
    expect(printed).toContain('loadScene("Game", { transition: "fade" });');
    expect(printed).toContain('loadScene(next, { transition: "slide" });');
    const read = parseTypeScript(printed);
    expect(read.problem).toBeUndefined();
    if (!read.problem) expect(printTypeScript(read.program).code).toBe(printed);
    expect(
      printTypeScript(b.program({ globals: [b.let("p", b.isA(b.text("x"), "Coin"))] })).code,
    ).toContain('isPrefabOf("x", Coin)');
  });
});

describe("spawn and is prefab of", () => {
  test("spawn places a prefab whose scripts run, and is prefab of tells what touched", () => {
    const { session, lines, press, nodes } = play();
    lines.length = 0;
    press("S");
    const spawned = nodes().filter((n) => n.name === "Coin" && n.instance === "coin");
    expect(spawned).toHaveLength(2);
    const copy = spawned.find((n) => n.id.includes("spawn"))!;
    expect(session.prop(copy.id, "x")).toBe(400);
    expect(lines).toEqual(["coin"]);
    // The player walks onto the spawned coin.
    session.setProp("player", "x", 400);
    session.setProp("player", "y", 300);
    session.tick(1 / 60);
    expect(lines).toContain("got");
  });

  test("is a is false for a node from another scene", () => {
    const p = project();
    const coinScript = scriptOn(p, p.scenes.find((s) => s.id === "coin")!.root!);
    coinScript.program.scripts.push(
      b.onStart([
        b.if(b.isA(b.text("Levels"), "Player"), [b.do(b.call("print", b.text("wrong")))]),
      ]),
      b.onStart([b.if(b.isA(b.text(SELF), "Coin"), [b.do(b.call("print", b.text("me")))])]),
    );
    const { lines } = play(p);
    expect(lines).not.toContain("wrong");
    expect(lines).toContain("me");
  });
});

describe("what a subscene's scripts see", () => {
  test("its scene's nodes, and the names of its sibling subscenes", () => {
    const p = project();
    const info = sceneInfo(
      p,
      p.scenes.find((s) => s.id === "l1"),
    );
    expect(Object.keys(info.nodes)).toEqual(expect.arrayContaining(["Level1", "Levels", "Player"]));
    expect(info.subscenes).toEqual(["Level1", "Level2"]);
    expect(sceneInfo(p, p.scenes[0]).subscenes).toEqual(["Level1", "Level2"]);
  });

  test("spawn is a Vector2 and transition has kind, time and ease parts", () => {
    const p = project();
    const levels = sceneInfo(p, p.scenes[0]).nodes.Levels!;
    expect(levels.props).toMatchObject({
      spawn: types.record("Vector2"),
      "spawn.x": types.number,
      "spawn.y": types.number,
      "transition.kind": types.text,
      "transition.time": types.number,
      "transition.ease": types.text,
    });
    for (const flat of ["spawnX", "transition", "transitionTime", "transitionEase"])
      expect(levels.props).not.toHaveProperty([flat]);
    expect(levels.choices?.["transition.ease"]).toContain("easeOut");
  });

  test("switching to a subscene by a name that isn't one is a problem before Run", () => {
    const p = project();
    scriptOn(p, p.scenes[0]!.root!).program.scripts.push(
      b.onKey("Z", [b.switchSubscene(b.text("Level9"))]),
    );
    const session = new AppSession(lifted(p), { print: () => {}, error: () => {}, info: () => {} });
    expect(session.run()).toBe(false);
    expect(session.problems[0]!.diagnostic.message).toBe(
      "There's no subscene named `Level9` here.",
    );
  });
});

describe("game helpers", () => {
  // A scene with a wide floor, a sprite, music, and an animated sprite.
  function helpers(extra: SceneNode[] = []) {
    const song = soundItem({
      name: "song",
      sound: "asset:song",
      loop: true,
      autoplay: true,
      bus: "Music",
    });
    const hero = {
      ...node("Sprite", "Hero", { x: 40, y: 40, size: 20, animation: "run" }),
      children: [node("Animation", "run", { frames: ["a", "b", "c"], fps: 10, loop: false })],
    };
    const root = script(
      {
        ...addModifier(node("Group2D", "Main", { "audio.sounds": [song] }), "Audio"),
        children: [
          node("Shape2D", "Floor", { x: 300, y: 300, width: 600, height: 20 }),
          hero,
          { ...node("Group2D", "Menu", { process: "always" }), children: [] },
          ...extra,
        ],
      },
      b.program({
        scripts: [
          b.onKey("W", [
            b.do(b.call("print", b.call("toText", b.call("widthOf", b.text("Main"))))),
          ]),
          b.onKey("P", [b.do(b.call("pauseGame"))]),
          b.onKey("U", [b.do(b.call("resumeGame"))]),
          b.onKey("S", [b.stopSound(b.text("song"))]),
          b.on("Hero", "animationFinished", {}, [b.do(b.call("print", b.text("ran")))]),
        ],
      }),
    );
    const p: Project = {
      name: "Helpers",
      type: "game",
      scenes: [scene("main", root)],
      settings: defaultsFor(PROJECT_SETTINGS),
    };
    const voices = new Map<string, string>();
    const paused: boolean[] = [];
    const lines: string[] = [];
    const commits = { count: 0 };
    const session = new AppSession(lifted(p), {
      print: (_n, _s, text) => lines.push(text),
      error: (_n, _s, m) => lines.push(`error: ${m}`),
      info: () => {},
      changed: () => commits.count++,
      audio: {
        play: (voice, spec) => void voices.set(voice, spec.sound),
        mix: () => {},
        stop: (voice) => void voices.delete(voice),
        stopAll: () => voices.clear(),
        pause: (on) => void paused.push(on),
        busVolume: () => {},
      },
    });
    expect(session.run()).toBe(true);
    const tick = (n = 1) => {
      for (let i = 0; i < n; i++) session.tick(1 / 60);
    };
    const press = (key: string) => {
      session.keys.filter((k) => k.key === key).forEach((k) => k.fire());
      tick();
    };
    return { session, voices, paused, lines, tick, press, commits };
  }

  test("width of a node takes in everything inside it", () => {
    const { lines, press } = helpers();
    press("W");
    expect(lines).toEqual(["600"]);
  });

  test("an autoplaying sound plays once its node is in the scene, and stop sound stops it", () => {
    const { voices, press, tick } = helpers();
    tick();
    expect([...voices.values()]).toEqual(["asset:song"]);
    tick(5);
    expect(voices.size).toBe(1);
    press("S");
    expect(voices.size).toBe(0);
  });

  test("any node can play music with an Audio component", () => {
    const radio = addModifier(
      node("Sprite", "Radio", {
        "audio.sounds": [soundItem({ name: "radio", sound: "asset:radio", autoplay: true })],
      }),
      "Audio",
    );
    const { voices, tick } = helpers([radio]);
    tick();
    expect([...voices.values()].sort()).toEqual(["asset:radio", "asset:song"]);
  });

  test("an animation moves through its frames, and one that doesn't loop says when it's done", () => {
    const { session, lines, tick } = helpers();
    const frame = () => session.prop(session.idOf("Hero")!, "step");
    tick(2);
    expect(frame()).toBe(0);
    tick(7);
    expect(frame()).toBe(1);
    tick(20);
    expect(frame()).toBe(2);
    expect(lines).toEqual(["ran"]);
  });

  test("a script sets step to jump to a frame, and the animation carries on from there", () => {
    const { session, tick } = helpers();
    const id = session.idOf("Hero")!;
    tick(2);
    session.setProp(id, "step", 2);
    tick();
    expect(session.prop(id, "step")).toBe(2);
    tick(4);
    expect(session.prop(id, "step")).toBe(2);
  });

  test("an animation without layers or overlays commits only when its step changes", () => {
    const { tick, commits } = helpers();
    tick(2);
    const before = commits.count;
    tick(25);
    // Three frames at 10 a second: two step changes in 25 ticks, and nothing else.
    expect(commits.count - before).toBeLessThanOrEqual(2);
  });

  test("events send animationEvent once per pass, filtered by name", () => {
    const drum = {
      ...node("Sprite", "Drum", { x: 100, y: 50, animation: "beat" }),
      children: [
        node("Animation", "beat", {
          frames: [],
          length: 1,
          events: [formatEvent({ name: "hit", time: 0 }), formatEvent({ name: "half", time: 0.5 })],
        }),
      ],
    };
    const root = script(
      {
        ...node("Group2D", "Main"),
        children: [drum],
      },
      b.program({
        scripts: [
          b.on("Drum", "animationEvent", { event: types.text, animation: types.text }, [
            b.do(b.call("print", b.op(b.v("event"), "+", b.v("animation")))),
          ]),
          b.on(
            "Drum",
            "animationEvent",
            { event: types.text, animation: types.text },
            [b.do(b.call("print", b.text("HIT")))],
            "hit",
          ),
        ],
      }),
    );
    const lines: string[] = [];
    const session = new AppSession(
      lifted({
        name: "Drum",
        type: "game",
        scenes: [scene("main", root)],
        settings: defaultsFor(PROJECT_SETTINGS),
      }),
      { print: (_n, _s, text) => lines.push(text), error: () => {}, info: () => {} },
    );
    expect(session.run()).toBe(true);
    session.tick(0.25);
    expect(lines).toEqual(["hitbeat", "HIT"]);
    lines.length = 0;
    for (let i = 0; i < 4; i++) session.tick(0.25);
    expect(lines).toEqual(["halfbeat", "hitbeat", "HIT"]);
    lines.length = 0;
    session.tick(2);
    expect(lines.filter((l) => l !== "HIT")).toEqual([
      "halfbeat",
      "hitbeat",
      "halfbeat",
      "hitbeat",
    ]);
    expect(lines.filter((l) => l === "HIT")).toHaveLength(2);
    expect(session.prop(session.idOf("Drum")!, SHOWN)).toBe("");
  });

  test("pausing stops animations and the sounds of nodes that don't run while paused", () => {
    const { session, paused, press, tick } = helpers();
    tick(2);
    press("P");
    expect(session.paused).toBe(true);
    expect(paused).toEqual([true]);
    const frame = session.prop(session.idOf("Hero")!, "frame");
    tick(30);
    expect(session.prop(session.idOf("Hero")!, "frame")).toBe(frame);
    // Its keys aren't heard while paused: only nodes that run while paused listen.
    press("U");
    expect(session.paused).toBe(true);
    session.setPaused(false);
    expect(paused).toEqual([true, false]);
  });
});

describe("process modes and focus", () => {
  function modes() {
    const lines: string[] = [];
    const watcher = (name: string, mode: string) =>
      script(
        node("Group2D", name, { process: mode }),
        b.program({
          scripts: [b.everyFrame([b.do(b.call("print", b.text(name)))])],
        }),
      );
    const root = {
      ...node("Group2D", "Main"),
      children: [
        watcher("Pausable", "inherit"),
        watcher("WhenPaused", "whenPaused"),
        watcher("Always", "always"),
        watcher("Disabled", "disabled"),
      ],
    };
    const p: Project = {
      name: "Modes",
      type: "game",
      scenes: [scene("main", root)],
      settings: defaultsFor(PROJECT_SETTINGS),
    };
    const session = new AppSession(lifted(p), {
      print: (_n, _s, text) => lines.push(text),
      error: (_n, _s, m) => lines.push(`error: ${m}`),
      info: (m) => lines.push(`info: ${m}`),
    });
    expect(session.run()).toBe(true);
    const frame = () => {
      lines.length = 0;
      session.tick(1 / 60);
      return lines.toSorted();
    };
    return { session, frame };
  }

  test("like Godot: inherit is pausable at the root, whenPaused runs only paused, disabled never", () => {
    const { session, frame } = modes();
    expect(frame()).toEqual(["Always", "Pausable"]);
    session.setPaused(true);
    expect(frame()).toEqual(["Always", "WhenPaused"]);
  });

  test("grabFocus and hasFocus move the focus, sending unfocused then focused", () => {
    const lines: string[] = [];
    const ui = script(
      {
        ...node("Container", "Menu"),
        children: [node("Button", "Play"), node("Button", "Quit")],
      },
      b.program({
        scripts: [
          b.onKey("A", [b.nodeCall("Play", "grabFocus")]),
          b.onKey("B", [b.setProp("Quit", "hasFocus", b.bool(true))]),
          b.on("Play", "focused", {}, [b.do(b.call("print", b.text("play in")))]),
          b.on("Play", "unfocused", {}, [b.do(b.call("print", b.text("play out")))]),
          b.on("Quit", "focused", {}, [b.do(b.call("print", b.text("quit in")))]),
        ],
      }),
    );
    const p: Project = {
      name: "Focus",
      type: "app",
      scenes: [{ ...scene("ui", ui), settings: defaultsFor(SCENE_SETTINGS.ui) }],
      settings: defaultsFor(PROJECT_SETTINGS),
    };
    const session = new AppSession(lifted(p), {
      print: (_n, _s, text) => lines.push(text),
      error: (_n, _s, m) => lines.push(`error: ${m}`),
      info: (m) => lines.push(`info: ${m}`),
    });
    expect(session.run()).toBe(true);
    const press = (key: string) =>
      session.keys.filter((k) => k.key === key).forEach((k) => k.fire());
    press("A");
    expect(session.prop(session.idOf("Play")!, "hasFocus")).toBe(true);
    press("B");
    expect(lines).toEqual(["play in", "play out", "quit in"]);
    expect(session.prop(session.idOf("Play")!, "hasFocus")).toBe(false);
    expect(session.prop(session.idOf("Quit")!, "hasFocus")).toBe(true);
    session.focus("Quit", "", false);
    expect(session.prop(session.idOf("Quit")!, "hasFocus")).toBe(false);
  });
});
