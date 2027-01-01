import {
  b,
  check,
  parseTypeScript,
  printPython,
  printTypeScript,
  type Questions,
} from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { completionsAt, rank } from "../src/blocks/completion.ts";
import { createNode } from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import {
  dropQuestions,
  gameQuestions,
  questions,
  type Question,
} from "../src/editor/scene/questions.ts";
import { attach, oneScene } from "./project.ts";

const program = () =>
  b.program({
    scripts: [
      b.onStart([
        b.if(
          b.call("confirm", b.text("Start again?")),
          [b.do(b.call("print", b.text("yes")))],
          [b.do(b.call("print", b.text("no")))],
        ),
      ]),
    ],
  });

const asks = () =>
  b.program({
    scripts: [
      b.onStart([b.do(b.call("print", b.op(b.text("Hi "), "+", b.call("ask", b.text("Name?")))))]),
    ],
  });

function play(on: Questions = gameQuestions, code = program()) {
  const root = createNode("Group2D", "World");
  attach(root, { id: "s", name: "World", program: code });
  const lines: string[] = [];
  const session = new AppSession(oneScene(root), {
    print: (_n, _s, text) => lines.push(text),
    error: (_n, _s, message) => lines.push(`error: ${message}`),
    info: (message) => lines.push(`info: ${message}`),
    ...on,
  });
  session.run();
  session.tick(0.02);
  return { session, lines };
}

const answer = (question: Question, value?: boolean | string) =>
  (question.answer as (value?: boolean | string) => void)(value);

describe("confirm and ask", () => {
  test("the script waits for the answer", () => {
    for (const yes of [true, false]) {
      const { session, lines } = play();
      session.tick(0.02);
      expect(lines).toEqual([]);
      expect(questions.get().map((q) => q.text)).toEqual(["Start again?"]);
      answer(questions.get()[0]!, yes);
      expect(questions.get()).toEqual([]);
      session.tick(0.02);
      expect(lines).toEqual([yes ? "yes" : "no"]);
      session.dispose();
    }
  });

  test("ask gives what was typed, and Cancel gives empty text", () => {
    for (const [typed, said] of [
      ["Ana", "Hi Ana"],
      [undefined, "Hi "],
    ] as const) {
      const { session, lines } = play(gameQuestions, asks());
      expect(questions.get()).toMatchObject([{ kind: "ask", text: "Name?" }]);
      answer(questions.get()[0]!, typed);
      session.tick(0.02);
      expect(lines).toEqual([said]);
      session.dispose();
    }
  });

  test("stopping takes the question away", () => {
    const { session, lines } = play();
    session.dispose();
    expect(questions.get()).toEqual([]);
    expect(lines).toEqual([]);
    dropQuestions();
  });

  test("where nothing can ask, the answer is no, or empty", () => {
    expect(play({}).lines).toEqual(["no"]);
    expect(play({}, asks()).lines).toEqual(["Hi "]);
  });

  test("they read back from TypeScript, and print as Python", () => {
    for (const [made, ts, py] of [
      [program(), 'if (await confirm("Start again?")) {', 'if await confirm("Start again?"):'],
      [asks(), '"Hi " + await ask("Name?")', 'await ask("Name?")'],
    ] as const) {
      const { code } = printTypeScript(made);
      expect(code).toContain(ts);
      const read = parseTypeScript(code);
      if (read.problem) throw new Error(read.problem.message);
      expect(printTypeScript(read.program).code).toBe(code);
      expect(printPython(made).code).toContain(py);
    }
  });

  test("the old words find the blocks", () => {
    const found = (text: string) =>
      rank(completionsAt(program(), check(program()), { kind: "top" }), text, []).map(
        (c) => c.label,
      );
    expect(found("ask yes or no")).toContain("confirm () and wait");
    expect(found("ask")).toContain("ask () and wait");
  });
});
