import type { SceneInfo, SceneNodeInfo, ScriptEvent } from "./ast.ts";
import { identifierOf } from "./names.ts";

export type SignalEvent = Extract<ScriptEvent, { kind: "signal" }>;

/** Hears any copy of the prefab `node` names, instead of one node. Its first input is the copy. */
export const fromCopies = (event: ScriptEvent): boolean =>
  event.kind === "signal" && event.params[0]?.type.kind === "instance";

/** What a scene's copies look like to scripts, by the scene's name or its type's (`Answer Card` is `AnswerCard`). */
export function copyNamed(
  scene: SceneInfo | undefined,
  name: string,
): { scene: string; info: SceneNodeInfo } | undefined {
  const copies = scene?.copies;
  if (!copies) return undefined;
  const found = Object.hasOwn(copies, name)
    ? name
    : Object.keys(copies).find((other) => identifierOf(other) === name);
  return found === undefined ? undefined : { scene: found, info: copies[found]! };
}

/** The inputs of an event that hears any copy of a scene: the copy, then what the signal sends. */
export function copyParams(scene: SceneInfo, name: string, signal: string) {
  const type = identifierOf(name);
  const sent = scene.copies?.[name]?.signals[signal] ?? [];
  const taken = new Set(sent.map((p) => p.name));
  const own = type[0]?.toLowerCase() + type.slice(1);
  return [
    { name: taken.has(own) ? "copy" : own, type: { kind: "instance" as const, name: type } },
    ...sent,
  ];
}

const sceneTypes = (scene: SceneInfo) =>
  [...(scene.prefabs ?? []), ...(scene.scenes ?? [])].map(identifierOf);

/** What code calls a scene: its name, or with "Scene" after it when the script also uses a node called that. */
export function sceneInCode(
  scene: SceneInfo | undefined,
  name: string,
  usedNodes: ReadonlySet<string>,
): string {
  const type = identifierOf(name) || "Scene";
  return scene && usedNodes.has(type) && !sceneTypes(scene).includes(`${type}Scene`)
    ? `${type}Scene`
    : type;
}

/** The scene type a name in code means, undoing `sceneInCode`. */
export function sceneFromCode(scene: SceneInfo | undefined, name: string): string {
  if (!scene) return name;
  const known = sceneTypes(scene);
  const type = name.replace(/Scene$/, "");
  return !known.includes(name) && known.includes(type) ? type : name;
}
