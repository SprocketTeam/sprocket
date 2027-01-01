import type { PropValue, SceneNode } from "./model.ts";

/** One of an Audio modifier's sounds (ADR 0029). Kept in its `sounds` prop as JSON, one per item. */
export interface SoundItem {
  name: string;
  sound: string;
  /** Played once first, then `sound` with no gap. */
  intro: string;
  /** Percent: 100 is as recorded. */
  volume: number;
  speed: number;
  bus: string;
  loop: boolean;
  autoplay: boolean;
  /** Stops when the scene or subscene changes. Off, it plays on to its end. */
  sceneOnly: boolean;
  /** Playing it again while it plays starts another copy instead of starting over. */
  overlap: boolean;
}

export const soundItem = (fields: Partial<SoundItem> & { name: string }): string =>
  formatSound({ ...parseSound("{}"), ...fields });

export function parseSound(item: string): SoundItem {
  let raw: Partial<SoundItem> = {};
  try {
    const parsed: unknown = JSON.parse(item);
    if (parsed && typeof parsed === "object") raw = parsed as Partial<SoundItem>;
  } catch {
    raw = { name: item };
  }
  return {
    name: typeof raw.name === "string" ? raw.name : "",
    sound: typeof raw.sound === "string" ? raw.sound : "",
    intro: typeof raw.intro === "string" ? raw.intro : "",
    volume: typeof raw.volume === "number" ? raw.volume : 100,
    speed: typeof raw.speed === "number" ? raw.speed : 1,
    bus: typeof raw.bus === "string" && raw.bus.trim() ? raw.bus.trim() : "Effects",
    loop: raw.loop === true,
    autoplay: raw.autoplay === true,
    sceneOnly: raw.sceneOnly !== false,
    overlap: raw.overlap === true,
  };
}

export const formatSound = (item: SoundItem): string => JSON.stringify(item);

export const soundItems = (value: PropValue | undefined): SoundItem[] =>
  Array.isArray(value) ? value.map(parseSound) : [];

/** The sound files these nodes play, each once. */
export const soundsUsed = (nodes: readonly SceneNode[]): Set<string> =>
  new Set(
    nodes
      .flatMap((node) => soundItems(node.props["audio.sounds"]))
      .flatMap(({ sound, intro }) => [intro, sound])
      .filter(Boolean),
  );

/** The names scripts can play: each one once, empty names left out. */
export const soundNames = (value: PropValue | undefined): string[] => [
  ...new Set(
    soundItems(value)
      .map((s) => s.name)
      .filter(Boolean),
  ),
];

export function nextSoundName(items: readonly string[]): string {
  const taken = new Set(items.map((i) => parseSound(i).name));
  if (!taken.has("sound")) return "sound";
  for (let n = 2; ; n++) if (!taken.has(`sound${n}`)) return `sound${n}`;
}

export const newSound = (items: readonly string[], sound = ""): string =>
  soundItem({ name: nextSoundName(items), sound });

/** The one sound renamed between two lists, as [from, to]; none when the count, or more than one name, changed. */
export function renamedSound(
  before: readonly PropValue[],
  after: readonly PropValue[],
): [string, string] | undefined {
  if (before.length !== after.length) return undefined;
  const changed = before.flatMap((item, i) => {
    const from = parseSound(String(item)).name;
    const to = parseSound(String(after[i])).name;
    return from !== to ? [[from, to] as [string, string]] : [];
  });
  const [only] = changed;
  return changed.length === 1 && only![0] && only![1] ? only : undefined;
}
