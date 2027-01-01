import { describe, expect, test, onTestFinished, vi } from "vite-plus/test";
import type { Value } from "@sprocket/lang";
import { expandTree } from "../src/project/instances.ts";
import { allNodes } from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { TEMPLATES } from "../src/project/templates.ts";

function play() {
  const held = new Set<string>();
  const errors: string[] = [];
  const project = TEMPLATES.find((t) => t.id === "space-shooter")!.make();
  const session = new AppSession(project, {
    print: () => {},
    error: (node, _script, message) => errors.push(`${node?.name}: ${message}`),
    info: (message) => errors.push(message),
    keyDown: (key) => held.has(key),
  });
  expect(session.problems).toEqual([]);
  session.run();
  const tick = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) session.tick(1 / 60);
  };
  const nodes = () => allNodes(expandTree(project, session.tree).root);
  const node = (name: string) => nodes().find((n) => n.name === name)!;
  const prop = (name: string, key: string) => session.prop(node(name).id, key);
  const press = (name: string) => {
    session.press(name, "", node(name).id);
    tick(0.1);
  };
  const key = (name: string) => {
    session.keys.filter((k) => k.key === name).forEach((k) => k.fire());
    tick(0.1);
  };
  const script = (name: string) => session.runtimes.find((r) => r.node.name === name)!.runtime;
  const stat = (of: string, name: string) => script(of).readGlobal(name);
  const set = (of: string, name: string, value: Value) => script(of).writeGlobal(name, value);
  const count = (prefab: string) => session.runtimes.filter((r) => r.node.name === prefab);
  tick(0.1);
  return { session, held, errors, tick, prop, press, key, stat, set, count, node };
}

describe("Space Shooter template", () => {
  test("waves come one after another, and a shot scores", () => {
    const { session, held, errors, tick, press, stat, set, count, node } = play();
    press("PlayButton");
    held.add("Space");
    let waited = 0;
    while (stat("Spawner", "wave") === 1 && waited++ < 60) {
      set("Player", "lives", 3);
      // Stays under an enemy, to hit some.
      const [enemy] = count("Enemy");
      if (enemy) session.setProp(node("Player").id, "x", Number(session.prop(enemy.node.id, "x")));
      tick(0.5);
    }
    expect(stat("Spawner", "wave")).toBe(2);
    expect(Number(stat("Stats", "score"))).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test("after the last wave, the first comes back faster", () => {
    const { errors, tick, press, set, count } = play();
    press("PlayButton");
    set("Spawner", "wave", 9);
    tick(3);
    expect(count("Enemy").length).toBeGreaterThan(0);
    expect(count("Enemy")[0]!.runtime.readGlobal("faster")).toBe(1.3);
    expect(errors).toEqual([]);
  });

  test("pausing stops the enemies, and Options comes back to the pause menu", () => {
    const { session, errors, tick, press, key, prop, count } = play();
    press("PlayButton");
    tick(3);
    key("Escape");
    const y = () => session.prop(count("Enemy")[0]!.node.id, "y");
    const before = y();
    tick(1);
    expect(y()).toBe(before);
    expect(prop("PauseMenu", "visible")).toBe(true);
    press("OptionsButton");
    expect([prop("PauseMenu", "visible"), prop("OptionsMenu", "visible")]).toEqual([false, true]);
    key("Escape");
    expect([prop("PauseMenu", "visible"), prop("OptionsMenu", "visible")]).toEqual([true, false]);
    key("Escape");
    tick(0.5);
    expect(prop("PauseMenu", "visible")).toBe(false);
    expect(y()).not.toBe(before);
    expect(errors).toEqual([]);
  });

  test("a shield takes one hit, and the last life ends the game with a saved best", () => {
    // Enemies come at random, and a second one could hit while the first is still shown.
    let seed = 1;
    vi.spyOn(Math, "random").mockImplementation(
      () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    );
    onTestFinished(() => void vi.restoreAllMocks());
    const { session, errors, tick, press, stat, set, count, node, prop } = play();
    press("PlayButton");
    const crash = () => {
      while (!count("Enemy").length) tick(0.1);
      const enemy = count("Enemy")[0]!.node.id;
      const player = node("Player").id;
      for (const axis of ["x", "y"]) session.setProp(player, axis, session.prop(enemy, axis)!);
      tick(2.5);
    };
    tick(3);
    set("Player", "shield", true);
    set("Stats", "score", 500);
    crash();
    expect([stat("Player", "shield"), stat("Player", "lives")]).toEqual([false, 3]);
    set("Player", "lives", 1);
    crash();
    expect(stat("Game", "playing")).toBe(false);
    expect(prop("GameOver", "visible")).toBe(true);
    expect(prop("BestScore", "text")).toBe("New best");
    expect(stat("Stats", "best")).toBe(stat("Stats", "score"));
    press("PlayAgainButton");
    expect([stat("Stats", "score"), stat("Player", "lives"), stat("Game", "playing")]).toEqual([
      0,
      3,
      true,
    ]);
    expect(errors).toEqual([]);
  });

  test("while the ship blinks, an enemy passes through it", () => {
    const { session, errors, tick, press, stat, set, count, node } = play();
    // The first enemy of the first wave, which leaves no power-up.
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    onTestFinished(() => void vi.restoreAllMocks());
    press("PlayButton");
    while (!count("Enemy").length) tick(0.1);
    const player = node("Player").id;
    const enemy = count("Enemy")[0]!.node.id;
    const meet = () => {
      for (const axis of ["x", "y"]) session.setProp(player, axis, session.prop(enemy, axis)!);
    };
    const alive = () => count("Enemy").some((e) => e.node.id === enemy);
    tick(1);
    set("Player", "safeLeft", 0.5);
    tick(1 / 60);
    meet();
    tick(0.3);
    expect([alive(), stat("Player", "lives"), stat("Stats", "score")]).toEqual([true, 3, 0]);
    // Still on it when the blinking ends, so it hits.
    meet();
    tick(0.4);
    expect([alive(), stat("Player", "lives")]).toEqual([false, 2]);
    expect(errors).toEqual([]);
  });

  test("each power-up does its own thing, once", () => {
    const { session, held, errors, tick, press, stat, set, count, node } = play();
    // Every enemy that's shot leaves one.
    vi.spyOn(Math, "random").mockReturnValue(0);
    press("PlayButton");
    held.add("Space");
    const player = node("Player").id;
    for (const kind of ["Shield", "Double shots", "Extra life"]) {
      for (let i = 0; i < 300 && !count("PowerUp").length; i++) {
        const [enemy] = count("Enemy");
        if (enemy) session.setProp(player, "x", Number(session.prop(enemy.node.id, "x")));
        tick(0.05);
      }
      const [power] = count("PowerUp");
      power!.runtime.writeGlobal("kind", kind);
      // An enemy may have hit it, and it takes nothing while it blinks.
      set("Player", "safeLeft", 0);
      tick(1 / 60);
      const lives = Number(stat("Player", "lives"));
      for (const axis of ["x", "y"])
        session.setProp(power!.node.id, axis, Number(session.prop(player, axis)));
      tick(0.1);
      expect(count("PowerUp").some((p) => p.node.id === power!.node.id)).toBe(false);
      // Checked now, because an enemy can take the shield or a life before the next one.
      if (kind === "Shield") expect(stat("Player", "shield")).toBe(true);
      else if (kind === "Extra life") expect(stat("Player", "lives")).toBe(lives + 1);
      else expect(Number(stat("Player", "doubleTime"))).toBeGreaterThan(0);
    }
    expect(errors).toEqual([]);
    vi.restoreAllMocks();
  });
});
