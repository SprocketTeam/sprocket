import { memoryStorage } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import type { AudioHost, SoundSpec } from "../src/project/audio.ts";
import { expandTree } from "../src/project/instances.ts";
import { allNodes } from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { SONGS } from "../src/project/games/rhythmCode.ts";
import { TEMPLATES } from "../src/project/templates.ts";

function fakeAudio() {
  const playing = new Map<string, { spec: SoundSpec; ended: () => void }>();
  const audio: AudioHost = {
    play: (voice, spec, ended) => void playing.set(voice, { spec, ended }),
    mix: () => {},
    stop: (voice) => void playing.delete(voice),
    stopAll: () => playing.clear(),
    pause: () => {},
    busVolume: () => {},
  };
  const sounds = () => [...playing.values()].map((p) => p.spec.sound.replace(/.*rhythm-/, ""));
  return { audio, playing, sounds };
}

const LANES = [
  ["D", "ArrowLeft"],
  ["F", "ArrowDown"],
  ["J", "ArrowUp"],
  ["K", "ArrowRight"],
];
const LINE = 440;
const FRAME = 1 / 60;

/** Every note of a song, with the second it's due. */
const notesOf = (song: number) =>
  SONGS[song]!.bars.flatMap((bar, b) =>
    bar
      .split("")
      .flatMap((lane, step) =>
        lane === "."
          ? []
          : [{ lane: Number(lane), time: ((b * 8 + step) * 30) / SONGS[song]!.bpm, step }],
      ),
  );

function play(storage = memoryStorage()) {
  const held = new Set<string>();
  const lines: string[] = [];
  const speakers = fakeAudio();
  const project = TEMPLATES.find((t) => t.id === "rhythm")!.make();
  const session = new AppSession(project, {
    storage: () => storage,
    print: (_node, _script, text) => lines.push(text),
    error: (_node, _script, message) => lines.push(`error: ${message}`),
    info: (message) => lines.push(`info: ${message}`),
    keyDown: (key) => held.has(key),
    audio: speakers.audio,
  });
  expect(session.problems).toEqual([]);
  expect(session.run()).toBe(true);
  const tick = (frames = 1) => {
    for (let i = 0; i < frames; i++) session.tick(FRAME);
  };
  tick(2);
  const nodes = () => allNodes(expandTree(project, session.tree).root);
  const prop = (name: string, p: string) =>
    session.prop(nodes().find((n) => n.name === name)!.id, p);
  const stats = (name: string) =>
    session.runtimes.find((r) => r.node.name === "Stats")!.runtime.readGlobal(name);
  const click = (name: string, nth = 0) => {
    session.press(name, "", nodes().filter((n) => n.name === name)[nth]!.id);
    tick(2);
  };
  const start = (song = 0) => {
    click("PlayButton");
    click("StartButton", song);
    expect(session.playing?.name).toBe("Game");
  };
  const until = (time: number) => {
    for (let i = 0; i < 6000 && Number(stats("time")) < time - 1e-6; i++) tick();
    expect(Number(stats("time"))).toBeGreaterThanOrEqual(time - 1e-6);
  };
  const tap = (key: string) => {
    held.add(key);
    tick(2);
    held.delete(key);
    tick();
  };
  const press = (key: string) => session.keys.filter((k) => k.key === key).forEach((k) => k.fire());
  const toResults = () => {
    for (let i = 0; i < 6000 && session.playing?.name !== "Results"; i++) tick();
    expect(session.playing?.name).toBe("Results");
    tick(2);
  };
  const spawned = () => nodes().filter((n) => n.instance && n.name === "Note");
  return {
    ...speakers,
    session,
    held,
    lines,
    tick,
    prop,
    stats,
    click,
    start,
    until,
    tap,
    press,
    toResults,
    spawned,
  };
}

