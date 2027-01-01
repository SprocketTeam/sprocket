import { describe, expect, test } from "vite-plus/test";
import {
  check,
  copyParams,
  CopyValue,
  parseTypeScript,
  printPython,
  printTypeScript,
  Runtime,
  types,
  type Program,
  type SceneInfo,
  type Value,
} from "../src/index.ts";

const text = [{ name: "text", type: types.text }];
const vector = types.record("Vector2");
const scene: SceneInfo = {
  self: "Quiz",
  game: true,
  nodes: {
    Quiz: { type: "Container", props: {}, signals: {} },
    Answers: { type: "Container", props: {}, signals: {}, methods: ["clear"] },
    // A placed copy called what its prefab is.
    Answer: { type: "Button", props: { text: types.text }, signals: { pressed: [] } },
  },
  scenes: ["Answer", "Answer Box"],
  prefabs: ["Answer", "Answer Box"],
  copies: {
    Answer: {
      type: "Button",
      props: {
        letter: types.text,
        worth: types.number,
        length: types.number,
        position: vector,
        "position.x": types.number,
        "position.y": types.number,
      },
      signals: { pressed: [] },
      privateFields: { secret: "Answer" },
    },
    "Answer Box": { type: "TextInput", props: { value: types.text }, signals: { changed: text } },
  },
};
const freeform: SceneInfo = { ...scene, game: false };

const parsed = (code: string, info = scene, previous?: Program) => {
  const result = parseTypeScript(code, { scene: info, previous });
  if (result.problem) throw new Error(result.problem.message);
  return result.program;
};
const problems = (code: string, info = scene) =>
  check(parsed(code, info), info).diagnostics.map((d) => d.message);
const quiz = (members: string) => `import { Container, on } from "@sprocket/runtime";
import { Answer } from "./scenes";

export default class Quiz extends Container {
${members}
}
`;
const PICKED = quiz(`  private score: number = 0;

  @on(Answer.pressed)
  private onAnswerPressed(answer: Answer) {
    this.score = answer.worth + answer.position.x;
    answer.position.x = 4;
  }`);

