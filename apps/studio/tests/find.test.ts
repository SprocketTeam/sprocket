import { b, check } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { findBlocks } from "../src/editor/canvas/blockFind.ts";
import type { Project } from "../src/project/model.ts";
import type { Analysis } from "../src/project/store.ts";
import { oneScene } from "./project.ts";

const say = b.do(b.call("print", b.text("Hi there")));
const pause = b.do(b.call("wait", b.num(2)));
const asText = b.call("toText", b.num(3));
const show = b.do(b.call("print", asText));
const note = b.comment("Greets the player");
const script = b.onStart([note, say, pause, show]);
const program = b.program({ scripts: [script] });
const project: Project = oneScene({
  id: "root",
  name: "Root",
  type: "Panel",
  props: {},
  children: [],
  scripts: [{ id: "main", name: "Main", program }],
});
const analyses = { main: { checked: check(program) } as Analysis };
const find = (query: string, options = {}) =>
  findBlocks(project, analyses, query, options)?.map((hit) => hit.blockId);

describe("find blocks", () => {
  test("finds blocks by label and by the add-block menu's aliases", () => {
    expect(find("wait")).toContain(pause.id);
    expect(find("green flag")).toContain(script.id);
    expect(find("toString")).toEqual([asText.id]);
  });

  test("finds typed-in values and comments", () => {
    expect(find("there")).toContain(
      say.kind === "expr" ? say.expr.kind === "call" && say.expr.args[0]!.id : "",
    );
    expect(find("greets")).toContain(note.id);
  });

  test("regex and match case", () => {
    expect(find("^Hi", { regex: true, matchCase: true })?.length).toBeGreaterThan(0);
    expect(find("^hi", { regex: true, matchCase: true })).toEqual([]);
    expect(findBlocks(project, analyses, "(", { regex: true })).toBeNull();
  });
});
