import {
  eventsOf,
  formatEvent,
  formatLayer,
  formatTimes,
  frameTimes,
  layersOf,
  spaceEvenly,
  type AnimationEvent,
  type ImageLayer,
} from "../../../project/keyframes.ts";
import type { PropValue } from "../../../project/model.ts";

/**
 * What the timeline shows of an Animation, with frames, layer keys and events addressed by id:
 * `frame:2`, `layer:1:3` (layer and index) and `event:0`.
 */
export interface Sheet {
  frames: string[];
  times: number[];
  layers: ImageLayer[];
  events: AnimationEvent[];
}

export function sheetOf(props: Record<string, PropValue>): Sheet {
  return {
    frames: Array.isArray(props.frames) ? props.frames : [],
    times: frameTimes(props),
    layers: layersOf(props),
    events: eventsOf(props),
  };
}

/** The Animation props that hold a sheet. */
export function propsOf(sheet: Sheet): Record<string, PropValue> {
  return {
    frames: sheet.frames,
    times: formatTimes(sheet.times),
    layers: sheet.layers.map(formatLayer),
    events: sheet.events.map(formatEvent),
  };
}

export const frameId = (i: number) => `frame:${i}`;
export const layerKeyId = (layer: number, i: number) => `layer:${layer}:${i}`;
export const eventId = (i: number) => `event:${i}`;

