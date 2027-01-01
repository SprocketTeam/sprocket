import { b, check, types, type Program, type SceneInfo } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { withFirstQuote } from "../src/blocks/compose.ts";
import { completionsAt, rank, type Completion, type Point } from "../src/blocks/completion.ts";

const scene: SceneInfo = {
  nodes: { Greeting: { type: "Label", props: { text: types.text }, signals: {} } },
};

function script() {
  const score = b.let("score", b.num(0));
  const goals = b.let("goals", b.list(types.text));
  const program = b.program({ scripts: [b.onStart([score, goals])] });
  return { program, point: { kind: "statement", position: `${goals.id}:after` } as Point };
}

function built(query: string, program: Program, point: Point): Completion[] {
  return rank(completionsAt(program, check(program), point, scene), query, []).filter((c) =>
    c.key.startsWith("compose:"),
  );
}

describe("typing blocks whole", () => {
  test('reads Scratch\'s spelling: if "text" == name then', () => {
    const { program, point } = script();
    const [first] = built('if "text" == score then', program, point);
    expect(first?.label).toBe('if "text" == score then');
    expect(first?.block).toMatchObject({
      type: "sp_if",
      extraState: { hasElse: false },
      inputs: {
        CONDITION: {
          block: {
            type: "sp_binary",
            fields: { OP: "==" },
            inputs: { LEFT: { shadow: { type: "sp_text", fields: { TEXT: "text" } } } },
          },
        },
      },
    });
  });

  test("else gives the if-else block, and a half-typed word is finished", () => {
    const { program, point } = script();
    expect(built("if score > 1 then else", program, point)[0]?.block).toMatchObject({
      type: "sp_if",
      extraState: { hasElse: true },
    });
    const [first, second] = built("if score > 1 th", program, point);
    expect(first?.label).toBe("if score > 1 then");
    expect(second?.label).toBe("if score > 1 then else");
  });

  test("fills fields as well as inputs: for each g in goals", () => {
    const { program, point } = script();
    expect(built("for each g in goals", program, point)[0]?.block).toMatchObject({
      type: "sp_for_each",
      fields: { ITEM: "g" },
      inputs: { LIST: { block: { type: "sp_var", fields: { NAME: "goals" } } } },
    });
  });

  test("types an entry by its label: set score to score + 1", () => {
    const { program, point } = script();
    expect(built("set score to score + 1", program, point)[0]?.block).toMatchObject({
      type: "sp_set",
      fields: { NAME: "score" },
      inputs: { VALUE: { block: { type: "sp_binary", fields: { OP: "+" } } } },
    });
  });

  test("node names match whatever their case: set text of greeting to hi", () => {
    const { program, point } = script();
    expect(built("set text of greeting to hi", program, point)[0]?.block).toMatchObject({
      type: "sp_set_prop",
      fields: { NODE: "Greeting", PROP: "text" },
      inputs: { VALUE: { shadow: { type: "sp_text", fields: { TEXT: "hi" } } } },
    });
    expect(built('greeting.text = "Hi"', program, point)[0]?.block).toMatchObject({
      type: "sp_set_prop",
      fields: { NODE: "Greeting", PROP: "text" },
    });
  });

  test("types an if then else value as code: score > 5 ? 1 : 0", () => {
    const { program, point } = script();
    expect(built("set score to score > 5 ? 1 : 0", program, point)[0]?.block).toMatchObject({
      type: "sp_set",
      inputs: {
        VALUE: {
          block: {
            type: "sp_conditional",
            inputs: { CONDITION: { block: { type: "sp_binary", fields: { OP: ">" } } } },
          },
        },
      },
    });
  });

  test("types casting the Scratch way: score as text", () => {
    const say = b.do(b.call("print", b.hole()));
    const p = b.program({ scripts: [b.onStart([b.let("score", b.num(0)), say])] });
    const [first] = rank(
      completionsAt(p, check(p), { kind: "value", parentId: say.id, input: "ARG0" }, scene),
      "score as text",
      [],
    ).filter((c) => c.key.startsWith("compose:"));
    expect(first?.block).toMatchObject({ type: "sp_call", extraState: { name: "toText" } });
  });

  test("a name that isn't a variable is text first, then a new variable", () => {
    const { program, point } = script();
    const [text, made] = built("return hi", program, point);
    expect(text).toMatchObject({
      label: 'return "hi"',
      detail: "composite",
      block: {
        type: "sp_return",
        inputs: { VALUE: { shadow: { type: "sp_text", fields: { TEXT: "hi" } } } },
      },
    });
    expect(made).toMatchObject({
      label: "return hi",
      detail: "composite, new variable",
      block: {
        type: "sp_let",
        fields: { NAME: "hi" },
        next: { block: { type: "sp_return" } },
      },
    });
  });

  test("set on a name that isn't a variable offers let", () => {
    const { program, point } = script();
    for (const typed of ["set lives to 3", 'set "lives" to 3']) {
      const [made] = built(typed, program, point);
      expect(made).toMatchObject({
        label: "let lives = 3",
        detail: "composite, new variable",
        block: { type: "sp_let", fields: { NAME: "lives" } },
      });
    }
    expect(built("set score to 3", program, point)[0]?.block).toMatchObject({ type: "sp_set" });
  });

  test("new makes an object: let pet = new Dog", () => {
    const score = b.let("score", b.num(0));
    const program = b.program({
      scripts: [b.onStart([score])],
      classes: [b.class("Dog", [b.ctor({ name: types.text }, [])])],
    });
    const point: Point = { kind: "statement", position: `${score.id}:after` };
    for (const typed of ['let pet = new Dog("Rex")', 'let pet = (new Dog("Rex"))']) {
      expect(built(typed, program, point)[0]?.block).toMatchObject({
        type: "sp_let",
        fields: { NAME: "pet" },
        inputs: { VALUE: { block: { type: "sp_new", fields: { CLASS: "Dog" } } } },
      });
    }
  });

  test("new only makes an object of a class that exists", () => {
    const score = b.let("score", b.num(0));
    const program = b.program({ scripts: [b.onStart([score])] });
    const point: Point = { kind: "statement", position: `${score.id}:after` };
    const made = built("let pet = new Thing2", program, point);
    expect(made.some((c) => JSON.stringify(c.block).includes("sp_new"))).toBe(false);
  });

  test("in a constructor, a field's name sets the field", () => {
    const ctor = b.ctor({ start: types.number }, []);
    const program = b.program({
      classes: [b.class("Dog", [b.classField("age", types.number), ctor])],
    });
    const point: Point = { kind: "statement", position: `${ctor.id}:body` };
    for (const typed of ["set age to start", "age = start"])
      expect(built(typed, program, point)[0]).toMatchObject({
        label: "set this.age to start",
        block: {
          type: "sp_set_field",
          fields: { NAME: "age" },
          inputs: { VALUE: { block: { type: "sp_var", fields: { NAME: "start" } } } },
        },
      });
  });

  test("says so when it makes a new variable", () => {
    const { program, point } = script();
    const [made] = built("lives = 3", program, point);
    expect(made).toMatchObject({ detail: "composite, new variable", block: { type: "sp_let" } });
    const [set] = built("score = score + 2 * 3", program, point);
    expect(set).toMatchObject({ detail: "composite", block: { type: "sp_set" } });
    // One chain, score + 2 × 3; it reads back with 2 * 3 first.
    expect(set?.block?.inputs?.VALUE?.block).toMatchObject({
      fields: { OP: "+", OP2: "*" },
      extraState: { terms: 3 },
    });
  });

  test("reads the TypeScript view: return lists, node properties, builtins", () => {
    const { program, point } = script();
    expect(built("return [2, 2, 2]", program, point)[0]?.block).toMatchObject({
      type: "sp_return",
      inputs: { VALUE: { block: { type: "sp_list", extraState: { count: 3 } } } },
    });
    expect(built('Greeting.text = "Hi"', program, point)[0]?.block).toMatchObject({
      type: "sp_set_prop",
      fields: { NODE: "Greeting", PROP: "text" },
    });
    expect(built('console.log("hi")', program, point)[0]?.block).toMatchObject({
      type: "sp_call_statement",
      extraState: { name: "print" },
    });
  });

  test("finishes half-typed code with empty slots and closing brackets", () => {
    const { program, point } = script();
    expect(built("return [2", program, point)[0]?.label).toBe("return [2]");
    expect(built("return [2,", program, point)[0]?.label).toBe("return [2, ()]");
    expect(built('print("hi', program, point)[0]?.label).toBe('print("hi")');
  });

  test("leaves single words and numbers to the search", () => {
    const { program, point } = script();
    expect(built("repeat", program, point)).toEqual([]);
    expect(built("12", program, point)).toEqual([]);
  });

  test("finds symbols by what people type for them", () => {
    const branch = b.if(b.hole(), []);
    const program = b.program({ scripts: [b.onStart([branch])] });
    const set = completionsAt(program, check(program), {
      kind: "value",
      parentId: branch.id,
      input: "CONDITION",
    });
    expect(rank(set, "equals", []).map((c) => c.label)).toContain("() = ()");
  });

  test('reads Scratch\'s words inside an operator: if text of Greeting = "hi" then', () => {
    const { program, point } = script();
    expect(built("if text of Greeting =", program, point)[0]?.label).toBe(
      "if text of Greeting = ()",
    );
    expect(built('if text of Greeting = "hi" then', program, point)[0]?.block).toMatchObject({
      type: "sp_if",
      inputs: {
        CONDITION: {
          block: {
            type: "sp_binary",
            fields: { OP: "==" },
            inputs: { LEFT: { block: { type: "sp_prop", fields: { NODE: "Greeting" } } } },
          },
        },
      },
    });
  });

  test("a slot on a block outside any script still offers values", () => {
    const { program } = script();
    const set = completionsAt(
      program,
      check(program),
      { kind: "value", parentId: "loose", input: "RIGHT" },
      scene,
    );
    expect(set.items.map((c) => c.label)).toContain("text of Greeting");
  });
});

