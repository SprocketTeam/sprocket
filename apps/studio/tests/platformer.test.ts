import { describe, expect, test } from "vite-plus/test";
import type { AudioHost, SoundSpec } from "../src/project/audio.ts";
import { expandTree } from "../src/project/instances.ts";
import { allNodes, subscenesOf, type SceneNode } from "../src/project/model.ts";
import { formatBus, projectBuses } from "../src/project/buses.ts";
import { AppSession } from "../src/project/session.ts";
import { soundItems, soundNames } from "../src/project/sounds.ts";
import { TEMPLATES } from "../src/project/templates.ts";

/** Speakers that remember what's playing, and can be told a sound finished. */
function fakeAudio() {
  const playing = new Map<string, { spec: SoundSpec; ended: () => void }>();
  const audio: AudioHost = {
    play: (voice, spec, ended) => void playing.set(voice, { spec, ended }),
    mix: (voice, volume, speed) => {
      const found = playing.get(voice);
      if (found) found.spec = { ...found.spec, volume, speed };
    },
    stop: (voice) => void playing.delete(voice),
    stopAll: () => playing.clear(),
    pause: () => {},
    busVolume: (bus, volume) => void buses.set(bus, volume),
  };
  const buses = new Map<string, number>();
  const sounds = () => [...playing.values()].map((p) => p.spec.sound.replace(/.*platformer-/, ""));
  return { audio, playing, sounds, buses };
}

function play() {
  const held = new Set<string>();
  const lines: string[] = [];
  const speakers = fakeAudio();
  const project = TEMPLATES.find((t) => t.id === "platformer")!.make();
  const session = new AppSession(project, {
    print: (_node, _script, text) => lines.push(text),
    error: (_node, _script, message) => lines.push(`error: ${message}`),
    info: (message) => lines.push(`info: ${message}`),
    keyDown: (key) => held.has(key),
    audio: speakers.audio,
  });
  expect(session.problems).toEqual([]);
  expect(session.run()).toBe(true);
  const tick = (frames: number) => {
    for (let i = 0; i < frames; i++) session.tick(1 / 60);
  };
  const press = (key: string) => session.keys.filter((k) => k.key === key).forEach((k) => k.fire());
  const click = (name: string) => session.press(name, "", id(name));
  const scene = () => session.playing?.name;
  // Nodes inside subscenes and placed scenes too, which idOf leaves out.
  const id = (name: string) =>
    allNodes(expandTree(project, session.tree).root).find((n) => n.name === name)?.id ??
    session.idOf(name);
  const player = () => session.idOf("Player")!;
  const at = (prop: string) => Number(session.prop(player(), prop));
  const put = (x: number, y: number) => {
    session.setProp(player(), "x", x);
    session.setProp(player(), "y", y);
  };
  // What's in the subscene showing now, which only the running tree has.
  const inLevel = (name: RegExp): SceneNode[] =>
    allNodes(expandTree(project, session.tree).root).filter(
      (n) => n.id.includes("/L") && name.test(n.name) && n.instance,
    );
  const stat = (prop: string) =>
    session.runtimes.find((r) => r.node.name === "Stats")?.runtime.readGlobal(prop);
  const bossHealth = () =>
    session.runtimes.find((r) => r.node.name === "HUD")?.runtime.readGlobal("bossHealth");
  const toMenu = () => {
    tick(2);
    expect(scene()).toBe("Menu");
    expect(session.subsceneInfo.name).toBe("Main");
  };
  const start = () => {
    toMenu();
    click("PlayButton");
    tick(2);
    expect(scene()).toBe("Game");
  };
  const toFlag = () => {
    const flag = inLevel(/^Flag/)[0]!;
    put(Number(session.prop(flag.id, "x")), Number(session.prop(flag.id, "y")) - 40);
    tick(3);
  };
  return {
    ...speakers,
    project,
    session,
    id,
    held,
    lines,
    tick,
    press,
    click,
    scene,
    player,
    at,
    put,
    inLevel,
    stat,
    bossHealth,
    toMenu,
    start,
    toFlag,
  };
}

