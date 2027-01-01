import type { SceneInfo, SceneNodeInfo, Type } from "./ast.ts";
import { keyLabel, keyOptions, keyProblem } from "./keys.ts";

export type AssetKind = "image" | "sound" | "font";

export interface AssetInfo {
  id: string;
  name: string;
  kind: AssetKind;
}

/** The values a text slot takes, when they're a known set. */
export type ValueSet =
  | { kind: "image" | "font" | "scene" | "subscene" | "key" | "cursor" | "bus" | "node" }
  /** `own`: only the sounds of the script's own node, which are the ones it can play. */
  | { kind: "sound"; own?: boolean }
  /** Keys saved in a store; any other text is a new key. */
  | { kind: "saved"; store: string; keys: string[] }
  | { kind: "options"; name: string; options: { value: string; label: string }[] };

export interface KnownValue {
  value: string;
  label: string;
}

/** The standard CSS cursors a game can switch to. */
export const CURSORS = [
  "default",
  "pointer",
  "crosshair",
  "text",
  "move",
  "grab",
  "grabbing",
  "not-allowed",
  "wait",
  "progress",
  "help",
  "zoom-in",
  "zoom-out",
  "cell",
  "copy",
  "context-menu",
  "col-resize",
  "row-resize",
  "ew-resize",
  "ns-resize",
  "nesw-resize",
  "nwse-resize",
  "all-scroll",
  "none",
];

const REF = "asset:";
const refOf = (id: string) => `${REF}${id}`;

const named = (values: readonly string[]): KnownValue[] =>
  values.map((value) => ({ value, label: value }));

export const optionSet = (name: string, values: readonly string[]): ValueSet => ({
  kind: "options",
  name,
  options: named(values),
});

/** The set a type's values come from: an image is one of the project's images. */
export function setOfType(type: Type | null | undefined): ValueSet | undefined {
  switch (type?.kind) {
    case "image":
    case "font":
    case "sound":
    case "scene":
      return { kind: type.kind };
    default:
      return undefined;
  }
}

/** Which set it is, whatever is in it now. */
export const setKey = (set: ValueSet) =>
  set.kind === "options" ? `options:${set.name}` : set.kind === "sound" ? "sound" : set.kind;

/** Whether a slot for this set shows as a menu. A saved key is any text. */
export const isMenu = (set: ValueSet) => set.kind !== "saved";

const selfOf = (scene: SceneInfo): SceneNodeInfo | undefined =>
  scene.self === undefined ? undefined : scene.nodes[scene.self];

/** Every value of the set, with the name people know it by. */
export function knownValues(set: ValueSet, scene: SceneInfo): KnownValue[] {
  switch (set.kind) {
    case "image":
    case "font":
      return [
        ...(scene.assets ?? [])
          .filter((a) => a.kind === set.kind)
          .map((a) => ({ value: refOf(a.id), label: a.name })),
        { value: "", label: set.kind === "font" ? "Default" : "None" },
      ];
    case "sound":
      return named((set.own ? selfOf(scene)?.sounds : scene.sounds) ?? []);
    case "scene":
      return named(scene.scenes ?? []);
    case "subscene":
      return named(scene.subscenes ?? []);
    case "key":
      return keyOptions();
    case "cursor":
      return named(CURSORS);
    case "bus":
      return named(scene.buses ?? ["Master"]);
    case "node":
      return named(Object.keys(scene.nodes));
    case "saved":
      return named(set.keys);
    case "options":
      return set.options;
  }
}

/** The name a value goes by: an asset's name, a key's label, or the value itself. */
export function labelOf(set: ValueSet, value: string, scene: SceneInfo): string {
  if (set.kind === "key") return keyLabel(value);
  const known = knownValues(set, scene).find((v) => v.value === value);
  if (known) return known.label;
  return assetOf(value, scene)?.name ?? (value.startsWith(REF) ? value.slice(REF.length) : value);
}

export const assetOf = (value: string, scene: SceneInfo): AssetInfo | undefined =>
  value.startsWith(REF) ? scene.assets?.find((a) => a.id === value.slice(REF.length)) : undefined;

/** Whether a menu can stand for the value. A web address or an emoji for an image stays text. */
export const fitsMenu = (set: ValueSet, value: string) =>
  isMenu(set) &&
  ((set.kind !== "image" && set.kind !== "font") || value === "" || value.startsWith(REF));

const listed = (values: string[]) =>
  values.length < 3
    ? values.join(" or ")
    : `${values.slice(0, -1).join(", ")}, or ${values.at(-1)}`;

/** What's wrong with a value typed for the set, if anything. Empty text is never wrong here. */
export function valueProblem(set: ValueSet, value: string, scene: SceneInfo): string | undefined {
  if (value === "") return undefined;
  switch (set.kind) {
    case "image":
    case "font":
      return assetProblem(set.kind, value, scene);
    case "sound": {
      const known = set.own ? selfOf(scene)?.sounds : scene.sounds;
      if (set.own ? !selfOf(scene) : !known) return undefined;
      if (known?.includes(value)) return undefined;
      return `There's no sound named \`${value}\`${set.own ? ` on ${scene.self}` : ""}.`;
    }
    case "scene":
      // A match's server isn't told the project's scenes.
      if (!scene.scenes || scene.server || scene.scenes.includes(value)) return undefined;
      if (scene.prefabs?.includes(value)) return undefined;
      return `There's no scene named \`${value}\`.`;
    case "subscene":
      if (!scene.subscenes || scene.subscenes.includes(value)) return undefined;
      return `There's no subscene named \`${value}\` here.`;
    case "key":
      return keyProblem(value);
    case "cursor":
      return CURSORS.includes(value) ? undefined : `There's no cursor called \`${value}\`.`;
    // A missing bus is a problem only once it's used, and copies made in the game have new names.
    case "bus":
    case "node":
    case "saved":
      return undefined;
    case "options": {
      if (!set.options.length || set.options.some((o) => o.value === value)) return undefined;
      const some = set.options.length <= 8 ? set.options.map((o) => `\`${o.value}\``) : [];
      return `\`${set.name}\` can't be \`${value}\`.${some.length ? ` It can be ${listed(some)}.` : ""}`;
    }
  }
}

// A name with nothing an address has, so it was meant as an asset.
const BARE_NAME = /^[A-Za-z][\w -]*$/;

function assetProblem(kind: "image" | "font", value: string, scene: SceneInfo) {
  if (!scene.assets) return undefined;
  const asset = assetOf(value, scene);
  if (asset)
    return asset.kind === kind
      ? undefined
      : `\`${asset.name}\` is ${asset.kind === "image" ? "an" : "a"} ${asset.kind}, not ${kind === "image" ? "an" : "a"} ${kind}.`;
  if (!value.startsWith(REF) && !BARE_NAME.test(value)) return undefined;
  const name = value.startsWith(REF) ? value.slice(REF.length) : value;
  return `There's no ${kind} called \`${name}\`.`;
}
