import type { PropValue, SceneNode } from "./model.ts";

const finite = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;

const round = (n: number) => Math.round(n * 1000) / 1000;

const fpsOf = (props: Record<string, PropValue>) => Math.max(0, Number(props.fps ?? 8)) || 8;

/** When each frame starts: from `times`, or evenly at `fps` for frames that haven't been given one. */
export function frameTimes(props: Record<string, PropValue>): number[] {
  const count = Array.isArray(props.frames) ? props.frames.length : 0;
  const times = Array.isArray(props.times) ? props.times : [];
  const fps = fpsOf(props);
  return Array.from({ length: count }, (_, i) => {
    const t = times[i] === undefined || times[i] === "" ? NaN : Number(times[i]);
    return Number.isFinite(t) ? Math.max(0, t) : round(i / fps);
  });
}

/** The `times` prop that starts each frame at these times. */
export const formatTimes = (times: number[]): string[] =>
  times.map((t) => String(Math.max(0, round(t))));

/** How long the last frame shows: as long as the one before it, or one frame at `fps`. */
function lastFrameLength(starts: number[], props: Record<string, PropValue>) {
  const times = starts.toSorted((a, b) => a - b);
  const n = times.length;
  if (n >= 2) return Math.max(0, times[n - 1]! - times[n - 2]!);
  return 1 / fpsOf(props);
}

/** How long an animation runs: its `length`, or else until its last frame has shown, its last layer key or its last event. */
export function lengthOf(props: Record<string, PropValue>): number {
  const set = Number(props.length);
  if (set > 0) return set;
  const times = frameTimes(props);
  const framesEnd = times.length ? Math.max(...times) + lastFrameLength(times, props) : 0;
  const layersLast = Math.max(0, ...layersOf(props).flatMap((l) => l.keys.map((k) => k.time)));
  const eventsLast = Math.max(0, ...eventsOf(props).map((e) => e.time));
  return round(Math.max(framesEnd, layersLast, eventsLast));
}

/** Which frame shows at `time`: the last one that has started. */
export function frameAt(times: number[], time: number): number {
  let shown = 0;
  times.forEach((start, i) => {
    if (start <= time + 1e-9 && start >= (times[shown] ?? 0)) shown = i;
  });
  return shown;
}

/** Times spread evenly from the first to where the last would end, keeping their order. */
export function spaceEvenly(times: number[], end: number): number[] {
  if (times.length < 2) return times;
  const order = times.map((t, i) => ({ t, i })).sort((a, b) => a.t - b.t);
  const start = order[0]!.t;
  const step = (end - start) / times.length;
  const out = [...times];
  order.forEach(({ i }, rank) => (out[i] = round(start + rank * step)));
  return out;
}