/** Every id on the sheet with its time. */
export function itemsOf(sheet: Sheet): { id: string; time: number }[] {
  return [
    ...sheet.times.map((time, i) => ({ id: frameId(i), time })),
    ...sheet.layers.flatMap((l, n) =>
      l.keys.map((k, i) => ({ id: layerKeyId(n, i), time: k.time })),
    ),
    ...sheet.events.map((e, i) => ({ id: eventId(i), time: e.time })),
  ];
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Sorts by time, saying where each old index went. */
function sortedWithMoves<T extends { time: number }>(items: T[]) {
  const order = items.map((item, i) => ({ item, i })).sort((a, b) => a.item.time - b.item.time);
  const to = new Map(order.map(({ i }, at) => [i, at]));
  return { items: order.map((o) => o.item), to };
}

/**
 * The sheet with the picked items moved by `delta` seconds (none before 0), and the picks'
 * ids after keys are sorted again. Frames keep their ids: their order is the frames list's.
 */
export function moveItems(sheet: Sheet, picked: ReadonlySet<string>, delta: number) {
  const at = (t: number) => Math.max(0, round(t + delta));
  const next = new Set<string>();
  const times = sheet.times.map((t, i) => {
    if (!picked.has(frameId(i))) return t;
    next.add(frameId(i));
    return at(t);
  });
  const layers = sheet.layers.map((layer, n) => {
    const moved = layer.keys.map((k, i) =>
      picked.has(layerKeyId(n, i)) ? { ...k, time: at(k.time) } : k,
    );
    const { items, to } = sortedWithMoves(moved);
    layer.keys.forEach(
      (_, i) => picked.has(layerKeyId(n, i)) && next.add(layerKeyId(n, to.get(i)!)),
    );
    return { ...layer, keys: items };
  });
  const moved = sheet.events.map((e, i) =>
    picked.has(eventId(i)) ? { ...e, time: at(e.time) } : e,
  );
  const { items: events, to } = sortedWithMoves(moved);
  sheet.events.forEach((_, i) => picked.has(eventId(i)) && next.add(eventId(to.get(i)!)));
  return { sheet: { ...sheet, times, layers, events }, picked: next };
}

/**
 * The sheet while the picked items are dragged by `delta` seconds: like `moveItems`, but nothing is
 * sorted, so every id still names the same item until the drag ends.
 */
export function shiftItems(sheet: Sheet, picked: ReadonlySet<string>, delta: number): Sheet {
  const at = (t: number, id: string) => (picked.has(id) ? Math.max(0, round(t + delta)) : t);
  return {
    ...sheet,
    times: sheet.times.map((t, i) => at(t, frameId(i))),
    layers: sheet.layers.map((l, n) => ({
      ...l,
      keys: l.keys.map((k, i) => ({ ...k, time: at(k.time, layerKeyId(n, i)) })),
    })),
    events: sheet.events.map((e, i) => ({ ...e, time: at(e.time, eventId(i)) })),
  };
}

/** The sheet without the picked items; deleting a frame takes its picture out too. */
export function deleteItems(sheet: Sheet, picked: ReadonlySet<string>): Sheet {
  const keep = (_: unknown, i: number) => !picked.has(frameId(i));
  return {
    frames: sheet.frames.filter(keep),
    times: sheet.times.filter(keep),
    layers: sheet.layers.map((l, n) => ({
      ...l,
      keys: l.keys.filter((_, i) => !picked.has(layerKeyId(n, i))),
    })),
    events: sheet.events.filter((_, i) => !picked.has(eventId(i))),
  };
}

/** How long a frame added after the last one shows: like the last, or an eighth of a second. */
export function frameStep(times: number[]): number {
  const n = times.length;
  const sorted = [...times].sort((a, b) => a - b);
  const step = n >= 2 ? sorted[n - 1]! - sorted[n - 2]! : 0;
  return step > 0 ? step : 0.125;
}

/** The sheet with pictures added as frames after the last one. */
export function addFrames(sheet: Sheet, images: string[]): Sheet {
  const step = frameStep(sheet.times);
  const start = sheet.times.length ? Math.max(...sheet.times) + step : 0;
  return {
    ...sheet,
    frames: [...sheet.frames, ...images],
    times: [...sheet.times, ...images.map((_, i) => round(start + i * step))],
  };
}

/**
 * The picked frames (every frame if fewer than two are picked) spread evenly from the first to
 * `end`, the way Unity's timeline spaces samples.
 */
export function spaceFrames(sheet: Sheet, picked: ReadonlySet<string>, end: number): Sheet {
  const chosen = sheet.times.map((_, i) => i).filter((i) => picked.has(frameId(i)));
  const which = chosen.length >= 2 ? chosen : sheet.times.map((_, i) => i);
  if (which.length < 2) return sheet;
  const lastPicked = Math.max(...which.map((i) => sheet.times[i]!));
  const after = sheet.times.filter((t) => t > lastPicked);
  // Spread up to the next frame not picked, so the picked ones don't run over it.
  const stop = chosen.length >= 2 && after.length ? Math.min(...after) : end;
  const spaced = spaceEvenly(
    which.map((i) => sheet.times[i]!),
    stop,
  );
  const times = [...sheet.times];
  which.forEach((i, n) => (times[i] = spaced[n]!));
  return { ...sheet, times };
}

/** The snapping steps the timeline offers, in seconds. */
export const SNAPS = [
  { label: "1/60 s", step: 1 / 60 },
  { label: "1/30 s", step: 1 / 30 },
  { label: "1/24 s", step: 1 / 24 },
  { label: "1/12 s", step: 1 / 12 },
  { label: "0.05 s", step: 0.05 },
  { label: "0.1 s", step: 0.1 },
  { label: "0.25 s", step: 0.25 },
];

export const snapTo = (t: number, step: number) =>
  Math.max(0, round(step > 0 ? Math.round(t / step) * step : t));

/**
 * Where a dragged time lands: on the nearest of `targets` within `reach` seconds, or on the snap
 * step. `hit` is the target it landed on.
 */
export function snapNear(t: number, targets: readonly number[], reach: number, step: number) {
  let hit: number | undefined;
  for (const target of targets)
    if (
      Math.abs(target - t) <= reach &&
      (hit === undefined || Math.abs(target - t) < Math.abs(hit - t))
    )
      hit = target;
  return { time: hit ?? snapTo(t, step), hit };
}

/** What a drag of `moving` can snap to: the start, the end, the playhead, and every other item. */
export const snapTargets = (
  sheet: Sheet,
  moving: ReadonlySet<string>,
  playhead: number,
  length: number,
) => [
  ...new Set([
    0,
    length,
    playhead,
    ...itemsOf(sheet).flatMap((i) => (moving.has(i.id) ? [] : [i.time])),
  ]),
];

const MAJORS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60];

