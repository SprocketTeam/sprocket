import { formatBus } from "../src/project/buses.ts";
import { b, printTypeScript, types } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { attach, lifted } from "./project.ts";
import type { AudioHost, SoundSpec } from "../src/project/audio.ts";
import {
  addModifier,
  createNode,
  defaultsFor,
  PROJECT_SETTINGS,
  SCENE_SETTINGS,
  sceneInfo,
  type Project,
  type SceneNode,
} from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import {
  formatSound,
  nextSoundName,
  parseSound,
  soundItem,
  soundsUsed,
  type SoundItem,
} from "../src/project/sounds.ts";

const node = (type: Parameters<typeof createNode>[0], name: string, props = {}) => {
  const made = createNode(type, name);
  return { ...made, props: { ...made.props, ...props } };
};

const withSounds = (
  target: SceneNode,
  names: string[],
  fields: Partial<SoundItem> = {},
): SceneNode => {
  const added = addModifier(target, "Audio");
  const sounds = names.map((name) =>
    soundItem({ name, sound: `asset:${name}`, volume: 80, speed: 1.5, ...fields }),
  );
  return { ...added, props: { ...added.props, "audio.sounds": sounds } };
};

const script = (target: SceneNode, program: ReturnType<typeof b.program>): SceneNode =>
  attach({ ...target }, { id: `${target.name}-script`, name: target.name, program });

function speakers() {
  const playing = new Map<string, { spec: SoundSpec; ended: () => void; began?: () => void }>();
  const paused: { on: boolean; keep: string[] }[] = [];
  const buses = new Map<string, number>();
  const routes = new Map<string, string>();
  const audio: AudioHost = {
    play: (voice, spec, ended, began) => void playing.set(voice, { spec, ended, began }),
    mix: () => {},
    stop: (voice) => void playing.delete(voice),
    stopAll: () => playing.clear(),
    pause: (on, keep) => void paused.push({ on, keep: [...keep] }),
    busVolume: (bus, volume) => void buses.set(bus, volume),
    routeBus: (bus, output) => void routes.set(bus, output),
  };
  return { audio, playing, paused, buses, routes };
}

function run(
  root: SceneNode,
  silent = false,
  settings: Project["settings"] = {},
  next?: SceneNode,
) {
  const project: Project = lifted({
    name: "Sounds",
    scenes: [
      { id: "main", name: root.name, root, settings: defaultsFor(SCENE_SETTINGS["2d"]) },
      ...(next
        ? [{ id: "next", name: "Next", root: next, settings: defaultsFor(SCENE_SETTINGS["2d"]) }]
        : []),
    ],
    settings: { ...defaultsFor(PROJECT_SETTINGS), ...settings },
  });
  const lines: string[] = [];
  const out = speakers();
  const session = new AppSession(project, {
    print: (_n, _s, text) => lines.push(text),
    error: (_n, _s, m) => lines.push(`error: ${m}`),
    info: (m) => lines.push(`info: ${m}`),
    ...(!silent && { audio: out.audio }),
  });
  const started = session.run();
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) session.tick(1 / 60);
  };
  const press = (key: string) => {
    session.keys.filter((k) => k.key === key).forEach((k) => k.fire());
    tick();
  };
  return { project, session, started, lines, tick, press, ...out };
}

const say = (text: string) => b.do(b.call("print", b.text(text)));

