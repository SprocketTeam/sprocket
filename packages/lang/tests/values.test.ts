import { describe, expect, test } from "vite-plus/test";
import { b } from "../src/build.ts";
import { check } from "../src/check.ts";
import { parseTypeScript } from "../src/typescript/parse.ts";
import { printTypeScript } from "../src/typescript/print.ts";
import { printPython } from "../src/python/print.ts";
import { types, type Program, type SceneInfo, type Stmt } from "../src/ast.ts";
import { fitsMenu, knownValues, labelOf } from "../src/values.ts";

const scene: SceneInfo = {
  self: "Hero",
  scenes: ["Main", "Win"],
  buses: ["Master", "Music"],
  sounds: ["jump", "hit"],
  assets: [
    { id: "a1", name: "redBrick", kind: "image" },
    { id: "f1", name: "Pixel", kind: "font" },
  ],
  nodes: {
    Hero: {
      type: "Text",
      props: { image: types.image, font: types.font, horizontalAlign: types.text },
      signals: {},
      choices: { horizontalAlign: ["left", "center", "right"] },
      sounds: ["jump"],
    },
  },
};

const messages = (program: Program) => check(program, scene).diagnostics.map((d) => d.message);
const onStart = (...body: Stmt[]) => b.program({ scripts: [b.onStart(body)] });

const row = (picture: string) =>
  b.program({
    records: [b.record("Row", { picture: types.image, points: types.number })],
    globals: [
      b.let(
        "rows",
        b.list(types.record("Row"), b.rec("Row", { picture: b.text(picture), points: b.num(1) })),
      ),
    ],
  });

describe("values from a known set", () => {
  test("an unknown image, wherever an Image is expected", () => {
    expect(messages(row("asset:a1"))).toEqual([]);
    expect(messages(row(""))).toEqual([]);
    expect(messages(row("https://example.com/a.png"))).toEqual([]);
    expect(messages(row("🧱"))).toEqual([]);
    expect(messages(row("asset:gone"))).toEqual(["There's no image called `gone`."]);
    expect(messages(row("redBrik"))).toEqual(["There's no image called `redBrik`."]);
    expect(messages(row("asset:f1"))).toEqual(["`Pixel` is a font, not an image."]);
  });

  test("props with choices, keys, cursors, buses, and sounds", () => {
    expect(messages(onStart(b.setProp("Hero", "horizontalAlign", b.text("middle"))))).toEqual([
      "`horizontalAlign` can't be `middle`. It can be `left`, `center`, or `right`.",
    ]);
    expect(messages(onStart(b.do(b.call("setCursor", b.text("hand")))))).toEqual([
      "There's no cursor called `hand`.",
    ]);
    expect(messages(onStart(b.playSound(b.text("hit"))))).toEqual([
      "There's no sound named `hit` on Hero.",
    ]);
  });

  test("computed text still goes in, and an Image reads as text", () => {
    const program = onStart(
      b.let("name", b.text("a1")),
      b.setProp("Hero", "image", b.op(b.text("asset:"), "+", b.v("name"))),
      b.let("words", b.op(b.prop("Hero", "image"), "+", b.text("!"))),
      b.do(b.call("print", b.call("length", b.prop("Hero", "image")))),
    );
    expect(messages(program).filter((m) => !m.includes("print"))).toEqual([]);
  });

  test("each slot says which set it takes from", () => {
    const align = b.text("left");
    const image = b.text("asset:a1");
    const program = onStart(
      b.if(b.op(b.prop("Hero", "horizontalAlign"), "==", align), [
        b.setProp("Hero", "image", image),
      ]),
    );
    const { values } = check(program, scene);
    expect(values.get(align.id)).toMatchObject({ kind: "options", name: "horizontalAlign" });
    expect(values.get(image.id)).toEqual({ kind: "image" });
  });

  test("names to show, and what a menu can stand for", () => {
    const set = { kind: "image" } as const;
    expect(knownValues(set, scene).map((v) => v.label)).toEqual(["redBrick", "None"]);
    expect(labelOf(set, "asset:a1", scene)).toBe("redBrick");
    expect(labelOf(set, "asset:gone", scene)).toBe("gone");
    expect(fitsMenu(set, "asset:gone")).toBe(true);
    expect(fitsMenu(set, "https://example.com/a.png")).toBe(false);
  });
});

describe("the types in code", () => {
  test("print by name with a type import, and read back", () => {
    const program = row("asset:a1");
    const { code } = printTypeScript(program, new Set(), scene);
    expect(code).toContain('import { type ImageAsset } from "@sprocket/runtime";');
    expect(code).toContain("picture: ImageAsset;");
    const back = parseTypeScript(code, { scene });
    if (back.problem) throw new Error(back.problem.message);
    expect(back.program.records[0]!.fields[0]!.type).toEqual(types.image);
    expect(printTypeScript(back.program, new Set(), scene).code).toBe(code);
  });

  test("a list of them keeps its type", () => {
    const program = b.program({
      globals: [b.let("pictures", b.list(types.image, b.text("asset:a1")))],
    });
    const { code } = printTypeScript(program, new Set(), scene);
    expect(code).toContain("let pictures: ImageAsset[] = [");
    const back = parseTypeScript(code, { scene });
    if (back.problem) throw new Error(back.problem.message);
    expect(printTypeScript(back.program, new Set(), scene).code).toBe(code);
    expect(back.program.globals[0]!.value).toMatchObject({ elementType: types.image });
  });

  test("Python has them as str", () => {
    expect(printPython(row("asset:a1"), new Set(), scene).code).toContain("picture: str");
  });
});