/** How far apart the ruler's labels are, in seconds: at least 64px. */
export const majorStep = (perSecond: number) =>
  MAJORS.find((m) => m * perSecond >= 64) ?? MAJORS.at(-1)!;

/** Ruler marks: labelled majors, with minor marks between them. */
export function tickTimes(length: number, perSecond: number) {
  const major = majorStep(perSecond);
  const step = major / (major === 0.25 ? 5 : major >= 1 && major < 5 ? 4 : 5);
  const out: { t: number; major: boolean }[] = [];
  for (let i = 0; i * step <= length + 1e-9; i++) {
    const t = round(i * step);
    out.push({ t, major: Math.abs(t / major - Math.round(t / major)) < 1e-6 });
  }
  return out;
}

/** The zoom after a wheel or pinch, kept between the closest and farthest the timeline shows. */
export const zoomed = (perSecond: number, deltaY: number) =>
  Math.min(2000, Math.max(10, perSecond * Math.exp(-deltaY * 0.01)));

/** Where a frame stops showing: when the next one starts, or the animation's end. */
export function frameEnd(times: number[], i: number, length: number): number {
  const later = times.filter((t) => t > times[i]!);
  return later.length ? Math.min(...later) : Math.max(length, times[i]! + 0.05);
}

/** Where each item on a row stops showing, as `frameEnd` says, for a whole row at once. */
export function rowEnds(times: readonly number[], length: number): number[] {
  const starts = [...new Set(times)].sort((a, b) => a - b);
  const next = new Map(starts.map((t, i) => [t, starts[i + 1] ?? Math.max(length, t + 0.05)]));
  return times.map((t) => next.get(t)!);
}

export interface Span {
  /** The picked frames' or keys' indexes, in time order. */
  which: number[];
  /** When the first starts and the last ends. */
  start: number;
  end: number;
  /** How far it can reach before it runs into one that isn't picked. */
  min: number;
  max: number;
}

function spanOf(times: number[], isPicked: (i: number) => boolean, length: number): Span | null {
  const which = times
    .map((_, i) => i)
    .filter(isPicked)
    .sort((a, b) => times[a]! - times[b]!);
  if (which.length < 2) return null;
  const start = times[which[0]!]!;
  const end = frameEnd(times, which.at(-1)!, length);
  const others = times.filter((_, i) => !which.includes(i));
  const before = others.filter((t) => t < start);
  const after = others.filter((t) => t > start);
  return {
    which,
    start,
    end,
    min: before.length ? Math.max(...before) + 0.01 : 0,
    max: after.length ? Math.min(...after) : Infinity,
  };
}

/** The span of the picked frames. */
export const pickedSpan = (sheet: Sheet, picked: ReadonlySet<string>, length: number) =>
  spanOf(sheet.times, (i) => picked.has(frameId(i)), length);

/** The span of the picked keys on a layer, when they're next to each other. */
export function pickedLayerSpan(
  sheet: Sheet,
  layer: number,
  picked: ReadonlySet<string>,
  length: number,
): Span | null {
  const times = sheet.layers[layer]?.keys.map((k) => k.time) ?? [];
  const span = spanOf(times, (i) => picked.has(layerKeyId(layer, i)), length);
  return span && span.which.at(-1)! - span.which[0]! === span.which.length - 1 ? span : null;
}

export type Spacing = "even" | "keep";

