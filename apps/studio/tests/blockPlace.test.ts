import { codeName, typescript } from "@sprocket/lang";
import { expect, test } from "vite-plus/test";
import { offsetOfBlock, printedSpans } from "../src/editor/scene/blockPlace.ts";
import { allScripts, sceneInfo } from "../src/project/model.ts";
import { store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";

type Node = { kind?: string; id?: string; name?: string; value?: unknown };

function variablesIn(value: unknown, out: Node[] = []): Node[] {
  if (!value || typeof value !== "object") return out;
  const node = value as Node;
  if (node.kind === "var" && node.id) out.push(node);
  for (const child of Object.values(value)) variablesIn(child, out);
  return out;
}

function player() {
  store.openWorkspace("block-place-test", TEMPLATES.find((t) => t.id === "platformer")!.make);
  const { project } = store.state;
  const ref = allScripts(project).find((r) => r.script.name === "Player")!;
  const analysis = store.state.analyses[ref.script.id]!;
  const { code, lines } = analysis.text;
  const spans = printedSpans(typescript, code, ref.script, sceneInfo(project, ref.scene, ref.node));
  return { ref, analysis, code, lines, spans };
}

test("a variable's block goes to the variable in the code, not the start of its line", () => {
  const { ref, analysis, code, lines, spans } = player();
  const variables = variablesIn(ref.script.program.scripts);
  expect(variables.length).toBeGreaterThan(0);
  for (const { id, name } of variables) {
    const at = offsetOfBlock(analysis, code, lines, spans, id!)!;
    expect(code.slice(at).replace(/^this\./, "")).toMatch(new RegExp(`^${codeName(name!)}\\b`));
  }
});

test("a block with no place of its own goes to its line's first character", () => {
  const { analysis, code, lines } = player();
  for (const [id, line] of lines) {
    const at = offsetOfBlock(analysis, code, lines, undefined, id)!;
    expect(code.slice(0, at).split("\n")).toHaveLength(line);
    expect(code[at]).toMatch(/\S/);
  }
});
