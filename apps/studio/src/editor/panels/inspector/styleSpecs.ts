import { VECTOR_PROPS, isStyleProp, nodeSpec, type NodeClassName } from "../../../project/model.ts";

// Padding and margin show as one row with x and y, so they're added and shown as a pair.
export const PAIRS = new Map(
  Object.values(VECTOR_PROPS).flatMap((v) => [
    [v.x, v.y],
    [v.y, v.x],
  ]),
);
export const PAIR_NAMES = new Map(Object.entries(VECTOR_PROPS).map(([name, v]) => [v.x, name]));

export const styleSpecs = (type: NodeClassName) =>
  nodeSpec(type).props.filter((p) => isStyleProp(type, p.name));

/** The style props to show: those set, with the other half of a pair. */
export function shownSpecs(type: NodeClassName, has: (name: string) => boolean) {
  return styleSpecs(type).filter((p) => has(p.name) || has(PAIRS.get(p.name) ?? ""));
}
