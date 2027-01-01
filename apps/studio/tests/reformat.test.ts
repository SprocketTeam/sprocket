import {
  check,
  parseTypeScript,
  printTypeScript,
  registerExtension,
  typescript,
  type CodeStyle,
  type Program,
  type Stmt,
} from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { networking } from "../src/networking/extension.ts";
import { allScripts, sceneInfo, type Project } from "../src/project/model.ts";
import { TEMPLATES } from "../src/project/templates.ts";
import { lessons, solutionOf } from "./lessons.ts";

registerExtension(networking);

const projects: [string, Project][] = [
  ...TEMPLATES.map((t): [string, Project] => [`template ${t.id}`, t.make()]),
  ...lessons().flatMap((entry): [string, Project][] => {
    const solution = solutionOf(entry);
    return solution ? [[`lesson ${entry.id}`, solution]] : [];
  }),
];

const STYLES: CodeStyle[] = [
  { spaceBlocks: true, shortIfs: "mixed", semicolons: false, singleQuotes: true },
  { spaceBlocks: true, shortIfs: "braces", semicolons: true, singleQuotes: false },
  { spaceBlocks: false, shortIfs: "sameLine", semicolons: false, singleQuotes: false },
  { spaceBlocks: false, shortIfs: "nextLine", semicolons: true, singleQuotes: true },
];

// The same edits every run.
function random(seed: number) {
  let a = seed;
  return (below: number) => {
    a = (Math.imul(a ^ (a >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0;
    return (a >>> 0) % below;
  };
}

function bodiesOf(program: Program) {
  const all: Stmt[][] = [];
  const visit = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      if (
        value.some((v: { kind?: string; expr?: unknown }) => v?.kind === "set" || v?.kind === "if")
      )
        all.push(value as Stmt[]);
      value.forEach(visit);
    } else Object.values(value).forEach(visit);
  };
  visit([program.scripts.map((s) => s.body), program.functions.map((f) => f.body)]);
  return all;
}

function edit(program: Program, pick: (below: number) => number) {
  const next = structuredClone(program);
  const bodies = bodiesOf(next);
  if (!bodies.length) return undefined;
  const body = bodies[pick(bodies.length)]!;
  const at = pick(body.length);
  const kind = pick(4);
  if (kind === 0) body.splice(at, 1);
  else if (kind === 1) body.unshift({ kind: "comment", id: "made", text: "New" });
  else if (kind === 2)
    body.unshift({
      kind: "if",
      id: "made",
      condition: { kind: "boolean", id: "made2", value: true },
      thenBody: [{ kind: "comment", id: "made3", text: "New" }],
      elseBody: [],
    });
  else if (at) body.unshift(...body.splice(at, 1));
  return next;
}

describe("Formatting", () => {
  test.each(projects)(
    "reads back the same in every style, and survives edits: %s",
    (_, project) => {
      let kept = 0;
      let lost = 0;
      allScripts(project).forEach(({ scene, node, script }, n) => {
        const info = sceneInfo(project, scene, node);
        const context = { scene: info, className: script.name };
        const print = (program: Program, style?: CodeStyle) =>
          printTypeScript(program, check(program, info).asyncFunctions, info, {
            className: script.name,
            style,
          }).code;
        const plain = print(script.program);
        if (parseTypeScript(plain, { ...context, previous: script.program }).problem) return;
        for (const style of STYLES) {
          const text = print(script.program, style);
          const read = parseTypeScript(text, { ...context, previous: script.program });
          if (read.problem) throw new Error(`${script.name}: ${read.problem.message}\n${text}`);
          expect(print(read.program), script.name).toBe(plain);
          expect(typescript.reformat!(text, script.program, context)).toBe(text);
          const next = edit(script.program, random(n + 7 * STYLES.indexOf(style)));
          if (!next) continue;
          // What the canvas can't make either, such as code under a `return`.
          const target = print(next);
          const valid = parseTypeScript(target, { ...context, previous: next });
          if (valid.problem || print(valid.program) !== target) continue;
          const after = typescript.reformat!(text, next, context);
          if (after === undefined) lost++;
          else {
            kept++;
            const typed = new Set(text.split("\n").map((line) => line.trim()));
            const fresh = after.split("\n").filter((line) => !typed.has(line.trim()));
            expect(fresh.length, after).toBeLessThan(8);
          }
        }
      });
      expect(lost, `${kept} kept`).toBe(0);
    },
  );
});
