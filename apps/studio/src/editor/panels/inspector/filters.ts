import type { NodeScript, PropSpec, SceneNode } from "../../../project/model.ts";

const isChanged = (node: SceneNode, prop: PropSpec) =>
  node.props[prop.name] !== undefined &&
  JSON.stringify(node.props[prop.name]) !== JSON.stringify(prop.default);

export function changedCount(node: SceneNode, props: PropSpec[]) {
  const n = props.filter((p) => isChanged(node, p)).length;
  return n ? `${n} set` : undefined;
}

export const scriptMatches = (script: NodeScript, matches: (...text: string[]) => boolean) =>
  matches(`${script.name}.ts`, ...script.program.globals.map((g) => g.name));