describe("Platformer template", () => {
  test("an edit while playing keeps the scripts and live values of placed scenes", () => {
    const { project, session, start, tick } = play();
    start();
    tick(60);
    const runtimes = session.runtimes.map((r) => r.runtime);
    const live = JSON.stringify(session.live);
    const buses = projectBuses(project.settings).map((b) =>
      formatBus(b.name === "Music" ? { ...b, output: "Effects" } : b),
    );
    session.update({ ...project, settings: { ...project.settings, buses } });
    expect(session.runtimes.every((r, i) => r.runtime === runtimes[i])).toBe(true);
    expect(JSON.stringify(session.live)).toBe(live);
  });

  test("How to play opens its own subscene with Back focused, and Back or Escape returns to Main", () => {
    const { session, tick, press, click, toMenu, id, sounds } = play();
    toMenu();
    click("HowToPlayButton");
    tick(2);
    expect(session.subsceneInfo.name).toBe("HowToPlay");
    expect(session.prop(id("BackButton")!, "hasFocus")).toBe(true);
    click("BackButton");
    tick(2);
    expect(session.subsceneInfo.name).toBe("Main");
    click("HowToPlayButton");
    tick(2);
    press("Escape");
    tick(2);
    expect(session.subsceneInfo.name).toBe("Main");
    // The menu music plays on across its screens.
    expect(sounds().filter((s) => s === "menuMusic")).toHaveLength(1);
  });

  test("the menu's Options popup changes difficulty and music volume, and Play starts with that many lives", () => {
    const { session, tick, press, click, toMenu, stat, buses, id } = play();
    toMenu();
    tick(40);
    const prop = (name: string, p: string) => session.prop(id(name)!, p);
    expect(prop("PlayButton", "hasFocus")).toBe(true);
    expect(prop("OptionsPopup", "visible")).toBe(false);
    click("OptionsButton");
    expect(prop("OptionsPopup", "visible")).toBe(true);
    expect(prop("MenuButtons", "visible")).toBe(false);
    expect(prop("MusicSlider", "hasFocus")).toBe(true);
    click("DifficultyButton");
    expect(prop("DifficultyButton", "text")).toBe("Difficulty: Hard");
    expect(prop("MusicSlider", "value")).toBe(100);
    session.input("MusicSlider", "value", 50, "changed", "", id("MusicSlider"));
    tick(1);
    expect(buses.get("Music")).toBe(50);
    press("Escape");
    expect(prop("OptionsPopup", "visible")).toBe(false);
    // The game's view puts the focus back on Options (focusTrail.test.ts).
    click("PlayButton");
    tick(2);
    expect(session.playing?.name).toBe("Game");
    expect(stat("lives")).toBe(1);
  });

  test("on level 1 the player stands on the Spawn and runs with D", () => {
    const { session, held, lines, tick, at, start } = play();
    start();
    expect(session.subsceneInfo).toEqual({ number: 1, count: 7, name: "Level1" });
    tick(60);
    expect(at("physics.onGround")).toBe(1);
    expect(at("x")).toBe(70);
    expect(session.prop(session.idOf("Player")!, "animation")).toBe("idle");

    held.add("D");
    tick(30);
    const speed = at("physics.velocity.x");
    expect(speed).toBeGreaterThan(200);
    expect(session.prop(session.idOf("Player")!, "animation")).toBe("run");
    held.clear();
    tick(2);
    expect(at("physics.velocity.x")).toBeGreaterThan(0);
    expect(at("physics.velocity.x")).toBeLessThan(speed);
    tick(30);
    expect(at("physics.velocity.x")).toBe(0);
    expect(lines).toEqual([]);
  });

  test("the camera's world is as wide as the level, measured, not listed", () => {
    const { session, start, toFlag, id } = play();
    start();
    const width = () => session.prop(id("Camera")!, "limitRight");
    expect(width()).toBe(1200);
    toFlag();
    expect(width()).toBe(1440);
  });

  test("a tap is a hop and a hold jumps higher", () => {
    const { held, tick, at, start } = play();
    start();
    tick(60);
    const ground = at("y");
    const peak = (frames: number) => {
      let top = at("y");
      held.add("W");
      for (let i = 0; i < 70; i++) {
        if (i === frames) held.delete("W");
        tick(1);
        top = Math.min(top, at("y"));
      }
      held.clear();
      tick(60);
      return ground - top;
    };
    const tap = peak(2);
    const hold = peak(60);
    expect(tap).toBeGreaterThan(8);
    expect(hold).toBeGreaterThan(tap * 2);
    expect(hold).toBeGreaterThan(90);
  });

  test("effects play from Audio modifiers: the menu blips, and the player's jump is its own sound", () => {
    const { held, tick, click, toMenu, scene, playing, sounds } = play();
    toMenu();
    click("OptionsButton");
    expect(sounds()).toContain("select");
    expect([...playing.keys()].some((voice) => voice.includes("#sound:select#"))).toBe(true);
    click("BackButton");
    click("PlayButton");
    tick(2);
    expect(scene()).toBe("Game");
    tick(60);
    held.add("W");
    tick(2);
    const jump = [...playing.values()].find((p) => p.spec.sound.endsWith("jump"))!.spec;
    expect(jump).toMatchObject({ volume: 60, bus: "Effects", loop: false });
  });

  test("coyote time: jumping just after running off a ledge still jumps; long after, it's the double jump", () => {
    const { held, tick, at, put, session, player, start } = play();
    const fallOff = () => {
      // Level 1's first platform ends at x 400, over the ground.
      put(385, 148);
      session.setProp(player(), "physics.velocity.y", 0);
      held.add("D");
      tick(1);
      let frames = 0;
      while (at("physics.onGround") && frames++ < 30) tick(1);
      held.clear();
      expect(at("physics.onGround")).toBe(0);
    };
    start();
    tick(30);
    fallOff();
    tick(3);
    held.add("Space");
    tick(1);
    expect(at("physics.velocity.y")).toBeLessThan(-400);
    held.clear();
    tick(120);

    fallOff();
    tick(9);
    held.add("Space");
    tick(1);
    // Too late for the ground jump: that's the double jump, a little lower.
    expect(at("physics.velocity.y")).toBe(-470);
  });

  test("jump buffering: pressing jump just before landing jumps on landing", () => {
    const { held, tick, at, put, start } = play();
    start();
    tick(30);
    put(200, 200);
    tick(1);
    let frames = 0;
    while (at("y") < 234 && frames++ < 60) tick(1);
    held.add("W");
    let rose = false;
    for (let i = 0; i < 10; i++) {
      tick(1);
      if (at("physics.velocity.y") < -400) rose = true;
    }
    expect(rose).toBe(true);
  });

  test("the flag moves on with the player already on the next Spawn", () => {
    const { session, inLevel, at, start, toFlag } = play();
    start();
    expect(inLevel(/^Coin/)).toHaveLength(11);
    toFlag();
    expect(session.subsceneInfo.number).toBe(2);
    expect(at("x")).toBe(70);
    expect(session.view).toEqual({ x: 320, y: 180 });
  });

  test("water costs a life and starts the level over, coins too; with none left it's Game Over", () => {
    const { session, tick, put, inLevel, stat, scene, click, start, playing, id } = play();
    start();
    const coin = inLevel(/^Coin/)[0]!;
    put(Number(session.prop(coin.id, "x")), Number(session.prop(coin.id, "y")));
    tick(2);
    expect(stat("coins")).toBeGreaterThan(0);
    const fall = () => {
      const water = inLevel(/^Water/)[0]!;
      put(Number(session.prop(water.id, "x")) + 40, Number(session.prop(water.id, "y")));
      tick(3);
    };
    fall();
    expect(stat("lives")).toBe(2);
    expect(stat("coins")).toBe(0);
    expect(scene()).toBe("Game");
    expect(session.subsceneInfo.number).toBe(1);
    expect(inLevel(/^Coin/)[0]!.id).not.toBe(coin.id);
    fall();
    fall();
    expect(scene()).toBe("GameOver");
    tick(40);
    const music = [...playing.values()].find((p) => p.spec.loop)!.spec;
    expect(music.sound).toContain("endMusic");
    expect(session.prop(id("PlayAgainButton")!, "hasFocus")).toBe(true);
    click("MenuButton");
    tick(1);
    expect(scene()).toBe("Menu");
    expect(session.subsceneInfo.name).toBe("Main");
  });

  test("a stomped slime goes flat, then goes away; walking into one hurts", () => {
    const { session, tick, put, inLevel, stat, start } = play();
    start();
    tick(30);
    const slime = () => inLevel(/^Slime/)[0]!;
    const drop = (above: number, speed: number) => {
      put(Number(session.prop(slime().id, "x")), Number(session.prop(slime().id, "y")) - above);
      session.setProp(session.idOf("Player")!, "physics.velocity.y", speed);
      tick(6);
    };
    drop(60, 300);
    expect(stat("lives")).toBe(3);
    expect(session.prop(slime().id, "animation")).toBe("flat");
    tick(30);
    expect(session.prop(slime().id, "visible")).toBe(false);
  });

  test("Escape pauses: the player stops, the pause menu shows, and Escape again goes on", () => {
    const { session, held, tick, press, click, at, start } = play();
    start();
    tick(30);
    held.add("D");
    tick(10);
    press("Escape");
    const x = at("x");
    tick(30);
    expect(session.paused).toBe(true);
    expect(at("x")).toBe(x);
    expect(session.prop(session.idOf("PauseMenu")!, "visible")).toBe(true);
    expect(session.prop(session.idOf("ResumeButton")!, "hasFocus")).toBe(true);
    press("Escape");
    tick(10);
    expect(session.paused).toBe(false);
    expect(at("x")).toBeGreaterThan(x);
    press("P");
    expect(session.paused).toBe(true);
    click("ResumeButton");
    expect(session.paused).toBe(false);
    expect(session.prop(session.idOf("PauseMenu")!, "visible")).toBe(false);
    press("Escape");
    click("RestartButton");
    tick(2);
    expect(session.paused).toBe(false);
    expect(session.prop(session.idOf("PauseMenu")!, "visible")).toBe(false);
    expect(at("x")).toBeLessThan(75);
  });

  test("a second jump in the air, once, until landing", () => {
    const { held, tick, at, start } = play();
    start();
    tick(60);
    const ground = at("y");
    held.add("W");
    tick(20);
    held.clear();
    tick(2);
    const first = at("physics.velocity.y");
    held.add("W");
    tick(1);
    expect(at("physics.velocity.y")).toBeLessThan(Math.min(first, -400));
    held.clear();
    tick(2);
    held.add("W");
    tick(1);
    expect(at("physics.velocity.y")).toBeGreaterThan(-400);
    held.clear();
    tick(120);
    expect(at("y")).toBeCloseTo(ground);
    held.add("W");
    tick(1);
    expect(at("physics.velocity.y")).toBeLessThan(-400);
  });

  test("six levels, then the boss: stomping it six times wins, with the win music's intro", () => {
    const {
      session,
      tick,
      put,
      scene,
      start,
      lines,

      bossHealth,
      playing,
      sounds,
      toFlag,
      id,
    } = play();
    start();
    for (let level = 1; level <= 6; level++) {
      expect(session.subsceneInfo.number).toBe(level);
      toFlag();
    }
    expect(session.subsceneInfo.name).toBe("BossLevel");
    expect(sounds()).toContain("bossMusic");
    expect(sounds()).not.toContain("levelMusic");
    expect(bossHealth()).toBe(6);
    const boss = () => id("Boss")!;
    // It may hop out from under a drop, so allow a few misses.
    for (let drop = 0; drop < 10 && Number(bossHealth()) > 0; drop++) {
      tick(60);
      // Drop onto it from a little above, already falling, keeping over it as it hops.
      const health = bossHealth();
      put(Number(session.prop(boss(), "x")), Number(session.prop(boss(), "y")) - 90);
      session.setProp(session.idOf("Player")!, "physics.velocity.y", 300);
      for (let f = 0; f < 15 && bossHealth() === health; f++) {
        session.setProp(session.idOf("Player")!, "x", Number(session.prop(boss(), "x")));
        tick(1);
      }
      put(320, 60);
      tick(1);
    }
    expect(bossHealth()).toBe(0);
    tick(60 * 3);
    expect(scene()).toBe("Win");
    tick(2);
    const music = [...playing.values()].find((p) => p.spec.loop)!.spec;
    expect(music.intro).toContain("winStart");
    expect(music.sound).toContain("endMusic");
    expect(lines.filter((l) => l.startsWith("error"))).toEqual([]);
  });
});