describe("an event for any copy of a prefab", () => {
  test("reads and prints back the same, as a class", () => {
    const program = parsed(PICKED);
    expect(program.scripts[0]!.event).toEqual({
      kind: "signal",
      node: "Answer",
      signal: "pressed",
      params: [{ name: "answer", type: types.instance("Answer") }],
    });
    const print = (p: Program) => printTypeScript(p, undefined, scene, { className: "Quiz" }).code;
    expect(print(program)).toBe(PICKED);
    expect(print(parsed(PICKED, scene, program))).toBe(PICKED);
  });

  test("a prefab is imported under another name when the script also uses a node called that", () => {
    const code = PICKED.replace("{ Answer }", "{ Answer as AnswerScene }")
      .replace("import { Answer as", 'import { Answer } from "./scene";\nimport { Answer as')
      .replace("@on(Answer.", "@on(AnswerScene.")
      .replace("answer: Answer", "answer: AnswerScene")
      .replace("    this.score =", '    Answer.text = "Picked";\n    this.score =');
    const program = parsed(code);
    expect(program.scripts[0]!.event).toMatchObject({
      node: "Answer",
      params: [{ name: "answer", type: types.instance("Answer") }],
    });
    expect(printTypeScript(program, undefined, scene, { className: "Quiz" }).code).toBe(code);
  });

  test("reads and prints back the same, freeform, for a prefab with a space in its name", () => {
    const code = `import { print } from "@sprocket/runtime";
import { AnswerBox } from "./scenes";

AnswerBox.changed.listen((box: AnswerBox, text: string) => {
  console.log(box.value);
});
`;
    const program = parsed(code, freeform);
    expect(program.scripts[0]!.event).toMatchObject({ node: "Answer Box" });
    const out = printTypeScript(program, undefined, freeform).code;
    expect(out).toContain('import { AnswerBox } from "./scenes";');
    expect(out).toContain("AnswerBox.changed.listen((box: AnswerBox, text: string) => {");
    expect(printTypeScript(parsed(out, freeform), undefined, freeform).code).toBe(out);
    expect(check(program, freeform).diagnostics).toEqual([]);
  });

  test("prints as Python", () => {
    const { code } = printPython(parsed(PICKED), undefined, scene, { className: "Quiz" });
    expect(code).toContain("from scenes import Answer");
    expect(code).toContain("@on(Answer.pressed)");
    expect(code).toContain("def onAnswerPressed(self, answer: Answer):");
    expect(code).toContain("answer.position.x = 4");
  });

  test("without the copy as an input, it's the node with that name", () => {
    const program = parsed(quiz(`  @on(Answer.pressed)\n  private onAnswerPressed() {}`));
    expect(program.scripts[0]!.event).toMatchObject({ node: "Answer", params: [] });
    expect(printTypeScript(program, undefined, scene, { className: "Quiz" }).code).toContain(
      'import { Answer } from "./scene";',
    );
  });

  test("the checker knows the signal's inputs and the copy's properties", () => {
    const body = (line: string, params = "answer: Answer", from = "Answer.pressed") =>
      problems(quiz(`  @on(${from})\n  private onIt(${params}) {\n    ${line}\n  }`));
    expect(problems(PICKED)).toEqual([]);
    expect(body("let n: number = answer.length;")).toEqual([]);
    expect(body("let n: number = answer.letter;")).toHaveLength(1);
    expect(body("let n = answer.price;")).toEqual(["`Answer` has no property called `price`."]);
    expect(body("let n = answer.secret;")[0]).toContain("`secret` is private to Answer.ts.");
    expect(body("answer.worth = true;")).toHaveLength(1);
    expect(body("", "answer: Answer", "Answer.changed")).toEqual([
      "A Button doesn't send `changed`. It sends `pressed`.",
    ]);
    expect(body("", "answer: Answer, text: string")).toEqual([
      "`pressed` doesn't send anything for `text`.",
    ]);
    expect(body("", "box: AnswerBox, text: number", "AnswerBox.changed")).toEqual([
      "`text` is text.",
    ]);
    expect(body("", "gone: Gone", "Gone.pressed")).toContain("There's no scene named `Gone`.");
    expect(body("", "answer: Answer", "AnswerBox.changed")[0]).toContain("is `AnswerBox`");
  });

  test("a function can take the copy", () => {
    expect(
      problems(
        quiz(`  private grade(answer: Answer): number {
    return answer.worth;
  }

  @on(Answer.pressed)
  private onAnswerPressed(answer: Answer) {
    let n = this.grade(answer);
  }`),
      ),
    ).toEqual([]);
  });

  test("the copy's input is named for the prefab, unless the signal uses that name", () => {
    expect(copyParams(scene, "Answer Box", "changed").map((p) => p.name)).toEqual([
      "answerBox",
      "text",
    ]);
    const clash = { ...scene, copies: { Text: scene.copies!["Answer Box"]! } };
    expect(copyParams(clash, "Text", "changed").map((p) => p.name)).toEqual(["copy", "text"]);
  });
});

describe("running", () => {
  const props: Record<string, Value> = { worth: 2, "position.x": 3 };
  let gone = false;
  const copy = new CopyValue("Answer", {
    names: Object.keys(scene.copies!.Answer!.props),
    get: (name) => props[name],
    set: (name, value) => void (props[name] = value),
    gone: () => gone,
  });
  const start = (code: string) => {
    const errors: string[] = [];
    const runtime = new Runtime(parsed(code), {
      scene: { info: scene, get: () => 0, set: () => {} },
      onError: (e) => errors.push(e.message),
    });
    runtime.start();
    return { runtime, errors };
  };

  test("the handler reads and sets the copy that sent it", () => {
    const { runtime, errors } = start(PICKED);
    runtime.emit("Answer", "pressed", [], copy);
    runtime.tick(0);
    expect(errors).toEqual([]);
    expect(runtime.readGlobal("score")).toBe(5);
    expect(props["position.x"]).toBe(4);
  });

  test("a node's signal and a copy's don't mix", () => {
    const { runtime } = start(PICKED);
    runtime.emit("Answer", "pressed");
    runtime.tick(0);
    expect(runtime.readGlobal("score")).toBe(0);
    const node = start(
      quiz(`  private score: number = 0;\n
  @on(Answer.pressed)\n  private onAnswerPressed() {\n    this.score = 1;\n  }`),
    );
    node.runtime.emit("Answer", "pressed", [], copy);
    node.runtime.tick(0);
    expect(node.runtime.readGlobal("score")).toBe(0);
  });

  test("reading a removed copy says so", () => {
    gone = true;
    const { runtime, errors } = start(PICKED);
    runtime.emit("Answer", "pressed", [], copy);
    runtime.tick(0);
    expect(errors).toEqual([
      "This Answer was removed. Read what you need from it before removing it.",
    ]);
    gone = false;
  });
});
