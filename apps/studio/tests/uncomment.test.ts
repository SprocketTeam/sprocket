import { b, parseTypeScript, printTypeScript, type Stmt } from "@sprocket/lang";
import { expect, test } from "vite-plus/test";
import { linesToUncomment, slashesOf } from "../src/editor/scene/uncomment.ts";

const CODE = `  // @on(Play.pressed)
  // private onPlay() {
  //   one();
  //   if (a) {
  //     two("}");
  //   } else {
  //     three();
  //   }
  //   four();
  // }
  go() {}`.split("\n");

const picked = (from: number, to = from) => linesToUncomment(CODE, from, to);

test("a line in a commented event brings the event, and the braces around both", () => {
  expect(picked(2)).toEqual([0, 1, 2, 9]);
  expect(picked(8)).toEqual([0, 1, 8, 9]);
  expect(picked(6)).toEqual([0, 1, 3, 5, 6, 7, 9]);
});

test("a block's first line brings the whole block", () => {
  expect(picked(3)).toEqual([0, 1, 3, 4, 5, 6, 7, 9]);
  expect(picked(1)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(picked(0)).toEqual(picked(1));
});

test("anything else is left to the editor", () => {
  expect(picked(10)).toBeUndefined();
  expect(linesToUncomment(["// a", "// b"], 0, 0)).toBeUndefined();
  expect(linesToUncomment(["// a() {", "// }", "b"], 0, 1)).toBeUndefined();
});

test("what stays commented in the event stays a disabled block", () => {
  const say = (text: string): Stmt => b.do(b.call("print", b.text(text)));
  const program = b.program({
    scripts: [{ ...b.onStart([say("a"), say("b"), say("c")]), disabled: true }],
  });
  const lines = printTypeScript(program).code.split("\n");
  const at = lines.findIndex((line) => line.includes('"b"'));
  for (const i of linesToUncomment(lines, at, at)!) {
    const { at: from, length } = slashesOf(lines[i]!)!;
    lines[i] = lines[i]!.slice(0, from) + lines[i]!.slice(from + length);
  }
  const back = parseTypeScript(
    `import { onStart } from "@sprocket/runtime";\n${lines.join("\n")}`,
    {
      previous: program,
    },
  );
  if (back.problem) throw new Error(back.problem.message);
  const [script] = back.program.scripts;
  expect(script!.disabled).toBeUndefined();
  expect(script!.body.map((s) => [s.kind, !!s.disabled])).toEqual([
    ["expr", true],
    ["expr", false],
    ["expr", true],
  ]);
});
