import {
  codeName,
  copyNamed,
  copyParams,
  describeType,
  type SceneInfo,
  type Type,
  type VisibleVariable,
} from "@sprocket/lang";
import type { Completion } from "./completion.ts";
import { slotFor } from "./classes.ts";
import { blockDoc } from "./descriptions.ts";
import { ANY, HOLE, type BlockState, type ConnectionState } from "./serialize.ts";

const held = (name: string): ConnectionState => ({
  shadow: { type: HOLE },
  block: { type: "sp_var", fields: { NAME: name } } satisfies BlockState,
});

/** The "when any (prefab) (signal)" events a script in this scene can listen with, prefabs' first. */
export function copyEvents(scene: SceneInfo): Completion[] {
  const { copies = {}, prefabs = [] } = scene;
  return Object.entries(copies).flatMap(([name, copy]) =>
    Object.keys(copy.signals).map((signal): Completion => {
      const params = copyParams(scene, name, signal);
      const filters = copy.signalFilters?.[signal];
      return {
        key: `copySignal:${name}.${signal}`,
        label: `when any ${name} ${signal}`,
        detail: `event, with ${params.map((p) => `${p.name}: ${describeType(p.type)}`).join(", ")}`,
        doc: blockDoc("sp_when_copy_signal"),
        keywords: ["spawned", "component", "prefab", "copy", "each"],
        category: "event",
        tier: prefabs.includes(name) ? 1 : 2,
        pickOf: `copySignal:${signal}`,
        block: {
          type: "sp_when_copy_signal",
          fields: { NODE: name, SIGNAL: signal, ...(filters && { FILTER: filters[0] ?? ANY }) },
          extraState: { params, ...(filters && { filter: true }) },
        },
        ...(!prefabs.includes(name) && { searchOnly: true }),
      };
    }),
  );
}

/** Each variable in scope that holds a copy, with the properties it has: its public variables first. */
function heldCopies(scene: SceneInfo, scope: readonly VisibleVariable[]) {
  return scope.flatMap((v) => {
    const copy = v.type.kind === "instance" ? copyNamed(scene, v.type.name) : undefined;
    if (!copy) return [];
    const own = Object.keys(scene.spawnValues?.[copy.scene] ?? {});
    const names = [...new Set([...own, ...Object.keys(copy.info.props)])];
    return names.map((name) => ({
      copy: v.name,
      name,
      type: copy.info.props[name]!,
      own: own.includes(name),
      // A vector is set one number at a time.
      settable: !names.some((other) => other.startsWith(`${name}.`)),
    }));
  });
}

/** `answer.letter`, for each copy in scope. */
export function copyFields(
  scene: SceneInfo,
  scope: readonly VisibleVariable[],
  accepts: (type: Type) => boolean,
): Completion[] {
  return heldCopies(scene, scope)
    .filter((p) => accepts(p.type))
    .map((p) => ({
      key: `copy:${p.copy}.${p.name}`,
      label: `${p.copy}.${codeName(p.name)}`,
      detail: describeType(p.type),
      doc: `The \`${p.name}\` of the copy that sent the signal.`,
      category: "node",
      tier: p.own ? 0 : 2,
      block: { type: "sp_field", fields: { NAME: p.name }, inputs: { TARGET: held(p.copy) } },
    }));
}

/** `set answer.worth to ()`, for each copy in scope. */
export function setCopyFields(scene: SceneInfo, scope: readonly VisibleVariable[]): Completion[] {
  return heldCopies(scene, scope)
    .filter((p) => p.settable)
    .map((p) => ({
      key: `copy:set:${p.copy}.${p.name}`,
      label: `set ${p.copy}.${codeName(p.name)} to ()`,
      detail: "statement",
      doc: `Change the \`${p.name}\` of the copy that sent the signal.`,
      category: "node",
      tier: p.own ? 1 : 2,
      block: {
        type: "sp_set_field",
        fields: { NAME: p.name },
        inputs: { TARGET: held(p.copy), VALUE: slotFor(p.type) },
      },
    }));
}
