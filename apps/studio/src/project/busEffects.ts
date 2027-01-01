/** What a bus does to its sound after its volume; an effect that's off has no field. */
export interface BusEffects {
  /** The highest pitch it lets through, in Hz: lower sounds more muffled. */
  lowPass?: number;
  /** Percent of the sound that echoes like in a big room. */
  reverb?: number;
  /** Makes loud sounds quieter, so many at once don't distort. */
  compressor?: boolean;
}

export const LOW_PASS_MIN = 100;
export const LOW_PASS_MAX = 20_000;

const within = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** The effects in a saved bus, without the ones that are off or don't make sense. */
export function busEffects(raw: {
  lowPass?: unknown;
  reverb?: unknown;
  compressor?: unknown;
}): BusEffects {
  const { lowPass, reverb, compressor } = raw;
  return {
    ...(typeof lowPass === "number" &&
      lowPass < LOW_PASS_MAX && { lowPass: within(lowPass, LOW_PASS_MIN, LOW_PASS_MAX) }),
    ...(typeof reverb === "number" && reverb > 0 && { reverb: within(reverb, 0, 100) }),
    ...(compressor === true && { compressor: true }),
  };
}

/** The effects as text that's the same whenever they sound the same. */
export const effectsKey = (fx: BusEffects) =>
  `${fx.lowPass ?? ""}/${fx.reverb ?? ""}/${fx.compressor ? 1 : 0}`;

const ROOM_SECONDS = 1.8;

function roomSound(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.round(ctx.sampleRate * ROOM_SECONDS);
  const room = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = room.getChannelData(channel);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  return room;
}

export interface EffectChain {
  first: AudioNode;
  last: AudioNode;
  /** Takes in new amounts without a break in the sound; false when it needs a new chain. */
  update(fx: BusEffects): boolean;
  drop(): void;
}

const shape = (fx: BusEffects) =>
  `${fx.lowPass !== undefined}/${fx.reverb !== undefined}/${!!fx.compressor}`;

/** Low-pass, then reverb, then the compressor, with only the ones that are on; null with none. */
export function effectChain(ctx: BaseAudioContext, fx: BusEffects): EffectChain | null {
  const nodes: AudioNode[] = [];
  const sets: ((fx: BusEffects) => void)[] = [];
  const glide = (param: AudioParam, value: number) =>
    param.setTargetAtTime(value, ctx.currentTime, 0.015);
  let first: AudioNode | undefined;
  let last: AudioNode | undefined;
  const add = (into: AudioNode, out = into) => {
    last?.connect(into);
    first ??= into;
    last = out;
  };
  if (fx.lowPass !== undefined) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = fx.lowPass;
    nodes.push(filter);
    sets.push((next) => glide(filter.frequency, next.lowPass!));
    add(filter);
  }
  if (fx.reverb !== undefined) {
    const [into, wet, out] = [ctx.createGain(), ctx.createGain(), ctx.createGain()];
    const room = ctx.createConvolver();
    room.buffer = roomSound(ctx);
    wet.gain.value = fx.reverb / 100;
    into.connect(out);
    into.connect(room);
    room.connect(wet);
    wet.connect(out);
    nodes.push(into, room, wet, out);
    sets.push((next) => glide(wet.gain, next.reverb! / 100));
    add(into, out);
  }
  if (fx.compressor) {
    const compressor = ctx.createDynamicsCompressor();
    nodes.push(compressor);
    add(compressor);
  }
  if (!first || !last) return null;
  const made = shape(fx);
  return {
    first,
    last,
    update: (next) => {
      if (shape(next) !== made) return false;
      for (const set of sets) set(next);
      return true;
    },
    drop: () => {
      for (const node of nodes) node.disconnect();
    },
  };
}