export const SPACINGS: { value: Spacing; label: string; doc: string }[] = [
  { value: "even", label: "Even", doc: "Each one shows for the same time." },
  { value: "keep", label: "Keep Timing", doc: "They keep their timing relative to each other." },
];

type Stretched = Pick<Span, "which" | "start" | "end">;

function stretchTimes(
  old: number[],
  span: Stretched,
  start: number,
  end: number,
  spacing: Spacing,
): number[] {
  const n = span.which.length;
  if (end - start < 0.01 * n) return old;
  const times = [...old];
  const scale = (end - start) / Math.max(1e-9, span.end - span.start);
  span.which.forEach((i, rank) => {
    times[i] = round(
      spacing === "even"
        ? start + (rank * (end - start)) / n
        : start + (old[i]! - span.start) * scale,
    );
  });
  return times;
}

/** The span's frames placed between `start` and `end`, spaced the given way. */
export const stretchFrames = (
  sheet: Sheet,
  span: Stretched,
  start: number,
  end: number,
  spacing: Spacing,
): Sheet => ({ ...sheet, times: stretchTimes(sheet.times, span, start, end, spacing) });

/** The same for a span of keys on a layer. */
export function stretchLayer(
  sheet: Sheet,
  layer: number,
  span: Stretched,
  start: number,
  end: number,
  spacing: Spacing,
): Sheet {
  const stretch = (l: ImageLayer): ImageLayer => {
    const old = l.keys.map((k) => k.time);
    const times = stretchTimes(old, span, start, end, spacing);
    return { ...l, keys: l.keys.map((k, i) => ({ ...k, time: times[i]! })) };
  };
  return { ...sheet, layers: sheet.layers.map((l, n) => (n === layer ? stretch(l) : l)) };
}

/** The list with the item at `from` moved to slot `to`, counted in the list before the move (0 to its length). */
export function reorder<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= list.length) return out;
  const [item] = out.splice(from, 1);
  out.splice(to > from ? to - 1 : to, 0, item!);
  return out;
}

/** What a new event is called: "event", then "event2" and on. */
export function newEventName(events: readonly AnimationEvent[]) {
  const names = new Set(events.map((e) => e.name));
  if (!names.has("event")) return "event";
  let n = 2;
  while (names.has(`event${n}`)) n++;
  return `event${n}`;
}

/** The sheet with a new event at `time`, and its id. */
export function addEvent(sheet: Sheet, time: number) {
  const event = { name: newEventName(sheet.events), time: round(Math.max(0, time)) };
  const events = [...sheet.events, event].sort((a, b) => a.time - b.time);
  return { sheet: { ...sheet, events }, id: eventId(events.indexOf(event)) };
}

/** The sheet with event `i` renamed; a name is trimmed, and an empty one is ignored. */
export function renameEvent(sheet: Sheet, i: number, name: string): Sheet {
  const trimmed = name.trim();
  if (!trimmed || !sheet.events[i]) return sheet;
  return { ...sheet, events: sheet.events.map((e, j) => (j === i ? { ...e, name: trimmed } : e)) };
}

/** What a new layer is called: "Layer 2" and on, the Image track being the first. */
export function newLayerName(layers: readonly ImageLayer[]) {
  const names = new Set(layers.map((l) => l.name));
  let n = layers.length + 2;
  while (names.has(`Layer ${n}`)) n++;
  return `Layer ${n}`;
}

/**
 * The sheet with pictures added as frames from `at`, one frame step apart: after the last frame
 * they start there; onto a frame they go in before it, and the frames from it on move later.
 */
