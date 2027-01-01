import { memoryStorage } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { allNodes } from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { quiz } from "../src/project/apps/quiz.ts";

const GREEN = "#2e7d52";
const RED = "#b0453a";
const PLAIN = "#ffffff";

function open(storage = memoryStorage()) {
  const project = quiz();
  const errors: string[] = [];
  const session = new AppSession(project, {
    print: () => {},
    storage: () => storage,
    error: (node, _script, message) => errors.push(`${node.name}: ${message}`),
    info: (message) => errors.push(message),
  });
  session.run();
  const tick = () => session.tick(1 / 60);
  const text = (name: string) => session.prop(session.idOf(name)!, "text");
  const press = (name: string, id = session.idOf(name)) => {
    session.press(name, "", id);
    tick();
  };
  const answers = () => {
    const ids = session.tree!.spawned?.[session.idOf("Answers")!] ?? [];
    return ids.map(({ id, fields }) => ({
      id,
      right: Object.values(fields!).some((f) => f.right === true),
      text: session.prop(id, "text") as string,
      background: session.prop(id, "background"),
    }));
  };
  const pick = (right: boolean) => {
    const one = answers().find((a) => a.right === right)!;
    press("Answer", one.id);
    return one.id;
  };
  const score = () =>
    session.runtimes.find((r) => r.node.name === "Stats")!.runtime.readGlobal("score");
  return { project, session, errors, text, press, answers, pick, score, tick };
}

describe("Quiz template", () => {
  test("the Quiz page has no answers of its own, only a place for them", () => {
    const { project } = open();
    const page = project.scenes.find((s) => s.name === "Quiz")!;
    const nodes = allNodes(page.root);
    expect(nodes.find((n) => n.name === "Answers")!.children).toEqual([]);
    expect(nodes.filter((n) => n.type === "Button").map((n) => n.name)).toEqual(["NextButton"]);
  });

  test("a whole quiz, right and wrong, with as many answers as each question has", () => {
    const { session, errors, text, press, answers, pick, score } = open();
    press("StartButton");
    const counts = new Set<number>();
    const asked = new Set<unknown>();
    let right = 0;
    for (let i = 0; i < 10; i++) {
      expect(text("Count")).toBe(`${i + 1} of 10`);
      asked.add(text("Question"));
      const shown = answers();
      counts.add(shown.length);
      expect(new Set(shown.map((a) => a.text)).size).toBe(shown.length);
      expect(shown.map((a) => a.background)).toEqual(shown.map(() => PLAIN));
      expect(shown.filter((a) => a.right)).toHaveLength(1);

      const correct = i % 3 !== 1;
      const wrong = shown.find((a) => !a.right)!.text;
      pick(correct);
      if (correct) right++;
      session.tick(1 / 60);
      expect(score()).toBe(right);
      expect(text("Verdict") === "Correct").toBe(correct);
      expect(text("Why")).not.toBe("");
      for (const a of answers())
        expect(a.background).toBe(a.right ? GREEN : !correct && a.text === wrong ? RED : PLAIN);

      // Another pick changes nothing.
      pick(!correct);
      expect(score()).toBe(right);
      press("NextButton");
      if (i < 9) expect(answers().some((a) => shown.some((old) => old.id === a.id))).toBe(false);
    }
    expect(counts).toEqual(new Set([2, 3, 4]));
    expect(asked.size).toBe(10);
    expect(session.playing?.name).toBe("Results");
    expect(text("ScoreText")).toBe("7 of 10");
    expect(text("BestText")).toBe("New best");
    press("HomeButton");
    expect(text("BestText")).toBe("Best: 7 of 10");
    expect(errors).toEqual([]);
  });

  test("the best score is there the next time", () => {
    const storage = memoryStorage();
    const { press, pick, text } = open(storage);
    press("StartButton");
    for (let i = 0; i < 10; i++) {
      pick(i < 4);
      press("NextButton");
    }
    expect(text("BestText")).toBe("New best");
    expect(open(storage).text("BestText")).toBe("Best: 4 of 10");
  });

  test("new answers have their text before the next frame", () => {
    const { session, answers } = open();
    session.press("StartButton", "", session.idOf("StartButton"));
    expect(answers().length).toBeGreaterThan(1);
    expect(answers().map((a) => a.text)).not.toContain("Answer");
  });
});
