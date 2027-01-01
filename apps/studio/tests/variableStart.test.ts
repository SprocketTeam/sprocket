import { describe, expect, test } from "vite-plus/test";
import { b, types } from "@sprocket/lang";
import { writtenValue } from "../src/project/startValues.ts";
import { attach, oneScene } from "./project.ts";
import { allScripts, createNode } from "../src/project/model.ts";
import { store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";

let workspaces = 0;

function scriptWithNumber() {
  const template = TEMPLATES.find((t) => t.id === "platformer")!;
  store.openWorkspace(`variable-start-test-${++workspaces}`, template.make);
  const found = allScripts(store.state.project)
    .map((r) => r.script)
    .flatMap((script) =>
      script.program.globals
        .filter((g) => g.value.kind === "number")
        .map((global) => ({ script, global })),
    )[0]!;
  return { id: found.script.id, name: found.global.name, globalId: found.global.id };
}

const globalOf = (id: string, name: string) =>
  allScripts(store.state.project)
    .find((r) => r.script.id === id)!
    .script.program.globals.find((g) => g.name === name)!;

describe("A script variable's starting value", () => {
  test("changes the literal in the script, keeping its ids", () => {
    const { id, name, globalId } = scriptWithNumber();
    store.setVariableStart(id, name, 42);
    const global = globalOf(id, name);
    expect(global.id).toBe(globalId);
    expect(global.value).toMatchObject({ kind: "number", value: 42 });
    expect(store.state.analyses[id]!.text.code).toMatch(new RegExp(`${name}[^=\\n]*= 42;`));
  });

  test("a list takes new items, keeping the blocks of the ones that stay", () => {
    const type = types.list(types.record("Song"));
    const song = (title: string, beats: number) =>
      b.rec("Song", { title: b.text(title), beats: b.num(beats) });
    const songs = b.let(
      "songs",
      b.list(types.record("Song"), song("Drift", 4), song("Tide", 3)),
      type,
    );
    const program = b.program({
      records: [b.record("Song", { title: types.text, beats: types.number })],
      globals: [
        songs,
        b.let(
          "mixed",
          b.list(types.number, b.op(b.num(1), "+", b.num(2))),
          types.list(types.number),
        ),
      ],
    });
    const root = createNode("Container", "Main");
    attach(root, { id: "songs", name: "Main", program });
    store.openWorkspace(`variable-start-test-${++workspaces}`, () => oneScene(root));
    const start = globalOf("songs", "songs").value;
    expect(writtenValue(start)).toEqual([
      { title: "Drift", beats: 4 },
      { title: "Tide", beats: 3 },
    ]);
    store.setVariableStart("songs", "songs", [
      { title: "Tide", beats: 3 },
      { title: "", beats: 0 },
    ]);
    const next = globalOf("songs", "songs").value;
    expect(writtenValue(next)).toEqual([
      { title: "Tide", beats: 3 },
      { title: "", beats: 0 },
    ]);
    if (start.kind !== "list" || next.kind !== "list") throw new Error("Not a list");
    expect(next.items[0]).toBe(start.items[1]);
    expect(writtenValue(globalOf("songs", "mixed").value)).toBeUndefined();
  });

  test("a value of another kind is ignored", () => {
    const { id, name } = scriptWithNumber();
    const before = globalOf(id, name);
    store.setVariableStart(id, name, "fast");
    expect(globalOf(id, name)).toBe(before);
  });
});
