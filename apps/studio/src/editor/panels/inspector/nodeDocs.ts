import {
  classChain,
  isModifierName,
  type ModifierName,
  type NodeClassName,
} from "../../../project/model.ts";

/** The docs page of a node type or modifier, at its section. */
export function nodeDocsPage(name: NodeClassName | ModifierName): string {
  const chain = isModifierName(name) ? [] : classChain(name);
  const page = isModifierName(name)
    ? "modifiers"
    : chain.includes("Node2D")
      ? "2d-nodes"
      : chain.includes("Control")
        ? "controls"
        : "nodes";
  return `scenes/${page}#${name.toLowerCase()}`;
}
