import { check, printPython } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { allScripts, sceneInfo } from "../src/project/model.ts";
import type { Project } from "../src/project/model.ts";
import { sampleProject } from "../src/project/sample.ts";
import { TEMPLATES } from "../src/project/templates.ts";
import { bounce, counter } from "./smallProjects.ts";

function pythonOf(project: Project) {
  return allScripts(project)
    .map(({ scene, node, script }) => {
      const info = sceneInfo(project, scene, node);
      const { code } = printPython(
        script.program,
        check(script.program, info).asyncFunctions,
        info,
        {
          className: script.name,
        },
      );
      return `# ${script.name}.py\n${code}`;
    })
    .join("\n");
}

describe("Python view of the templates", () => {
  test.each([
    ["counter", counter],
    ["crew", sampleProject],
    ["game", bounce],
  ] as const)("%s", (_, make) => {
    expect(pythonOf(make())).toMatchSnapshot();
  });

  test("every template prints", () => {
    for (const template of TEMPLATES) expect(() => pythonOf(template.make())).not.toThrow();
  });
});
