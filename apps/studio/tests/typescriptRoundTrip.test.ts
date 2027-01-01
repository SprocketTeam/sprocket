import {
  check,
  parseTypeScript,
  printTypeScript,
  registerExtension,
  type Program,
} from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { networking } from "../src/networking/extension.ts";
import { allScripts, sceneInfo, type Project } from "../src/project/model.ts";
import { TEMPLATES } from "../src/project/templates.ts";
import { lessons, solutionOf, starterOf } from "./lessons.ts";

registerExtension(networking);

const projects: [string, Project][] = [
  ...TEMPLATES.map((t): [string, Project] => [`template ${t.id}`, t.make()]),
  ...lessons().flatMap((entry): [string, Project][] => {
    const solution = solutionOf(entry);
    return [
      [`lesson ${entry.id}`, starterOf(entry)],
      ...(solution ? [[`lesson ${entry.id} solved`, solution] as [string, Project]] : []),
    ];
  }),
];

const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, sorted((value as Record<string, unknown>)[k])]),
        )
      : value;

describe("TypeScript reads back into the same program", () => {
  test.each(projects)("%s", (_, project) => {
    for (const { scene, node, script } of allScripts(project)) {
      const info = sceneInfo(project, scene, node);
      const print = (program: Program) =>
        printTypeScript(program, check(program, info).asyncFunctions, info, {
          className: script.name,
        }).code;
      const code = print(script.program);
      const result = parseTypeScript(code, {
        scene: info,
        className: script.name,
        previous: script.program,
      });
      if (result.problem) {
        // Extension blocks stay block-only for now.
        expect(result.problem.message, `${script.name}.ts`).toMatch(
          /can't be changed in TypeScript yet/,
        );
        continue;
      }
      expect(print(result.program), `${script.name}.ts`).toBe(code);
      expect(sorted(result.program), `${script.name}.ts`).toEqual(sorted(script.program));
    }
  });
});