describe("search shows only what was typed", () => {
  const { program, point } = script();
  const at = (where: Point, q: string) =>
    rank(completionsAt(program, check(program), where, scene), q, []);
  const labels = (where: Point, q: string) => at(where, q).map((c) => c.label);
  const top: Point = { kind: "top" };

  test("a new variable with its value is the only match", () => {
    for (const where of [top, point])
      for (const q of ['let hi = "hi', 'let hi = "hi"'])
        expect(labels(where, q), q).toEqual(['let hi = "hi"']);
    expect(at(top, "let hi = 5").map((c) => c.block?.type)).toEqual(["sp_let"]);
  });

  test("text missing its first quote is read as text", () => {
    expect(at(top, 'abc"')[0]).toMatchObject({ label: "“abc”", block: { type: "sp_text" } });
    expect(at(top, "abc'")[0]?.block?.fields).toEqual({ TEXT: "abc" });
    for (const q of ['print abc"', "print abc'", "print abc”"])
      expect(labels(point, q), q).toEqual(['print "abc"']);
    expect(labels(point, 'print hello, world!"')[0]).toBe('print "hello, world!"');
    expect(labels(point, 'if score == bob" then')[0]).toBe('if score == "bob" then');
    expect(labels(point, 'print abc" + "def"')[0]).toBe('print "abc" + "def"');
  });

  test("an unclosed last quote and an apostrophe still work", () => {
    expect(labels(point, 'print "abc')[0]).toBe('print "abc"');
    expect(at(top, "it's\"")[0]?.block?.fields).toEqual({ TEXT: "it's" });
    expect(withFirstQuote("don't")).toEqual([]);
    expect(withFirstQuote('print "abc" + "def"')).toEqual([]);
  });

  test("a name that isn't a variable yet comes last, as a block of its own", () => {
    const last = (where: Point, q: string) => at(where, q).at(-1);
    expect(last(top, "speed")).toMatchObject({
      key: "name:speed",
      block: { type: "sp_var", fields: { NAME: "speed" } },
    });
    // A value can't go in a script's stack, so it goes on the canvas.
    expect(last(point, "speed")?.loose).toBe(true);
    expect(last(top, "speed")?.loose).toBeUndefined();
    expect(last(point, "score")?.key).not.toBe("name:score");
    expect(last(point, "this")).toMatchObject({ key: "keyword:this", loose: true });
    expect(labels(point, "true")).not.toContain("name:true");
  });
});