// Whole songs play tick by tick, which can pass 5 seconds when every test file runs at once.
describe("Rhythm template", { timeout: 20_000 }, () => {
  test.each(SONGS.map((song, i) => [song.name, i] as const))("%s can be played by hand", (_, i) => {
    const song = SONGS[i]!;
    for (const bar of song.bars) expect(bar).toMatch(/^[1-4.]{8}$/);
    const notes = notesOf(i);
    // The hit windows of two notes in one lane never overlap, and there's time to get ready.
    for (let lane = 1; lane <= 4; lane++) {
      const times = notes.filter((n) => n.lane === lane).map((n) => n.time);
      for (let n = 1; n < times.length; n++) expect(times[n]! - times[n - 1]!).toBeGreaterThan(0.4);
    }
    expect(notes[0]!.time).toBeGreaterThan(1.6);
  });

  test("the song starts once, exactly when the clock is at 0", () => {
    const { start, tick, stats, sounds, prop, lines } = play();
    start();
    expect(prop("CountText", "text")).toBe("4");
    expect(sounds()).not.toContain("popCity");
    let ticks = 0;
    while (!sounds().includes("popCity")) {
      tick();
      expect(++ticks).toBeLessThan(200);
    }
    expect(stats("time")).toBe(0);
    expect(prop("CountText", "visible")).toBe(false);
    tick(60);
    expect(Number(stats("time"))).toBeCloseTo(1);
    expect(sounds().filter((s) => s === "popCity")).toHaveLength(1);
    expect(lines).toEqual([]);
  });

  test("each note is on the line at its beat, and the same speed all the way", () => {
    const { start, until, stats, spawned, session, lines } = play();
    start();
    for (const note of notesOf(0).slice(0, 12)) {
      until(note.time - 0.5);
      const x = 255 + note.lane * 90;
      const first = () =>
        spawned()
          .filter((n) => session.prop(n.id, "x") === x)
          .map((n) => Number(session.prop(n.id, "y")))
          .sort((a, b) => b - a)
          .find((y) => y <= LINE + 8)!;
      for (const early of [0.5, 0.25, 0]) {
        until(note.time - early);
        const off = Number(stats("time")) - note.time;
        expect(first()).toBeCloseTo(LINE + off * 300, 3);
      }
    }
    expect(lines).toEqual([]);
  });

  test("a press on the beat is Perfect, a little off is Good, and both score", () => {
    const { start, until, tap, stats, prop, tick, lines } = play();
    start();
    const [a, b, c] = notesOf(0);
    until(a!.time);
    tap(LANES[a!.lane - 1]![0]!);
    expect(stats("perfect")).toBe(1);
    expect(stats("score")).toBe(100);
    expect(prop("HitWord", "text")).toBe("Perfect");
    until(b!.time + 0.08);
    tap(LANES[b!.lane - 1]![1]!);
    expect(stats("good")).toBe(1);
    expect(stats("score")).toBe(150);
    expect(prop("HitWord", "text")).toBe("Good");
    until(c!.time - 0.12);
    tap(LANES[c!.lane - 1]![0]!);
    expect(stats("good")).toBe(2);
    tick(30);
    expect(stats("combo")).toBe(3);
    expect(stats("miss")).toBe(0);
    expect(lines).toEqual([]);
  });

  test("the wrong lane, a press too early, or a key held down doesn't hit", () => {
    const { start, until, tap, stats, held, prop, spawned, tick } = play();
    start();
    const [a, b] = notesOf(0);
    until(a!.time - 0.2);
    tap(LANES[a!.lane - 1]![0]!);
    until(a!.time - 0.03);
    tap(LANES[a!.lane % 4]![0]!);
    held.add(LANES[b!.lane - 1]![0]!);
    until(b!.time + 0.2);
    expect(stats("perfect")).toBe(0);
    expect(stats("good")).toBe(0);
    expect(stats("miss")).toBe(2);
    expect(prop("HitWord", "text")).toBe("Miss");
    tick(30);
    expect(spawned().every((n) => n.name === "Note")).toBe(true);
  });

  test.each([0, 1])(
    "song %i played perfectly gets every note, and saves the best score",
    (song) => {
      const { start, until, held, tick, stats, prop, toResults, click, session, lines } = play();
      start(song);
      const notes = notesOf(song);
      for (const note of notes) {
        until(note.time);
        const key = LANES[note.lane - 1]![0]!;
        held.add(key);
        tick(2);
        held.delete(key);
      }
      toResults();
      expect(prop("PerfectCount", "text")).toBe(String(notes.length));
      expect(prop("MissCount", "text")).toBe("0");
      expect(prop("ComboCount", "text")).toBe(String(notes.length));
      expect(prop("BestText", "text")).toBe("New best");
      const best = Number(stats("score"));
      expect((stats("best") as unknown as number[])[song]).toBe(best);
      click("PlayAgainButton");
      expect(session.playing?.name).toBe("Game");
      expect(stats("score")).toBe(0);
      toResults();
      expect(prop("MissCount", "text")).toBe(String(notes.length));
      expect(prop("BestText", "text")).toBe(`Best: ${best}`);
      expect(lines).toEqual([]);
    },
  );

  test("the best score of each song is there in the next run", () => {
    const storage = memoryStorage();
    const first = play(storage);
    first.start(1);
    const [note] = notesOf(1);
    first.until(note!.time);
    first.tap(LANES[note!.lane - 1]![0]!);
    first.toResults();
    const next = play(storage);
    expect(next.stats("best")).toEqual([0, 100]);
    next.start(1);
    expect(next.prop("BestText", "text")).toBe("100");
  });

  test("pausing holds the clock and the notes, and restart and quit work", () => {
    const { start, until, press, stats, tick, prop, spawned, session, click, sounds } = play();
    start();
    until(2);
    press("Escape");
    const time = stats("time");
    const places = () => spawned().map((n) => session.prop(n.id, "y"));
    const before = places();
    expect(before.length).toBeGreaterThan(0);
    tick(60);
    expect(prop("PauseMenu", "visible")).toBe(true);
    expect(stats("time")).toBe(time);
    expect(places()).toEqual(before);
    press("P");
    tick(6);
    expect(Number(stats("time"))).toBeCloseTo(Number(time) + 0.1);
    press("P");
    click("RestartButton");
    expect(Number(stats("time"))).toBeLessThan(0);
    expect(sounds()).not.toContain("popCity");
    press("P");
    click("QuitButton");
    expect(session.playing?.name).toBe("Menu");
  });

  test("the game ends with the song, even if the clock fell behind", () => {
    const { start, until, playing, tick, session } = play();
    start();
    until(3);
    [...playing.values()].find((p) => p.spec.sound.includes("popCity"))!.ended();
    tick(2);
    expect(session.playing?.name).toBe("Results");
  });
});
