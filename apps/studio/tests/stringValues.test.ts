import { CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { b, types, type SceneInfo } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { literalAt, stringValues, valueCompletions } from "../src/editor/scene/stringValues.ts";

const scene: SceneInfo = {
  self: "Bricks",
  game: true,
  scenes: ["Main", "Win"],
  assets: [
    { id: "a1", name: "redBrick", kind: "image" },
    { id: "f1", name: "Pixel", kind: "font" },
  ],
  nodes: {
    Bricks: { type: "Node2D", props: {}, signals: {}, sounds: ["hit"] },
    Title: {
      type: "Text",
      props: { font: types.font, horizontalAlign: types.text },
      signals: {},
      choices: { horizontalAlign: ["left", "center"] },
    },
  },
};
const program = b.program({ records: [b.record("Row", { picture: types.image })] });

const CODE = (line: string) => `import { Node2D, type ImageAsset } from "@sprocket/runtime";
import { Title } from "./scene";

type Row = {
  picture: ImageAsset;
};

export default class Bricks extends Node2D {
  private rows: Row[] = [{ picture: "" }];

  show(picture: ImageAsset): void {
    ${line}
  }
}
`;

function complete(line: string) {
  const marked = CODE(line);
  const pos = marked.indexOf("|");
  const doc = marked.replace("|", "");
  const context = new CompletionContext(EditorState.create({ doc }), pos, false);
  const result = valueCompletions(context, stringValues(scene, program, "Bricks"));
  return (result as CompletionResult | null)?.options.map((o) => o.label) ?? null;
}

describe("completion inside quotes", () => {
  test("a record's field, an argument, and a comparison", () => {
    expect(complete('this.rows.push({ picture: "|" });')).toEqual(["redBrick", "None"]);
    expect(complete('this.show("|");')).toEqual(["redBrick", "None"]);
    expect(complete('if (picture === "|") {}')).toEqual(["redBrick", "None"]);
  });

  test("a prop's font and choices", () => {
    expect(complete('Title.font = "|";')).toEqual(["Pixel", "Default"]);
    expect(complete('Title.horizontalAlign = "|";')).toEqual(["left", "center"]);
  });

  test("sounds, scenes, and keys", () => {
    expect(complete('loadScene("|");')).toEqual(["Main", "Win"]);
    expect(complete('if (isKeyDown("|")) {}')).toContain("ArrowLeft");
    expect(complete('this.audio.play("|");')).toEqual(["hit"]);
  });

  test("still works while another line can't be read", () => {
    expect(complete('let x = ;\n    Title.font = "|";')).toEqual(["Pixel", "Default"]);
    expect(complete('let x = ;\n    this.rows.push({ picture: "|" });')).toEqual([
      "redBrick",
      "None",
    ]);
  });

  test("nothing in text that can be anything", () => {
    expect(complete('console.log("|");')).toBeNull();
    expect(complete("this.show(|);")).toBeNull();
  });
});

test("the text around the caret", () => {
  expect(literalAt('a("b", "cd")', 9)).toEqual({ from: 8, to: 10, value: "cd" });
  expect(literalAt('a("b", "cd")', 5)).toBeUndefined();
  expect(literalAt('// "b"', 4)).toBeUndefined();
});
