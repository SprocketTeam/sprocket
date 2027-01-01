import { describe, expect, test } from "vite-plus/test";
import { effectChain } from "../src/project/busEffects.ts";
import { formatBus, parseBus, projectBuses } from "../src/project/buses.ts";
import { migrateProject } from "../src/project/migrate.ts";
import { createNode } from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { silentAudio } from "../src/project/audio.ts";
import { oneScene } from "./project.ts";

const OLD = ["Master", "Music"].map((name) =>
  JSON.stringify({
    name,
    volume: 80,
    mute: false,
    solo: false,
    output: name === "Master" ? "" : "Master",
  }),
);

/** Just enough of Web Audio to see what's connected to what. */
function fakeContext() {
  const wires: string[] = [];
  const make = (kind: string) => () => {
    const param = () => ({
      value: 0,
      setTargetAtTime(v: number) {
        this.value = v;
      },
    });
    return {
      kind,
      gain: param(),
      frequency: param(),
      connect: (to: { kind: string }) => wires.push(`${kind}>${to.kind}`),
      disconnect: () => {},
    };
  };
  const ctx = {
    sampleRate: 100,
    currentTime: 0,
    createGain: make("gain"),
    createBiquadFilter: make("filter"),
    createConvolver: make("room"),
    createDynamicsCompressor: make("compressor"),
    createBuffer: (_: number, length: number) => ({
      getChannelData: () => new Float32Array(length),
    }),
  };
  return { ctx: ctx as unknown as BaseAudioContext, wires };
}

describe("bus effects", () => {
  test("a project from before effects opens with the same buses, all without effects", () => {
    const old = { ...oneScene(createNode("Group2D", "World"), "2d"), settings: { buses: OLD } };
    const project = migrateProject(old);
    expect(project.settings?.buses).toEqual(OLD);
    expect(projectBuses(project.settings)).toEqual(OLD.map((bus) => JSON.parse(bus)));
  });

  test("effects are kept in the saved bus, and ones that are off aren't", () => {
    const music = { ...parseBus(OLD[1]), lowPass: 800, reverb: 30, compressor: true };
    expect(parseBus(formatBus(music))).toEqual(music);
    expect(
      parseBus(formatBus({ ...music, lowPass: 20_000, reverb: 0, compressor: false })),
    ).toEqual(parseBus(OLD[1]));
    expect(parseBus(formatBus({ ...music, lowPass: 5, reverb: 900 }))).toMatchObject({
      lowPass: 100,
      reverb: 100,
    });
  });

  test("the chain has only the effects that are on, in order", () => {
    const { ctx, wires } = fakeContext();
    expect(effectChain(ctx, {})).toBeNull();
    const chain = effectChain(ctx, { lowPass: 800, reverb: 50, compressor: true })!;
    expect(chain.first).toMatchObject({ kind: "filter", frequency: { value: 800 } });
    expect(chain.last).toMatchObject({ kind: "compressor" });
    expect(wires).toEqual([
      "gain>gain",
      "gain>room",
      "room>gain",
      "gain>gain",
      "filter>gain",
      "gain>compressor",
    ]);
  });

  test("a new amount changes the chain in place, and turning one on or off needs a new chain", () => {
    const { ctx } = fakeContext();
    const chain = effectChain(ctx, { lowPass: 800 })!;
    expect(chain.update({ lowPass: 400 })).toBe(true);
    expect(chain.first).toMatchObject({ frequency: { value: 400 } });
    expect(chain.update({ lowPass: 400, reverb: 10 })).toBe(false);
    expect(chain.update({})).toBe(false);
  });

  test("a running game hears an effect changed in the Mixer", () => {
    const sent: [string, unknown][] = [];
    const project = {
      ...oneScene(createNode("Group2D", "World"), "2d"),
      settings: { buses: OLD },
    };
    const session = new AppSession(project, {
      print: () => {},
      error: () => {},
      info: () => {},
      audio: { ...silentAudio, busEffects: (bus, fx) => sent.push([bus, fx]) },
    });
    session.run();
    session.tick(0.016);
    expect(sent).toContainEqual(["Music", {}]);
    sent.length = 0;
    const music = formatBus({ ...parseBus(OLD[1]), reverb: 40 });
    session.update({ ...project, settings: { buses: [OLD[0]!, music] } });
    session.tick(0.016);
    expect(sent).toContainEqual(["Music", { reverb: 40 }]);
  });
});