export function insertFrames(sheet: Sheet, images: string[], at: number): Sheet {
  if (!images.length) return sheet;
  const step = frameStep(sheet.times);
  const last = sheet.times.length ? Math.max(...sheet.times) : -Infinity;
  if (at >= last + step || !sheet.times.length) {
    const start = Math.max(0, at);
    return {
      ...sheet,
      frames: [...sheet.frames, ...images],
      times: [...sheet.times, ...images.map((_, i) => round(start + i * step))],
    };
  }
  // The frame showing at `at`, so the new ones start where it starts.
  const start = Math.max(...sheet.times.filter((t) => t <= at + 1e-9), Math.min(...sheet.times));
  const by = images.length * step;
  return {
    ...sheet,
    frames: [...sheet.frames, ...images],
    times: [
      ...sheet.times.map((t) => (t >= start - 1e-9 ? round(t + by) : t)),
      ...images.map((_, i) => round(start + i * step)),
    ],
  };
}

/** The layer with keys showing the pictures from `at`, one `step` apart (replacing keys there). */
export function withLayerKeys(
  layer: ImageLayer,
  images: string[],
  at: number,
  step: number,
): ImageLayer {
  const added = images.map((image, i) => ({ time: round(Math.max(0, at) + i * step), image }));
  const keys = [
    ...layer.keys.filter((k) => !added.some((a) => Math.abs(a.time - k.time) < 1e-3)),
    ...added,
  ].sort((a, b) => a.time - b.time);
  return { ...layer, keys };
}

/** Picked items as they're copied, with times counted from the first. */
export interface CopiedItems {
  frames: { image: string; time: number }[];
  keys: { layer: number; name: string; image: string; time: number }[];
  events: AnimationEvent[];
  /** How long they last together: until the last one stops showing. */
  length: number;
}

export function copyItems(
  sheet: Sheet,
  picked: ReadonlySet<string>,
  length: number,
): CopiedItems | null {
  const ends = rowEnds(sheet.times, length);
  const frames = sheet.times.flatMap((time, i) =>
    picked.has(frameId(i)) ? [{ image: sheet.frames[i]!, time, end: ends[i]! }] : [],
  );
  const keys = sheet.layers.flatMap((l, layer) => {
    const ends = rowEnds(
      l.keys.map((k) => k.time),
      length,
    );
    return l.keys.flatMap((k, i) =>
      picked.has(layerKeyId(layer, i)) ? [{ layer, name: l.name, ...k, end: ends[i]! }] : [],
    );
  });
  const events = sheet.events.flatMap((e, i) =>
    picked.has(eventId(i)) ? [{ ...e, end: e.time }] : [],
  );
  const all = [...frames, ...keys, ...events];
  if (!all.length) return null;
  const start = Math.min(...all.map((i) => i.time));
  const from = (time: number) => round(time - start);
  return {
    frames: frames
      .map((f) => ({ image: f.image, time: from(f.time) }))
      .sort((a, b) => a.time - b.time),
    keys: keys.map((k) => ({ layer: k.layer, name: k.name, image: k.image, time: from(k.time) })),
    events: events.map((e) => ({ name: e.name, time: from(e.time) })),
    length: round(Math.max(...all.map((i) => i.end)) - start),
  };
}

/**
 * The sheet with copied items from `at` on, and their ids. Frames that start there or later move
 * on to make room. Keys go on the layer they came from, by name and then by place.
 */