describe("an event and its first block, typed together", () => {
  const events: SceneInfo = {
    nodes: {
      AddButton: { type: "Button", props: {}, signals: { pressed: [] } },
      Greeting: { type: "Label", props: { text: types.text }, signals: {} },
    },
  };
  const program = b.program({
    globals: [b.let("count", b.num(0), types.number)],
  });
  const top = (q: string) =>
    rank(completionsAt(program, check(program), { kind: "top" }, events), q, []).filter((c) =>
      c.key.startsWith("compose:"),
    );

  test("when AddButton pressed count = count + 1 builds the hat with set inside", () => {
    const [first] = top("when AddButton pressed count = count + 1");
    expect(first?.label).toBe("when AddButton pressed count = count + 1");
    expect(first?.block).toMatchObject({
      type: "sp_when_signal",
      fields: { NODE: "AddButton", SIGNAL: "pressed" },
      next: {
        block: {
          type: "sp_set",
          fields: { NAME: "count" },
          inputs: { VALUE: { block: { type: "sp_binary", fields: { OP: "+" } } } },
        },
      },
    });
  });

  test("the inside can be typed Scratch-style too", () => {
    expect(top("when AddButton pressed set count to 3")[0]?.block).toMatchObject({
      type: "sp_when_signal",
      next: { block: { type: "sp_set", fields: { NAME: "count" } } },
    });
  });

  test("the inside can set a node's property: set text of Greeting to Hello!", () => {
    for (const q of [
      "when AddButton pressed set text of Greeting to Hello",
      "when AddButton pressed set text of Greeting to Hello!",
      'when AddButton pressed Greeting.text = "Hello!"',
    ])
      expect(top(q)[0]?.block, q).toMatchObject({
        type: "sp_when_signal",
        next: { block: { type: "sp_set_prop", fields: { NODE: "Greeting", PROP: "text" } } },
      });
    expect(
      top("when AddButton pressed set text of Greeting to Nice work!")[0]?.block?.next?.block,
    ).toMatchObject({ inputs: { VALUE: { shadow: { fields: { TEXT: "Nice work!" } } } } });
  });

  test("x += 1 and x++ mean set x to x + 1", () => {
    for (const q of ["when AddButton pressed count += 1", "when AddButton pressed count++"])
      expect(top(q)[0]?.block).toMatchObject({
        next: {
          block: {
            type: "sp_set",
            fields: { NAME: "count" },
            inputs: { VALUE: { block: { type: "sp_binary", fields: { OP: "+" } } } },
          },
        },
      });
    expect(top("count -= 2")[0]?.block).toMatchObject({
      type: "sp_set",
      inputs: { VALUE: { block: { type: "sp_binary", fields: { OP: "-" } } } },
    });
  });

  test("a hat alone still matches, with no body", () => {
    expect(top("when AddButton pressed")[0]?.block?.next).toBeUndefined();
  });
});