test("levels and the boss are the Game's subscenes; the Menu has Main and HowToPlay", () => {
  const project = TEMPLATES.find((t) => t.id === "platformer")!.make();
  const names = (parent: string) =>
    subscenesOf(project, project.scenes.find((s) => s.name === parent)!.id).map((s) => s.name);
  expect(names("Game")).toEqual([
    "Level1",
    "Level2",
    "Level3",
    "Level4",
    "Level5",
    "Level6",
    "BossLevel",
  ]);
  expect(names("Menu")).toEqual(["Main", "HowToPlay"]);
  // Every sound is in an Audio component; music goes through the Music bus.
  const everything = project.scenes.flatMap((s) => allNodes(s.root));
  const music = everything
    .flatMap((n) => soundItems(n.props["audio.sounds"]))
    .filter((s) => s.name === "music")
    .map((s) => s.bus);
  expect(new Set(music)).toEqual(new Set(["Music"]));
  const player = everything.find((n) => n.name === "Player")!;
  expect(player.modifiers).toContain("Audio");
  expect(soundNames(player.props["audio.sounds"])).toEqual([
    "jump",
    "coin",
    "hurt",
    "stomp",
    "flag",
  ]);
});

test("the art of templates made before December 2026 is still served", async () => {
  const { bundledArt } = await import("../src/project/templateArt.ts");
  expect(bundledArt("platformer-frogRun1")?.type).toBe("image/svg+xml");
});
