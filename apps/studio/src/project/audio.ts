import { assetIdOf, getAssetBytes } from "./assets.ts";
import { effectChain, type BusEffects, type EffectChain } from "./busEffects.ts";
import { MASTER } from "./buses.ts";

export { MASTER };

// Audio modifiers play through here: Web Audio, so an intro hands over to its
// loop with no gap, speed and volume change smoothly while playing, and each bus has its own volume.

export interface SoundSpec {
  sound: string;
  intro: string;
  loop: boolean;
  volume: number;
  speed: number;
  bus: string;
}

/** What the running game asks of the speakers; tests use a silent one. */
export interface AudioHost {
  /** Starts a voice; `began` runs once it's heard, and `ended` once it reaches the end without looping. */
  play(voice: string, spec: SoundSpec, ended: () => void, began?: () => void): void;
  /** Volume (percent) and speed for a playing voice. */
  mix(voice: string, volume: number, speed: number): void;
  /** How far a voice has played, in seconds of sound, its intro included. */
  time?(voice: string): number;
  stop(voice: string): void;
  stopAll(): void;
  /** Holds every voice but the ones in `keep`, or lets them all go on. */
  pause(paused: boolean, keep: ReadonlySet<string>): void;
  /** A bus's volume in percent. */
  busVolume(bus: string, volume: number): void;
  /** The bus a bus plays into; Master's is empty. */
  routeBus?(bus: string, output: string): void;
  busEffects?(bus: string, effects: BusEffects): void;
}

export const silentAudio: AudioHost = {
  play: () => {},
  mix: () => {},
  stop: () => {},
  stopAll: () => {},
  pause: () => {},
  busVolume: () => {},
};

interface Voice {
  gain: GainNode;
  intro: AudioBuffer | null;
  main: AudioBuffer | null;
  loop: boolean;
  speed: number;
  /** Where in the intro-then-main timeline it was at `anchor`, in seconds of sound. */
  at: number;
  anchor: number;
  sources: AudioBufferSourceNode[];
  held: boolean;
  ended: () => void;
  /** Bumped each time its sources are replaced, so an old source's end is ignored. */
  run: number;
}

const FADE = 0.015;
/** How long after a run its decoded sounds stay ready; a minute of stereo takes about 23 MB. */
const KEEP_SOUNDS_MS = 30_000;

export class WebAudio implements AudioHost {
  private ctx: AudioContext | null = null;
  private buses = new Map<string, GainNode>();
  private busLevels = new Map<string, number>();
  private busOutputs = new Map<string, string>();
  private effects = new Map<string, BusEffects>();
  private chains = new Map<string, EffectChain>();
  private meters = new Map<string, AnalyserNode>();
  private samples: Float32Array<ArrayBuffer> | null = null;
  private voices = new Map<string, Voice>();
  /** Voices waiting on their sounds to load. */
  private loading = new Map<string, number>();
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private plays = 0;
  private resting: ReturnType<typeof setTimeout>[] = [];

  constructor(private readonly workspace: () => string) {}

