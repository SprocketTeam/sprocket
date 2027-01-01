import { allNodes, subscenesOf, type Project, type Scene } from "../../../project/model.ts";
import type { TransitionRule } from "../../../project/transitionRules.ts";

const namesIn = (scene: Scene | undefined) => [
  ...new Set(
    allNodes(scene?.root ?? null)
      .filter((n) => n !== scene?.root)
      .map((n) => n.name),
  ),
];

/** The names a pair of scenes shows, and which side each is on; ruled names on neither stay listed. */
export function ruleNames(from: Scene | undefined, to: Scene | undefined, rules: TransitionRule[]) {
  const before = namesIn(from);
  const after = namesIn(to);
  const listed = [...new Set([...after, ...before])];
  const names = [...listed, ...rules.map((r) => r.name).filter((n) => !listed.includes(n))];
  const where = (name: string) =>
    before.includes(name) && after.includes(name)
      ? "Both"
      : before.includes(name)
        ? "Leaves"
        : after.includes(name)
          ? "Arrives"
          : "Elsewhere";
  // A morph picks its partner from the other side.
  const others = (name: string) => (before.includes(name) ? after : before);
  return { names, where, others };
}

/** The scenes and every subscene inside them, which a picked id can name. */
export function withSubscenes(project: Project, scenes: Scene[]): Scene[] {
  const out: Scene[] = [];
  const add = (scene: Scene) => {
    if (out.includes(scene)) return;
    out.push(scene);
    for (const sub of subscenesOf(project, scene.id)) if (sub.root) add(sub);
  };
  scenes.forEach(add);
  return out;
}
