import { describe, expect, test } from "vite-plus/test";
import { AppSession } from "../src/project/session.ts";
import { TEMPLATES } from "../src/project/templates.ts";

function open(template: string) {
  const held = new Set<string>();
  const errors: string[] = [];
  const session = new AppSession(TEMPLATES.find((t) => t.id === template)!.make(), {
    print: () => {},
    error: (node, _script, message) => errors.push(`${node.name}: ${message}`),
    info: (message) => errors.push(message),
    keyDown: (key) => held.has(key),
  });
  expect(session.run()).toBe(true);
  const tick = (n: number) => {
    for (let i = 0; i < n; i++) session.tick(1 / 60);
  };
  const press = (key: string) => {
    held.add(key);
    for (const k of session.keys) if (k.key === key && !k.up) k.fire();
    tick(1);
  };
  const script = (name: string) => session.runtimes.find((r) => r.node.name === name)!.runtime;
  const prop = (name: string, key: string) =>
    session.prop(session.idOf(name) ?? session.placedIdOf(name)!, key);
  return { session, errors, held, tick, press, script, prop };
}

describe.each(["Space", "Enter"])("%s", (key) => {
  test("starts Brick Breaker and plays it again, but not with the press that ended it", () => {
    const { session, errors, held, tick, press, script, prop } = open("brick-breaker");
    const game = script("Game");
    const bricks = () => session.runtimes.filter((r) => r.node.name === "Brick").length;
    tick(60);
    expect(prop("PlayButton", "hasFocus")).toBe(true);
    press(key);
    expect(game.readGlobal("playing")).toBe(true);
    // The ball waits on the paddle for a press of its own.
    tick(30);
    expect(prop("Ball", "y")).toBe(427);
    held.clear();
    press("Space");
    tick(5);
    expect(Number(prop("Ball", "y"))).toBeLessThan(427);

    game.writeGlobal("lives", 0);
    tick(1);
    expect(prop("MessageTitle", "text")).toBe("Game Over");
    press(key);
    tick(90);
    press(key);
    expect(game.readGlobal("playing")).toBe(false);
    held.clear();
    tick(30);
    press(key);
    expect(game.readGlobal("playing")).toBe(true);
    expect(game.readGlobal("lives")).toBe(3);
    // Every brick is back, and only once.
    tick(1);
    expect(bricks()).toBe(50);
    expect(errors).toEqual([]);
  });

  test.each([
    ["simple-platformer", undefined],
    ["space-shooter", "GameOver"],
    ["platformer", "GameOver"],
    ["platformer", "Win"],
    ["rhythm", "Results"],
  ])("plays %s again (%s)", (template, scene) => {
    const { session, errors, held, tick, press, script } = open(template);
    tick(2);
    if (template === "simple-platformer") script("Level").writeGlobal("won", true);
    else if (template === "space-shooter") {
      session.changeScene("Game");
      tick(2);
      script("Player").writeGlobal("lives", 0);
      tick(60);
    } else session.changeScene(scene!);
    tick(2);
    press(key);
    const over = session.playing!;
    tick(60);
    expect(session.playing).toBe(over);
    held.clear();
    tick(30);
    press(key);
    tick(3);
    if (template === "simple-platformer") expect(script("Level").readGlobal("won")).toBe(false);
    else expect(session.playing!.name).toBe("Game");
    expect(errors).toEqual([]);
  });
});
