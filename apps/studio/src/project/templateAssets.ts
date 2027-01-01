import type { Asset } from "./model.ts";
import { OLD_ART, OLD_PNGS } from "./oldArt.ts";
import { enlarged } from "./templateArt.ts";

// Every template's pictures, sounds and fonts. Their ids are fixed, so a project keeps finding them
// after the template changes: never reuse an id for something else, and keep serving old ones.

const KINDS = {
  png: "image/png",
  svg: "image/svg+xml",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  woff2: "font/woff2",
} as const;
type Ending = keyof typeof KINDS;
type Kind = (typeof KINDS)[Ending];
interface Entry {
  asset: Omit<Asset, "folder">;
  blob?: Blob;
  path?: string;
}

const byId = new Map<string, Entry>();

export const templateArt = (id: string) => byId.get(id)?.blob;
/** Where a file is in `templates`, in the private repository. */
export const templateFile = (id: string) => byId.get(id)?.path;
export const templateAssetIds = () => [...byId.keys()];

for (const id of OLD_ART) add(id, id, "image/svg+xml", 0, { path: `/templates/art/old/${id}.svg` });

for (const [id, size] of Object.entries(OLD_PNGS))
  add(id, id, "image/png", size, { path: `/templates/art/old/${id}.png` });

/** "frogRun1" is "Frog Run 1". */
const title = (name: string) =>
  name.replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

function add(id: string, name: string, type: Kind, size: number, rest: Partial<Entry>) {
  byId.set(id, { asset: { id, name, type, size }, ...rest });
}

export interface AssetSet<Name extends string> {
  /** What a prop is set to, to use this one. */
  ref: (name: Name) => string;
  /** All of them, or just `names`, as a project's assets. */
  assets: (folder: string, names?: Name[]) => Asset[];
}

function setOf<Name extends string>(
  prefix: string,
  all: Name[],
  idOf = (name: Name) => `${prefix}-${name}`,
): AssetSet<Name> {
  return {
    ref: (name) => `asset:${idOf(name)}`,
    assets: (folder, names = all) => names.map((n) => ({ ...byId.get(idOf(n))!.asset, folder })),
  };
}

/** A template's pictures, as SVG text. */
export function pictures<Name extends string>(
  template: string,
  svgs: Record<Name, string>,
): AssetSet<Name> {
  const prefix = `template-${template}`;
  for (const [name, svg] of Object.entries(svgs) as [Name, string][]) {
    const blob = new Blob([enlarged(svg)], { type: "image/svg+xml" });
    add(`${prefix}-${name}`, `${title(name)}.svg`, "image/svg+xml", blob.size, { blob });
  }
  return setOf(prefix, Object.keys(svgs) as Name[]);
}

/**
 * A template's files in `templates/art/<set>`, in the private repository, each as its ending and size in bytes. Say where
 * each one came from in that folder's SOURCES.md (`templateFiles.test.ts` checks both).
 */
export function files<Name extends string>(
  set: string,
  list: Record<Name, readonly [Ending, number]>,
): AssetSet<Name> {
  // An SVG that replaced a PNG has an id of its own, since older projects still ask for the PNG.
  const idOf = (name: Name) => {
    const id = `template-file-${set}-${name}`;
    return id in OLD_PNGS ? `${id}-svg` : id;
  };
  for (const [name, [ending, size]] of Object.entries(list) as [Name, [Ending, number]][])
    add(idOf(name), `${title(name)}.${ending}`, KINDS[ending], size, {
      path: `/templates/art/${set}/${name}.${ending}`,
    });
  return setOf(set, Object.keys(list) as Name[], idOf);
}

const FONTS = {
  bricolage: ["Bricolage Grotesque", 41248],
  bungee: ["Bungee", 14344],
  caprasimo: ["Caprasimo", 20888],
  delaGothicOne: ["Dela Gothic One", 13804],
  dmMono: ["DM Mono", 14988],
  grandstander: ["Grandstander", 42376],
  lilitaOne: ["Lilita One", 10672],
  nunito: ["Nunito", 39128],
  outfit: ["Outfit", 32292],
  pixelifySans: ["Pixelify Sans", 12016],
  shrikhand: ["Shrikhand", 15940],
  sniglet: ["Sniglet", 24928],
  unbounded: ["Unbounded", 50904],
} as const;
export type FontName = keyof typeof FONTS;
for (const [name, [label, size]] of Object.entries(FONTS))
  add(`template-font-${name}`, `${label}.woff2`, "font/woff2", size, {
    path: `/templates/fonts/${name}.woff2`,
  });
export const fonts = setOf("template-font", Object.keys(FONTS) as FontName[]);

// Made by `scripts/template-sounds.ts`.
const SOUNDS = {
  bat: 5336,
  crunch: 7100,
  register: 26504,
  splat: 15480,
  ignite: 26504,
  pixelJump: 7982,
  pixelHurt: 17684,
  doorOpen: 39734,
  zap: 7100,
  clank: 15480,
  boom: 30914,
  collect: 10628,
  alarm: 30914,
  bell: 79424,
  correct: 17684,
  wrong: 17684,
  glow: 22094,
  emberCave: 214038,
  nightShift: 148418,
  meadow: 167644,
} as const;
export type EffectName = keyof typeof SOUNDS;
const MUSIC: readonly string[] = ["emberCave", "nightShift", "meadow"];
for (const [name, size] of Object.entries(SOUNDS)) {
  const [ending, type] = MUSIC.includes(name)
    ? (["mp3", "audio/mpeg"] as const)
    : (["wav", "audio/wav"] as const);
  add(`template-sound-${name}`, `${title(name)}.${ending}`, type, size, {
    path: `/templates/sounds/${name}.${ending}`,
  });
}
export const effects = setOf("template-sound", Object.keys(SOUNDS) as EffectName[]);