const parseItem = (item: string): Record<string, unknown> | null => {
  try {
    const raw: unknown = JSON.parse(item);
    return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/**
 * A picture drawn over the sprite that changes on its own keys, like eyes that blink, so every
 * frame doesn't need its own drawing. Kept in the Animation's `layers` prop, one JSON item each.
 */
export interface ImageLayer {
  name: string;
  /** From each key's time on, the layer shows its image; an empty image shows nothing. */
  keys: { time: number; image: string }[];
}

export function parseLayer(item: string): ImageLayer | null {
  const r = parseItem(item);
  if (!r || typeof r.name !== "string") return null;
  const keys = (Array.isArray(r.keys) ? r.keys : []).flatMap((k) => {
    if (!k || typeof k !== "object") return [];
    const key = k as Record<string, unknown>;
    return [
      {
        time: Math.max(0, finite(key.time, 0)),
        image: typeof key.image === "string" ? key.image : "",
      },
    ];
  });
  return { name: r.name, keys: keys.sort((a, b) => a.time - b.time) };
}

export const formatLayer = (layer: ImageLayer): string =>
  JSON.stringify({
    name: layer.name,
    keys: [...layer.keys]
      .sort((a, b) => a.time - b.time)
      .map((k) => ({ time: round(k.time), image: k.image })),
  });

export function layersOf(props: Record<string, PropValue>): ImageLayer[] {
  const items = Array.isArray(props.layers) ? props.layers : [];
  return items.flatMap((item) => parseLayer(item) ?? []);
}

/** The layer's picture at `time`: the last key's that has started, or nothing before the first. */
export function imageAt(layer: ImageLayer, time: number): string {
  let image = "";
  for (const key of layer.keys) if (key.time <= time + 1e-9) image = key.image;
  return image;
}

/** Every picture a layer can show, so they can all be loaded before they're needed. */
export const layerImages = (layer: ImageLayer) => [
  ...new Set(layer.keys.map((k) => k.image).filter(Boolean)),
];

/** A named marker on an animation's timeline: as playback passes it, the Sprite sends `animationEvent`. */
export interface AnimationEvent {
  name: string;
  time: number;
}

export function parseEvent(item: string): AnimationEvent | null {
  const r = parseItem(item);
  if (!r || typeof r.name !== "string") return null;
  return { name: r.name, time: Math.max(0, finite(r.time, 0)) };
}

export const formatEvent = (event: AnimationEvent): string =>
  JSON.stringify({ name: event.name, time: round(event.time) });

/** An Animation's events, in time order. */
export function eventsOf(props: Record<string, PropValue>): AnimationEvent[] {
  const items = Array.isArray(props.events) ? props.events : [];
  return items.flatMap((item) => parseEvent(item) ?? []).sort((a, b) => a.time - b.time);
}

/** The names of every event in a Sprite's animations, for the event block's dropdown. */
export const eventNames = (sprite: SceneNode) => [
  ...new Set(
    sprite.children
      .flatMap((c) => (c.type === "Animation" ? eventsOf(c.props) : []))
      .map((e) => e.name),
  ),
];

// However long a tick is, a looping animation's events fire for at most this many passes.
const MAX_PASSES = 4;

/**
 * The events playback passes going from `from` to `to` seconds of play (not wrapped by the loop),
 * in order: after `from`, up to and including `to`. A `from` below 0 takes in events at the start.
 */
export function eventsBetween(
  events: readonly AnimationEvent[],
  from: number,
  to: number,
  length: number,
  loop: boolean,
): AnimationEvent[] {
  if (!events.length || to <= from) return [];
  if (!loop || length <= 0) {
    const end = Math.min(to, Math.max(length, 0));
    return events.filter((e) => e.time > from && e.time <= end);
  }
  const out: AnimationEvent[] = [];
  const last = Math.floor(to / length);
  const first = Math.max(Math.floor(Math.max(from, 0) / length), last - MAX_PASSES + 1);
  for (let pass = first; pass <= last; pass++)
    for (const e of events) {
      const at = pass * length + e.time;
      if (at > from && at <= to) out.push(e);
    }
  return out;
}

/** Where in the animation `elapsed` seconds lands, and whether a non-looping one has finished. */
export function playhead(elapsed: number, length: number, loop: boolean) {
  if (length <= 0) return { time: 0, done: !loop };
  if (loop) return { time: elapsed % length, done: false };
  return { time: Math.min(elapsed, length), done: elapsed >= length };
}

/** The animations this one plays on top of (its `playsOver`). */
export function overlaysOf(anim: { props: Record<string, PropValue> }): string[] {
  const over = anim.props.playsOver;
  return Array.isArray(over) ? over.filter(Boolean) : [];
}

/** What the renderer needs of one of a Sprite's animations. */
export interface SpriteAnimation {
  name: string;
  frames: string[];
  layers: ImageLayer[];
  times: number[];
  length: number;
  loop: boolean;
  /** The animations it plays on top of. */
  over: string[];
}

/** Every Animation inside a Sprite that has pictures or picture layers. */
export function spriteAnimations(node: SceneNode): SpriteAnimation[] {
  return node.children.flatMap((c) => {
    if (c.type !== "Animation" || c.props.enabled === false) return [];
    const frames = Array.isArray(c.props.frames) ? c.props.frames.filter(Boolean) : [];
    const layers = layersOf(c.props).filter((l) => layerImages(l).length);
    if (!frames.length && !layers.length) return [];
    return [
      {
        name: c.name,
        frames,
        layers,
        times: frameTimes(c.props),
        length: lengthOf(c.props),
        loop: c.props.loop !== false,
        over: overlaysOf(c),
      },
    ];
  });
}

/**
 * A live-only value on an animating Sprite: which overlay frames and layer pictures show, one key
 * per line. The game sets it only when one of them changes, so it doesn't commit every tick.
 */
export const SHOWN = "~shown";

export const frameKey = (anim: string, i: number) => `${anim}/${i}`;
export const layerKey = (anim: string, layer: number, image: string) => `${anim}#${layer}/${image}`;

/**
 * The overlay frames and layer pictures that show `time` seconds into `current`, with the
 * animations that play over it `overlayTime` seconds into their own clock. The current
 * animation's frame is the Sprite's `step`, so it isn't here.
 */
export function shownAt(
  animations: readonly SpriteAnimation[],
  current: string,
  time: number,
  overlayTime: number,
): string {
  const keys: string[] = [];
  for (const a of animations) {
    const over = a.name !== current && a.over.includes(current);
    if (a.name !== current && !over) continue;
    const t = over ? playhead(overlayTime, a.length, a.loop).time : time;
    if (over && a.frames.length) keys.push(frameKey(a.name, frameAt(a.times, t)));
    a.layers.forEach((layer, n) => {
      const image = imageAt(layer, t);
      if (image) keys.push(layerKey(a.name, n, image));
    });
  }
  return keys.join("\n");
}

/** The Sprite's animation props `time` seconds into `anim`, as the Animation panel shows it. */
export function poseAt(
  sprite: SceneNode,
  anim: SceneNode,
  time: number,
): Record<string, PropValue> {
  return {
    animation: anim.name,
    step: frameAt(frameTimes(anim.props), time),
    [SHOWN]: shownAt(spriteAnimations(sprite), anim.name, time, time),
  };
}
