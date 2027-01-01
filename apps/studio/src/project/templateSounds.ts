import type { Asset } from "./model.ts";

// The templates' music and sound effects, kept in the private repository's
// `templates/sounds`. Their ids are fixed so every project made from a template finds them.

const sounds = {
  jump: ["/templates/sounds/jump.wav", "Jump.wav", 7100],
  star: ["/templates/sounds/star.wav", "Star.wav", 12832],
  hurt: ["/templates/sounds/hurt.wav", "Hurt.wav", 15478],
  stomp: ["/templates/sounds/stomp.wav", "Stomp.wav", 5336],
  bossHit: ["/templates/sounds/boss_hit.wav", "Boss Hit.wav", 11068],
  bossDown: ["/templates/sounds/boss_down.wav", "Boss Down.wav", 37966],
  select: ["/templates/sounds/select.wav", "Select.wav", 2690],
  rhythmSong: ["/templates/sounds/rhythm_song.mp3", "Rhythm Song.mp3", 315864],
  rhythmPerfect: ["/templates/sounds/rhythm_perfect.wav", "Rhythm Perfect.wav", 14156],
  rhythmGood: ["/templates/sounds/rhythm_good.wav", "Rhythm Good.wav", 10628],
  rhythmMiss: ["/templates/sounds/rhythm_miss.wav", "Rhythm Miss.wav", 24742],
  rhythmStart: ["/templates/sounds/rhythm_start.wav", "Rhythm Start.wav", 30914],
} as const;
export type SoundName = keyof typeof sounds;

const idOf = (name: SoundName) => `platformer-sound-${name}`;
const byId = new Map(
  (Object.entries(sounds) as [SoundName, (typeof sounds)[SoundName]][]).map(([name, [url]]) => [
    idOf(name),
    url,
  ]),
);
/** Where a template sound's file is in `templates`, in the private repository, by asset id. */
export const templateSoundPath = (id: string) => byId.get(id);
export const templateSoundIds = () => [...byId.keys()];

/** What a sound prop is set to, to play this one. */
export const soundRef = (name: SoundName) => `asset:${idOf(name)}`;

/** The sounds as the project's assets, kept in `folder`: all of them, or just `names`. */
export function soundAssets(folder: string, names = Object.keys(sounds) as SoundName[]): Asset[] {
  return names.map((name) => {
    const [, file, size] = sounds[name];
    return {
      id: idOf(name),
      name: file,
      type: file.endsWith(".wav") ? "audio/wav" : "audio/mpeg",
      size,
      folder,
    };
  });
}