describe("Audio component", () => {
  test("start sound plays one of the node's sounds and goes straight on", () => {
    const hero = script(
      withSounds(node("Sprite", "Hero"), ["jump", "coin"]),
      b.program({ scripts: [b.onKey("J", [b.playSound(b.text("jump")), say("after")])] }),
    );
    const { press, playing, lines, started } = run(hero);
    expect(started).toBe(true);
    press("J");
    expect(lines).toEqual(["after"]);
    expect([...playing.values()].map((p) => p.spec)).toEqual([
      { sound: "asset:jump", intro: "", loop: false, volume: 80, speed: 1.5, bus: "Effects" },
    ]);
    // Starting it again starts it over, like Scratch: still one copy.
    press("J");
    expect(playing.size).toBe(1);
  });

  test("play sound until done waits for the sound to end", () => {
    const hero = script(
      withSounds(node("Sprite", "Hero"), ["fanfare"]),
      b.program({
        scripts: [b.onKey("F", [b.playSound(b.text("fanfare"), true), say("done")])],
      }),
    );
    const { press, tick, playing, lines } = run(hero);
    press("F");
    tick(30);
    expect(lines).toEqual([]);
    [...playing.values()][0]!.ended();
    tick(2);
    expect(lines).toEqual(["done"]);
  });

  test("a script reads how far a sound has played", () => {
    const hero = script(
      withSounds(node("Sprite", "Hero"), ["song"]),
      b.program({
        scripts: [
          b.onKey("P", [b.playSound(b.text("song"))]),
          b.onKey("T", [
            b.do(b.call("print", b.call("toText", b.call("soundTime", b.text("song"))))),
          ]),
        ],
      }),
    );
    const { press, lines, playing, audio } = run(hero);
    audio.time = (voice) => (playing.has(voice) ? 1.5 : 0);
    press("T");
    press("P");
    press("T");
    expect(lines).toEqual(["0", "1.5"]);
  });

  test("it sends started once a sound is heard, with its name", () => {
    const hero = script(
      withSounds(node("Sprite", "Hero"), ["song"]),
      b.program({
        scripts: [
          b.onKey("P", [b.playSound(b.text("song"))]),
          b.on("Hero", "started", { sound: types.text }, [b.do(b.call("print", b.v("sound")))]),
        ],
      }),
    );
    const { press, lines, playing } = run(hero);
    press("P");
    expect(lines).toEqual([]);
    [...playing.values()][0]!.began!();
    expect(lines).toEqual(["song"]);
  });

  test("a project's sounds to decode are each listed once, intros too", () => {
    const hero = withSounds(node("Sprite", "Hero"), ["jump", "coin"], { intro: "asset:lead" });
    expect([...soundsUsed([hero, hero, node("Sprite", "Quiet")])]).toEqual([
      "asset:lead",
      "asset:jump",
      "asset:coin",
    ]);
  });

  test("with silent speakers, play sound until done doesn't hold the script", () => {
    const hero = script(
      withSounds(node("Sprite", "Hero"), ["fanfare"]),
      b.program({
        scripts: [b.onKey("F", [b.playSound(b.text("fanfare"), true), say("done")])],
      }),
    );
    const { press, tick, lines } = run(hero, true);
    press("F");
    tick(2);
    expect(lines).toEqual(["done"]);
  });

  test("pausing holds sounds, except on nodes that run while paused", () => {
    const hero = script(
      withSounds(node("Sprite", "Hero"), ["jump"]),
      b.program({ scripts: [b.onKey("J", [b.playSound(b.text("jump"))])] }),
    );
    const menu = script(
      withSounds(node("Group2D", "Menu", { process: "always" }), ["select"]),
      b.program({ scripts: [b.onKey("M", [b.playSound(b.text("select"))])] }),
    );
    const root = { ...node("Group2D", "Main"), children: [hero, menu] };
    const { session, press, paused, playing } = run(root);
    press("J");
    press("M");
    expect(playing.size).toBe(2);
    session.setPaused(true);
    expect(paused).toHaveLength(1);
    expect(paused[0]!.on).toBe(true);
    expect(paused[0]!.keep).toEqual([...playing.keys()].filter((v) => v.includes("#sound:select")));
  });

  test("a sound stops when its node leaves the running tree", () => {
    const coin = script(
      withSounds(node("Sprite", "Coin"), ["ding"]),
      b.program({
        scripts: [
          b.onStart([b.clone()]),
          b.onClone([
            b.playSound(b.text("ding")),
            b.do(b.call("wait", b.num(0.1))),
            b.deleteClone(),
          ]),
        ],
      }),
    );
    const root = { ...node("Group2D", "Main"), children: [coin] };
    const { tick, playing } = run(root);
    tick(2);
    expect(playing.size).toBe(1);
    tick(20);
    expect(playing.size).toBe(0);
  });

  test("autoplay starts a sound once, and finished says which one ended", () => {
    const music = script(
      withSounds(node("Audio", "Music"), ["song"], { autoplay: true, bus: "Music" }),
      b.program({
        scripts: [
          b.on("Music", "finished", { sound: types.text }, [b.do(b.call("print", b.v("sound")))]),
        ],
      }),
    );
    const root = { ...node("Group2D", "Main"), children: [music] };
    const { tick, playing, lines } = run(root);
    tick(3);
    expect(playing.size).toBe(1);
    expect([...playing.values()][0]!.spec.bus).toBe("Music");
    [...playing.values()][0]!.ended();
    tick(2);
    expect(lines).toEqual(["song"]);
  });

  test("stop sound stops one sound, and overlap plays copies", () => {
    const hero = script(
      withSounds(node("Sprite", "Hero"), ["hum"], { overlap: true }),
      b.program({
        scripts: [
          b.onKey("H", [b.playSound(b.text("hum"))]),
          b.onKey("S", [b.stopSound(b.text("hum"))]),
        ],
      }),
    );
    const { press, playing } = run(hero);
    press("H");
    press("H");
    expect(playing.size).toBe(2);
    press("S");
    expect(playing.size).toBe(0);
  });

  test("a sound that isn't only for its scene plays on when the scene changes", () => {
    const button = (sceneOnly: boolean) => {
      const hero = withSounds(node("Sprite", "Hero"), ["click"], { sceneOnly });
      const scene = (name: string, child: SceneNode, heard: string) => ({
        ...script(
          node("Group2D", name),
          b.program({
            scripts: [b.on("Hero", "finished", { sound: types.text }, [say(heard)])],
          }),
        ),
        children: [child],
      });
      const clicks = script(
        hero,
        b.program({
          scripts: [b.onKey("J", [b.playSound(b.text("click")), b.changeScene("Next")])],
        }),
      );
      // The next scene has a node with the same name, which didn't play it.
      const other = withSounds(node("Sprite", "Hero"), ["click"]);
      const game = run(
        scene("First", clicks, "first"),
        false,
        {},
        scene("Root", other, "wrong one"),
      );
      expect(game.session.keys).toHaveLength(1);
      return game;
    };
    const stops = button(true);
    stops.press("J");
    stops.tick(3);
    expect(stops.playing.size).toBe(0);

    const stays = button(false);
    stays.press("J");
    stays.tick(3);
    expect(stays.playing.size).toBe(1);
    [...stays.playing.values()][0]!.ended();
    stays.tick(3);
    expect(stays.lines).toEqual([]);

    // Stopping the game stops it in any scene.
    const stopped = button(false);
    stopped.press("J");
    expect(stopped.playing.size).toBe(1);
    stopped.session.dispose();
    expect(stopped.playing.size).toBe(0);
  });

  test("the mixer's levels reach the speakers, and setVolume changes one", () => {
    const hero = script(
      node("Sprite", "Hero"),
      b.program({
        scripts: [b.onKey("V", [b.do(b.call("setVolume", b.text("Music"), b.num(40)))])],
      }),
    );
    const { press, tick, buses } = run(hero);
    tick();
    expect(buses.get("Master")).toBe(100);
    expect(buses.get("Music")).toBe(100);
    press("V");
    expect(buses.get("Music")).toBe(40);
    expect(buses.get("Effects")).toBe(100);
  });

  test("a Mixer edit while running is heard over what a script set the bus to", () => {
    const hero = script(
      node("Sprite", "Hero"),
      b.program({
        scripts: [b.onKey("V", [b.do(b.call("setVolume", b.text("Music"), b.num(40)))])],
      }),
    );
    const { project, session, press, tick, buses } = run(hero);
    press("V");
    expect(buses.get("Music")).toBe(40);
    const music = formatBus({
      name: "Music",
      volume: 25,
      mute: false,
      solo: false,
      output: "Master",
    });
    const edited = (project.settings.buses as string[]).map((item) =>
      JSON.parse(item).name === "Music" ? music : item,
    );
    session.update({ ...project, settings: { ...project.settings, buses: edited } });
    tick();
    expect(buses.get("Music")).toBe(25);
    expect(session.buses().find((b) => b.name === "Music")!.volume).toBe(25);
  });

  test("custom buses route into each other, and scripts mute, unmute and read them", () => {
    const hero = script(
      withSounds(node("Sprite", "Hero"), ["step", "old"], { bus: "Footsteps" }),
      b.program({
        scripts: [
          b.onKey("M", [b.do(b.call("muteBus", b.text("Footsteps")))]),
          b.onKey("U", [b.do(b.call("unmuteBus", b.text("Footsteps")))]),
          b.onKey("C", [
            b.do(b.call("changeVolume", b.text("Footsteps"), b.num(-30))),
            b.do(b.call("print", b.call("toText", b.call("volumeOf", b.text("Footsteps"))))),
          ]),
          b.onKey("P", [b.playSound(b.text("step"))]),
        ],
      }),
    );
    const buses = [
      formatBus({ name: "Master", volume: 90, mute: false, solo: false, output: "" }),
      formatBus({ name: "Effects", volume: 100, mute: false, solo: false, output: "Master" }),
      formatBus({ name: "Footsteps", volume: 80, mute: false, solo: false, output: "Effects" }),
    ];
    const out = run(hero, false, { buses });
    out.tick();
    expect(out.routes.get("Footsteps")).toBe("Effects");
    expect(out.buses.get("Master")).toBe(90);
    expect(out.buses.get("Footsteps")).toBe(80);
    out.press("M");
    expect(out.buses.get("Footsteps")).toBe(0);
    out.press("U");
    out.press("C");
    expect(out.buses.get("Footsteps")).toBe(50);
    expect(out.lines).toEqual(["50"]);
    out.press("P");
    expect([...out.playing.values()][0]!.spec.bus).toBe("Footsteps");
  });

  test("a sound on a bus that's gone plays through Master, and an unknown bus is an error", () => {
    const hero = script(
      withSounds(node("Sprite", "Hero"), ["zap"], { bus: "Lasers" }),
      b.program({
        scripts: [
          b.onKey("P", [b.playSound(b.text("zap"))]),
          b.onKey("V", [b.do(b.call("setVolume", b.text("Lasers"), b.num(10)))]),
        ],
      }),
    );
    const out = run(hero);
    out.press("P");
    expect([...out.playing.values()][0]!.spec.bus).toBe("Master");
    out.press("V");
    expect(out.lines.at(-1)).toContain("There's no bus named Lasers");
  });

  test("stop all sounds stops every node's sounds", () => {
    const music = withSounds(node("Audio", "Music"), ["song"], { loop: true, autoplay: true });
    const hero = script(
      withSounds(node("Sprite", "Hero"), ["jump"]),
      b.program({
        scripts: [
          b.onKey("J", [b.playSound(b.text("jump"))]),
          b.onKey("S", [b.do(b.call("stopAllSounds"))]),
        ],
      }),
    );
    const root = { ...node("Group2D", "Main"), children: [hero, music] };
    const { tick, press, playing } = run(root);
    tick();
    press("J");
    expect(playing.size).toBe(2);
    press("S");
    expect(playing.size).toBe(0);
  });

  test("a sound name the node doesn't have is a problem before Run", () => {
    const hero = script(
      withSounds(node("Sprite", "Hero"), ["jump"]),
      b.program({ scripts: [b.onKey("J", [b.playSound(b.text("jupm"))])] }),
    );
    const { session, started } = run(hero);
    expect(started).toBe(false);
    expect(session.problems[0]!.diagnostic.message).toBe("There's no sound named `jupm` on Hero.");
  });

  test("scripts see the node's sound names, and print them as this.audio", () => {
    const hero = withSounds(node("Sprite", "Hero"), ["jump", "coin"]);
    const program = b.program({
      scripts: [
        b.onKey("J", [
          b.playSound(b.text("jump")),
          b.playSound(b.text("coin"), true),
          b.stopSound(b.text("jump")),
        ]),
      ],
    });
    const root = script(hero, program);
    const { project } = run(root);
    const info = sceneInfo(project, project.scenes[0], root);
    expect(info.nodes.Hero!.sounds).toEqual(["jump", "coin"]);
    expect(info.nodes.Hero!.props).not.toHaveProperty(["audio.sounds"]);
    const { code } = printTypeScript(program, undefined, info, { className: "Hero" });
    expect(code).toContain(
      '    this.audio.play("jump");\n    await this.audio.playUntilDone("coin");\n    this.audio.stop("jump");',
    );
  });

  test("a sound is kept as JSON, and missing parts read as defaults", () => {
    expect(parseSound('{"name":"jump"}')).toEqual({
      name: "jump",
      sound: "",
      intro: "",
      volume: 100,
      speed: 1,
      bus: "Effects",
      loop: false,
      autoplay: false,
      sceneOnly: true,
      overlap: false,
    });
    expect(parseSound("not json").name).toBe("not json");
    expect(nextSoundName([formatSound(parseSound('{"name":"sound"}'))])).toBe("sound2");
  });
});