  private context(): AudioContext {
    if (!this.ctx) this.ctx = new AudioContext();
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  private bus(name: string): GainNode {
    let node = this.buses.get(name);
    if (!node) {
      const ctx = this.context();
      node = ctx.createGain();
      node.gain.value = (this.busLevels.get(name) ?? 100) / 100;
      this.buses.set(name, node);
      const meter = ctx.createAnalyser();
      meter.fftSize = 512;
      node.connect(meter);
      this.meters.set(name, meter);
      this.connectBus(name, node);
    }
    return node;
  }

  private connectBus(name: string, node: GainNode) {
    const output = name === MASTER ? "" : this.busOutputs.get(name) || MASTER;
    const next = output ? this.bus(output) : this.context().destination;
    this.chains.get(name)?.drop();
    const chain = effectChain(this.context(), this.effects.get(name) ?? {});
    if (chain) {
      this.chains.set(name, chain);
      node.connect(chain.first);
      chain.last.connect(next);
    } else {
      this.chains.delete(name);
      node.connect(next);
    }
  }

  busEffects(bus: string, effects: BusEffects) {
    this.effects.set(bus, effects);
    const chain = this.chains.get(bus);
    if (chain ? !chain.update(effects) : Object.keys(effects).length) this.reconnect(bus);
  }

  routeBus(bus: string, output: string) {
    if ((this.busOutputs.get(bus) ?? MASTER) === (output || MASTER)) return;
    this.busOutputs.set(bus, output);
    this.reconnect(bus);
  }

  private reconnect(bus: string) {
    const node = this.buses.get(bus);
    if (!node) return;
    node.disconnect();
    const meter = this.meters.get(bus);
    if (meter) node.connect(meter);
    this.connectBus(bus, node);
  }

  /** How loud each bus is right now, 0 to 1, for the Mixer's meters. */
  levels(): Map<string, number> {
    const out = new Map<string, number>();
    for (const [name, meter] of this.meters) {
      if (!this.samples || this.samples.length !== meter.fftSize)
        this.samples = new Float32Array(meter.fftSize);
      meter.getFloatTimeDomainData(this.samples);
      let peak = 0;
      for (const v of this.samples) peak = Math.max(peak, Math.abs(v));
      out.set(name, Math.min(1, peak));
    }
    return out;
  }

  private buffer(ref: string): Promise<AudioBuffer | null> {
    const id = assetIdOf(ref);
    if (!id) return Promise.resolve(null);
    const key = `${this.workspace()}:${id}`;
    let found = this.buffers.get(key);
    if (!found) {
      found = getAssetBytes(this.workspace(), id)
        .then((blob) => blob?.arrayBuffer())
        .then((bytes) => (bytes ? this.context().decodeAudioData(bytes) : null))
        .catch(() => null);
      this.buffers.set(key, found);
    }
    return found;
  }

  /** Decodes sounds before they first play, so they start at once. */
  async prepare(refs: Iterable<string>) {
    await Promise.all([...refs].map((ref) => this.buffer(ref)));
  }

  play(voice: string, spec: SoundSpec, ended: () => void, began?: () => void) {
    this.stop(voice);
    this.wake();
    const ticket = ++this.plays;
    this.loading.set(voice, ticket);
    const ctx = this.context();
    void Promise.all([this.buffer(spec.intro), this.buffer(spec.sound)]).then(([intro, main]) => {
      if (this.loading.get(voice) !== ticket) return;
      this.loading.delete(voice);
      if (!intro && !main) return ended();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(Math.max(0, spec.volume) / 100, ctx.currentTime, FADE / 3);
      gain.connect(this.bus(spec.bus));
      const v: Voice = {
        gain,
        intro,
        main,
        loop: spec.loop,
        speed: Math.max(0.05, spec.speed),
        at: 0,
        anchor: ctx.currentTime,
        sources: [],
        held: false,
        ended,
        run: 0,
      };
      this.voices.set(voice, v);
      this.schedule(voice, v);
      began?.();
    });
  }

  /** Starts sources from `v.at` on: the rest of the intro, then the main sound. */
  private schedule(id: string, v: Voice) {
    const ctx = this.context();
    for (const s of v.sources) s.stop();
    const run = ++v.run;
    v.sources = [];
    v.anchor = ctx.currentTime;
    const introLength = v.intro?.duration ?? 0;
    let when = ctx.currentTime;
    const start = (buffer: AudioBuffer, offset: number, loop: boolean, last: boolean) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = loop;
      src.playbackRate.value = v.speed;
      src.connect(v.gain);
      src.start(when, loop ? offset % buffer.duration : offset);
      if (last && !loop)
        src.onended = () => {
          if (v.run !== run || v.held || this.voices.get(id) !== v) return;
          this.voices.delete(id);
          v.gain.disconnect();
          v.ended();
        };
      v.sources.push(src);
      return src;
    };
    if (v.intro && v.at < introLength) {
      start(v.intro, v.at, false, !v.main);
      when += (introLength - v.at) / v.speed;
    }
    if (v.main) start(v.main, Math.max(0, v.at - introLength), v.loop, true);
  }

  /** Where the voice has got to now, in seconds of sound. */
  private position(v: Voice) {
    const ctx = this.context();
    return v.at + (ctx.currentTime - v.anchor) * v.speed;
  }

  time(voice: string) {
    const v = this.voices.get(voice);
    return v ? (v.held ? v.at : this.position(v)) : 0;
  }

  mix(voice: string, volume: number, speed: number) {
    const v = this.voices.get(voice);
    if (!v) return;
    const ctx = this.context();
    v.gain.gain.setTargetAtTime(Math.max(0, volume) / 100, ctx.currentTime, FADE);
    const next = Math.max(0.05, speed);
    if (next === v.speed || v.held) return;
    v.at = this.position(v);
    v.speed = next;
    // Mid-intro, the loop's start moves; after it, the speed just changes.
    if (v.intro && v.at < v.intro.duration) this.schedule(voice, v);
    else {
      v.anchor = ctx.currentTime;
      for (const s of v.sources) s.playbackRate.setValueAtTime(next, ctx.currentTime);
    }
  }

  stop(voice: string) {
    this.loading.delete(voice);
    const v = this.voices.get(voice);
    if (!v) return;
    this.voices.delete(voice);
    v.run++;
    const ctx = this.context();
    v.gain.gain.setTargetAtTime(0, ctx.currentTime, FADE / 3);
    for (const s of v.sources) s.stop(ctx.currentTime + FADE * 2);
    setTimeout(() => v.gain.disconnect(), 100);
  }

  stopAll() {
    for (const id of [...this.voices.keys(), ...this.loading.keys()]) this.stop(id);
  }

  private wake() {
    for (const timer of this.resting.splice(0)) clearTimeout(timer);
  }

  /** The run is over: the speakers stop once the sounds fade, and the decoded sounds go later. */
  rest() {
    this.stopAll();
    this.wake();
    this.resting = [
      setTimeout(() => void this.ctx?.suspend(), 200),
      setTimeout(() => this.buffers.clear(), KEEP_SOUNDS_MS),
    ];
  }

  /** Lets go of the speakers for good. */
  close() {
    this.stopAll();
    this.wake();
    this.buffers.clear();
    void this.ctx?.close();
    this.ctx = null;
  }

  pause(paused: boolean, keep: ReadonlySet<string>) {
    for (const [id, v] of this.voices) {
      if (keep.has(id) || v.held === paused) continue;
      if (paused) {
        v.at = this.position(v);
        v.held = true;
        v.run++;
        for (const s of v.sources) s.stop();
        v.sources = [];
      } else {
        v.held = false;
        this.schedule(id, v);
      }
    }
  }

  busVolume(bus: string, volume: number) {
    this.busLevels.set(bus, volume);
    const node = this.buses.get(bus);
    if (node && this.ctx) node.gain.setTargetAtTime(volume / 100, this.ctx.currentTime, FADE);
  }
}
