import { describe, expect, test } from "vite-plus/test";
import { allNodes, baseScriptsFor, publicFields, scriptsOf, specOf } from "../src/project/model.ts";
import { TEMPLATES } from "../src/project/templates.ts";

describe("built-in templates", () => {
  test.each(TEMPLATES.map((t) => [t.id, t] as const))(
    "%s only sets props its types have",
    (_, template) => {
      const project = template.make();
      const nodes = project.scenes.flatMap((s) => allNodes(s.root));
      // A script's public variable is set on a node by name, like a prop.
      const publicNames = new Set(
        [
          ...nodes.flatMap((n) => scriptsOf(project, n)),
          ...nodes.flatMap((n) => baseScriptsFor(project, n.type).map((r) => r.script)),
        ].flatMap((script) => publicFields(script.program).map((f) => f.name)),
      );
      const unknown = nodes.flatMap((node) => {
        const known = new Set(specOf(node).props.map((p) => p.name));
        return Object.keys(node.props)
          .filter((name) => !known.has(name) && !publicNames.has(name))
          .map((name) => `${node.name} (${node.type}).${name}`);
      });
      expect(unknown).toEqual([]);
    },
  );
});
