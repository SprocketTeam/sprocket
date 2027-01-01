import { afterAll, beforeAll, expect, test, vi } from "vite-plus/test";
import { b, types } from "@sprocket/lang";
import { lineFrom, symbolsOf, symbolTrail } from "../src/editor/shell/goTo.ts";
import { allScripts } from "../src/project/model.ts";
import { store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";

beforeAll(() => vi.stubGlobal("matchMedia", () => ({ matches: false })));
afterAll(() => vi.unstubAllGlobals());

test("every symbol of a template's scripts has a line to go to", () => {
  store.openWorkspace("go-to-test", TEMPLATES.find((t) => t.id === "platformer")!.make);
  const found = allScripts(store.state.project).flatMap(({ script }) => {
    const { lines } = store.state.analyses[script.id]!.text;
    return symbolsOf(script.program).map((s) => ({ ...s, line: lines.get(s.id) }));
  });
  expect(found.length).toBeGreaterThan(10);
  expect(found.filter((s) => s.line === undefined)).toEqual([]);
});

test("a line number stays inside the script", () => {
  expect(lineFrom("12", 40)).toBe(12);
  expect(lineFrom(" 0 ", 40)).toBe(1);
  expect(lineFrom("99", 40)).toBe(40);
  expect(lineFrom("", 40)).toBeUndefined();
  expect(lineFrom("abc", 40)).toBeUndefined();
});

test("a block's trail is the event or function it's in, however deep", () => {
  const deep = b.set("score", b.num(1));
  const program = b.program({
    globals: [b.let("score", b.num(0), types.number)],
    functions: [b.fn("reset", {}, types.void, [b.repeat(b.num(2), [deep])])],
    scripts: [b.onStart([b.set("score", b.num(3))])],
  });
  expect(symbolTrail(program, deep.id).map((s) => s.kind)).toEqual(["Function"]);
  const hat = program.scripts[0]!.id;
  expect(symbolTrail(program, hat).map((s) => s.name)).toEqual(["when Run clicked"]);
  expect(symbolTrail(program, "gone")).toEqual([]);
});
