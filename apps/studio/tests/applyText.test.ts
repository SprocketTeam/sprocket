import { typescript } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { allScripts } from "../src/project/model.ts";
import { store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";

let workspaces = 0;

function platformer() {
  const template = TEMPLATES.find((t) => t.id === "platformer")!;
  store.openWorkspace(`apply-text-test-${++workspaces}`, template.make);
  const { script } = allScripts(store.state.project).find((r) => r.script.name === "Player")!;
  return { id: script.id, code: () => store.state.analyses[script.id]!.text.code };
}

const program = (id: string) =>
  allScripts(store.state.project).find((r) => r.script.id === id)!.script.program;

describe("Typing in the TypeScript view", () => {
  test("changes the script, keeping the ids of what it didn't touch", () => {
    const { id, code } = platformer();
    const before = program(id);
    const reloads = store.state.reloads[id] ?? 0;
    const text = code().replace(/(\n  public \w+[^=\n]*= )\d+;/, "$1123;");
    expect(text).not.toBe(code());
    expect(store.applyText(id, typescript, text).problem).toBeUndefined();
    expect(code()).toBe(text);
    expect(program(id).scripts.map((s) => s.id)).toEqual(before.scripts.map((s) => s.id));
    expect(program(id).globals.map((g) => g.id)).toEqual(before.globals.map((g) => g.id));
    expect(store.state.reloads[id]).toBe(reloads + 1);
    expect(store.state.timeline.at(-1)!.label).toBe("Edited Player.ts");
  });

  test("text that doesn't read leaves the script as it was", () => {
    const { id, code } = platformer();
    const before = program(id);
    const { problem } = store.applyText(id, typescript, `${code()}\nenum Mood { Happy }\n`);
    expect(problem?.message).toBe("Sprocket doesn't support `enum` yet.");
    expect(program(id)).toBe(before);
  });

  test("the same code again isn't an edit", () => {
    const { id, code } = platformer();
    const entries = store.state.timeline.length;
    expect(store.applyText(id, typescript, code()).problem).toBeUndefined();
    expect(store.state.timeline).toHaveLength(entries);
  });
});