export function pasteItems(sheet: Sheet, copied: CopiedItems, at: number) {
  const time = (t: number) => round(Math.max(0, at) + t);
  const picked = new Set<string>();
  let next = sheet;
  if (copied.frames.length) {
    const from = time(copied.frames[0]!.time);
    const starts = sheet.times.filter((t) => t >= from - 1e-9);
    const room = starts.length ? Math.max(0, time(copied.length) - Math.min(...starts)) : 0;
    // In the list where they show, because `step` counts frames in its order.
    const at = sheet.times.reduce((n, t, i) => (t < from - 1e-9 ? i + 1 : n), 0);
    const put = <T>(list: readonly T[], added: T[]) => [
      ...list.slice(0, at),
      ...added,
      ...list.slice(at),
    ];
    copied.frames.forEach((_, i) => picked.add(frameId(at + i)));
    next = {
      ...next,
      frames: put(
        sheet.frames,
        copied.frames.map((f) => f.image),
      ),
      times: put(
        sheet.times.map((t) => (t >= from - 1e-9 ? round(t + room) : t)),
        copied.frames.map((f) => time(f.time)),
      ),
    };
  }
  if (copied.keys.length) {
    const layers = [...sheet.layers];
    const placed = new Map<number, number>();
    for (const key of copied.keys) {
      if (placed.has(key.layer)) continue;
      const named = layers.findIndex((l) => l.name === key.name);
      const to = named >= 0 ? named : key.layer < sheet.layers.length ? key.layer : layers.length;
      if (to === layers.length) layers.push({ name: key.name, keys: [] });
      placed.set(key.layer, to);
    }
    const added = new Map<number, { time: number; image: string }[]>();
    for (const key of copied.keys) {
      const to = placed.get(key.layer)!;
      added.set(to, [...(added.get(to) ?? []), { time: time(key.time), image: key.image }]);
    }
    for (const [n, keys] of added) {
      const kept = layers[n]!.keys.filter(
        (k) => !keys.some((a) => Math.abs(a.time - k.time) < 1e-3),
      );
      const all = [...kept, ...keys].sort((a, b) => a.time - b.time);
      layers[n] = { ...layers[n]!, keys: all };
      for (const key of keys) picked.add(layerKeyId(n, all.indexOf(key)));
    }
    next = { ...next, layers };
  }
  if (copied.events.length) {
    const added = copied.events.map((e) => ({ name: e.name, time: time(e.time) }));
    const events = [...sheet.events, ...added].sort((a, b) => a.time - b.time);
    for (const event of added) picked.add(eventId(events.indexOf(event)));
    next = { ...next, events };
  }
  return { sheet: next, picked };
}

/** When the picked items stop showing, which is where a copy of them goes. */
export function pickedEnd(sheet: Sheet, picked: ReadonlySet<string>, length: number, step: number) {
  const copied = copyItems(sheet, picked, length);
  if (!copied) return 0;
  const start = Math.min(...itemsOf(sheet).flatMap((i) => (picked.has(i.id) ? [i.time] : [])));
  return round(start + Math.max(copied.length, step));
}

const rowsOf = (sheet: Sheet) =>
  [
    sheet.events.map((e, i) => ({ id: eventId(i), time: e.time })),
    sheet.times.map((time, i) => ({ id: frameId(i), time })),
    ...sheet.layers.map((l, n) => l.keys.map((k, i) => ({ id: layerKeyId(n, i), time: k.time }))),
  ].map((row) => row.sort((a, b) => a.time - b.time));

export type Direction = "previous" | "next" | "up" | "down";

/** The item beside `id` on its row, or the nearest in time on the next row that has any. */
export function itemBeside(sheet: Sheet, id: string, direction: Direction): string | undefined {
  const rows = rowsOf(sheet);
  const row = rows.findIndex((r) => r.some((i) => i.id === id));
  if (row < 0) return undefined;
  const at = rows[row]!.findIndex((i) => i.id === id);
  if (direction === "previous" || direction === "next")
    return rows[row]![at + (direction === "next" ? 1 : -1)]?.id;
  const others = direction === "down" ? rows.slice(row + 1) : rows.slice(0, row).reverse();
  return nearest(others.find((r) => r.length) ?? [], rows[row]![at]!.time);
}

const nearest = (row: { id: string; time: number }[], time: number) =>
  row.reduce<{ id: string; time: number } | undefined>(
    (best, i) => (best && Math.abs(best.time - time) <= Math.abs(i.time - time) ? best : i),
    undefined,
  )?.id;

/** The item to start from with the keyboard: the one nearest `time`, a frame if there are any. */
export function itemNear(sheet: Sheet, time: number): string | undefined {
  const [events, frames, ...layers] = rowsOf(sheet);
  return nearest([frames!, ...layers, events!].find((r) => r.length) ?? [], time);
}
