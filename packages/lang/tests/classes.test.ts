import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import {
  b,
  check,
  ObjectValue,
  parseTypeScript,
  printPython,
  printTypeScript,
  Runtime,
  types,
  type Program,
} from "../src/index.ts";

const messages = (program: Program) => check(program).diagnostics.map((d) => d.message);
const say = (value: ReturnType<typeof b.num>) => b.do(b.call("print", value));

function run(program: Program, ticks = 1) {
  const output: string[] = [];
  const runtime = new Runtime(program, { print: (text) => output.push(text) });
  runtime.start();
  for (let i = 0; i < ticks; i++) runtime.tick(1 / 60);
  return { output, runtime };
}

function counterClass() {
  return b.class("Counter", [
    b.classField("made", types.number, b.num(0), { static: true }),
    b.classField("count", types.number, undefined, { access: "private" }),
    b.ctor({ start: types.number }, [
      b.setField(b.this(), "count", b.v("start")),
      b.setStatic("Counter", "made", b.op(b.static("Counter", "made"), "+", b.num(1))),
    ]),
    b.method("increment", { by: types.number }, types.void, [
      b.setField(b.this(), "count", b.op(b.field(b.this(), "count"), "+", b.v("by"))),
    ]),
    b.method("value", {}, types.number, [b.return(b.field(b.this(), "count"))]),
    b.method("zero", {}, types.instance("Counter"), [b.return(b.new("Counter", b.num(0)))], {
      static: true,
    }),
  ]);
}

function animals() {
  return [
    b.class("Animal", [
      b.classField("name", types.text, undefined, { access: "protected" }),
      b.ctor({ name: types.text }, [b.setField(b.this(), "name", b.v("name"))]),
      b.method("speak", {}, types.text, [
        b.return(b.op(b.field(b.this(), "name"), "+", b.text(" makes a sound"))),
      ]),
    ]),
    b.class(
      "Dog",
      [
        b.classField("tricks", types.number, b.num(0)),
        b.ctor({ name: types.text }, [
          b.super(b.v("name")),
          b.setField(b.this(), "tricks", b.num(2)),
        ]),
        b.method("speak", {}, types.text, [
          b.return(b.op(b.field(b.this(), "name"), "+", b.text(" barks"))),
        ]),
      ],
      "Animal",
    ),
  ];
}

function zoo() {
  return b.program({
    classes: animals(),
    scripts: [
      b.onStart([
        b.let(
          "pets",
          b.list(
            types.instance("Animal"),
            b.new("Animal", b.text("Cat")),
            b.new("Dog", b.text("Rex")),
          ),
        ),
        b.forEach("pet", b.v("pets"), [say(b.callMethod(b.v("pet"), "speak"))]),
      ]),
    ],
  });
}

function typeErrors(code: string) {
  const dir = mkdtempSync(join(tmpdir(), "sprocket-classes-"));
  writeFileSync(join(dir, "main.ts"), code);
  writeFileSync(
    join(dir, "runtime.d.ts"),
    `declare module "@sprocket/runtime" {
    export function onStart(script: () => Promise<void>): void;
  }
  declare const console: { log(...args: unknown[]): void };
  `,
  );
  const tsc = join(import.meta.dirname, "../node_modules/.bin/tsc");
  const args = ["--noEmit", "--strict", "--target", "es2022", "--module", "esnext"];
  args.push("--lib", "es2022", "--types", "", "main.ts", "runtime.d.ts");
  let errors = "";
  try {
    execFileSync(tsc, args, { cwd: dir, encoding: "utf8" });
  } catch (error) {
    errors = (error as { stdout: string }).stdout;
  }
  return errors;
}

describe("classes", () => {
  test("print as TypeScript classes", () => {
    const program = b.program({
      classes: [counterClass()],
      globals: [b.let("counter", b.new("Counter", b.num(5)))],
      scripts: [b.onStart([b.do(b.callMethod(b.v("counter"), "increment", b.num(2)))])],
    });
    expect(printTypeScript(program).code).toBe(`import { onStart } from "@sprocket/runtime";

class Counter {
  public static made: number = 0;
  private count: number;

  constructor(start: number) {
    this.count = start;
    Counter.made = Counter.made + 1;
  }

  public increment(by: number): void {
    this.count = this.count + by;
  }

  public value(): number {
    return this.count;
  }

  public static zero(): Counter {
    return new Counter(0);
  }
}

let counter = new Counter(5);

onStart(async () => {
  counter.increment(2);
});
`);
  });

  test("run: fields, methods, statics, and constructors", () => {
    const program = b.program({
      classes: [counterClass()],
      scripts: [
        b.onStart([
          b.let("a", b.new("Counter", b.num(5))),
          b.do(b.callMethod(b.v("a"), "increment", b.num(2))),
          b.let("z", b.callStatic("Counter", "zero")),
          b.do(b.callMethod(b.v("z"), "increment", b.num(1))),
          say(b.call("toText", b.callMethod(b.v("a"), "value"))),
          say(b.call("toText", b.callMethod(b.v("z"), "value"))),
          say(b.call("toText", b.static("Counter", "made"))),
        ]),
      ],
    });
    expect(messages(program)).toEqual([]);
    const { output, runtime } = run(program);
    expect(runtime.errors).toEqual([]);
    expect(output).toEqual(["7", "1", "2"]);
  });

  test("a subclass runs its parent's constructor through super and overrides methods", () => {
    expect(messages(zoo())).toEqual([]);
    expect(run(zoo()).output).toEqual(["Cat makes a sound", "Rex barks"]);
  });

  test("a subclass without a constructor takes its parent's inputs", () => {
    const [animal] = animals();
    const program = b.program({
      classes: [animal!, b.class("Fish", [], "Animal")],
      scripts: [b.onStart([say(b.callMethod(b.new("Fish", b.text("Nemo")), "speak"))])],
    });
    expect(messages(program)).toEqual([]);
    expect(run(program).output).toEqual(["Nemo makes a sound"]);
  });

  test("a method that waits is async, and its calls are awaited", () => {
    const program = b.program({
      classes: [
        b.class("Timer", [b.method("pause", {}, types.void, [b.do(b.call("wait", b.num(1)))])]),
      ],
      functions: [b.fn("nap", {}, types.void, [b.do(b.callMethod(b.new("Timer"), "pause"))])],
    });
    const code = printTypeScript(program).code;
    expect(code).toContain("public async pause(): Promise<void> {");
    expect(code).toContain("async function nap(): Promise<void> {");
    expect(code).toContain("await new Timer().pause();");
  });

  test("access modifiers are enforced", () => {
    const program = b.program({
      classes: [...animals(), counterClass()],
      scripts: [
        b.onStart([
          b.let("c", b.new("Counter", b.num(1))),
          b.let("n", b.field(b.v("c"), "count")),
          b.let("d", b.new("Dog", b.text("Rex"))),
          b.let("name", b.field(b.v("d"), "name")),
        ]),
      ],
    });
    expect(messages(program)).toEqual([
      "`count` is private, so only `Counter`'s own code can use it.",
      "`name` is protected, so only `Animal` and classes that extend it can use it.",
    ]);
  });

  test("static and instance members stay apart", () => {
    const program = b.program({
      classes: [counterClass()],
      scripts: [
        b.onStart([
          b.let("c", b.new("Counter", b.num(1))),
          b.let("a", b.field(b.v("c"), "made")),
          b.let("b", b.callStatic("Counter", "increment", b.num(1))),
        ]),
      ],
    });
    expect(messages(program)).toEqual([
      "`made` is static, so it belongs to `Counter` itself, not to each object.",
      "`increment` belongs to each `Counter` object, not to the class.",
    ]);
  });

  test("this only exists in an object's own code", () => {
    const program = b.program({
      classes: [
        b.class("Thing", [
          b.method("make", {}, types.void, [b.do(b.callMethod(b.this(), "make"))], {
            static: true,
          }),
        ]),
      ],
      scripts: [b.onStart([b.let("x", b.this())])],
    });
    expect(messages(program)).toEqual([
      "A static member belongs to the class, not an object, so it has no `this`.",
      "Only a class's methods and constructor have `this`.",
    ]);
  });

  test("a subclass's constructor must start with super, and fields need a starting value", () => {
    const program = b.program({
      classes: [
        b.class("Base", [b.ctor({ size: types.number }, [])]),
        b.class(
          "Sub",
          [
            b.classField("label", types.text),
            b.ctor({}, [b.do(b.call("print", b.text("hi"))), b.super(b.num(1))]),
          ],
          "Base",
        ),
      ],
    });
    expect(messages(program)).toEqual([
      "`label` has no starting value, so the constructor must set it.",
      '`Sub` extends `Base`, so its constructor must start with "super".',
      '"super" can only be the first block in the constructor of a class that extends another.',
    ]);
  });

  test("an override keeps its parent's signature and access", () => {
    const program = b.program({
      classes: [
        b.class("A", [b.method("f", { x: types.number }, types.void, [])]),
        b.class("B", [b.method("f", { x: types.text }, types.void, [])], "A"),
        b.class(
          "C",
          [b.method("f", { x: types.number }, types.void, [], { access: "private" })],
          "A",
        ),
      ],
    });
    expect(messages(program)).toEqual([
      "`f` replaces `A`'s, so it must take the same inputs and return the same type.",
      "`f` is public in `A`, so it must be public here too.",
    ]);
  });

  test("a subclass's object fits where its parent is expected, not the other way", () => {
    const program = b.program({
      classes: animals(),
      scripts: [
        b.onStart([
          b.let("a", b.new("Dog", b.text("Rex")), types.instance("Animal")),
          b.let("d", b.new("Animal", b.text("Cat")), types.instance("Dog")),
        ]),
      ],
    });
    expect(messages(program)).toEqual(["`d` has type Dog, but this is an Animal."]);
  });

  test("a class can't extend itself, directly or not", () => {
    const program = b.program({
      classes: [b.class("A", [], "B"), b.class("B", [], "A")],
    });
    expect(messages(program)).toEqual([
      "`A` can't extend `B`, because `B` already extends it.",
      "`B` can't extend `A`, because `A` already extends it.",
    ]);
  });

  test("output compiles with the TypeScript compiler", () => {
    const program = b.program({
      classes: [counterClass(), ...animals()],
      globals: [b.let("counter", b.new("Counter", b.num(5)))],
      scripts: zoo().scripts,
    });
    expect(messages(program)).toEqual([]);
    expect(typeErrors(printTypeScript(program).code)).toBe("");
  }, 30_000);

  test("programs without classes print as before", () => {
    const program = b.program({ globals: [b.let("count", b.num(0))] });
    expect(printTypeScript(program).code).toBe("let count = 0;\n");
  });

  test("a snapshot keeps an object's class, and is a copy", () => {
    const program = b.program({
      classes: [counterClass()],
      globals: [b.let("counter", b.new("Counter", b.num(3)), types.instance("Counter"))],
    });
    const { runtime } = run(program);
    const counter = runtime.inspect().globals.counter;
    expect(counter).toBeInstanceOf(ObjectValue);
    expect(counter).toMatchObject({ className: "Counter", fields: { count: 3 } });
    if (!(counter instanceof ObjectValue)) throw new Error("not an object");
    counter.fields.count = 99;
    expect(runtime.inspect().globals.counter).toMatchObject({ fields: { count: 3 } });
  });

  const SHAPES = `import { onStart } from "@sprocket/runtime";

abstract class Shape {
  public static readonly sides: number = 4;
  public readonly name: string;

  constructor(name: string) {
    this.name = name;
  }

  public abstract area(scale: number): number;

  public describe(): string {
    return this.name + " " + String(this.area(1));
  }
}

class Square extends Shape {
  private readonly side: number = 3;

  constructor() {
    super("Square");
  }

  public area(scale: number): number {
    return this.side * this.side * scale;
  }

  public describe(): string {
    return "A " + super.describe();
  }
}

class Tile extends Square {
  public describe(): string {
    return super.describe() + "!";
  }
}

onStart(async () => {
  let shape: Shape = new Tile();
  console.log(shape.describe());
});
`;
  const read = (code: string) => {
    const result = parseTypeScript(code);
    if (result.problem) throw new Error(result.problem.message);
    return result.program;
  };
  const inClasses = (extra: string) =>
    messages(read(SHAPES.replace("onStart(async", `${extra}\n\nonStart(async`)));

  test("super runs the parent's method, and an abstract method runs the subclass's", () => {
    const program = read(SHAPES);
    expect(messages(program)).toEqual([]);
    const { output, runtime } = run(program);
    expect(runtime.errors).toEqual([]);
    expect(output).toEqual(["A Square 9!"]);
  });

  test("super, readonly, and abstract print back as they were, and compile", () => {
    const { code } = printTypeScript(read(SHAPES));
    expect(code).toBe(SHAPES);
    expect(typeErrors(code)).toBe("");
  }, 30_000);

  test("they print as Python", () => {
    const { code } = printPython(read(SHAPES));
    expect(code).toContain("from abc import ABC, abstractmethod\n");
    expect(code).toContain("from typing import Final\n");
    expect(code).toContain(
      "class Shape(ABC):\n    sides: Final[float] = 4\n    name: Final[str]\n",
    );
    expect(code).toContain(
      "    @abstractmethod\n    def area(self, scale: float) -> float:\n        pass\n",
    );
    expect(code).toContain("self.side: Final[float] = 3\n");
    expect(code).toContain('return "A " + super().describe()');
  });

  test("an abstract method that waits returns a promise", () => {
    const code = `abstract class Step {
  public abstract go(): Promise<void>;
}

class Pause extends Step {
  public async go(): Promise<void> {
    await wait(1);
  }
}
`;
    expect(printTypeScript(read(code)).code).toContain(code);
  });

  test("readonly fields are only set by their own constructor", () => {
    expect(
      inClasses(`class Bad extends Shape {
  constructor() {
    super("Bad");
    this.name = "Other";
    Shape.sides = 5;
  }
  public area(scale: number): number {
    let other: Shape = new Tile();
    other.name = "x";
    return 1;
  }
}`),
    ).toEqual([
      "`name` is readonly, so only `Shape`'s constructor can set it.",
      "`sides` is readonly, so it keeps its starting value.",
      "`name` is readonly, so only `Shape`'s constructor can set it.",
    ]);
  });

  test("abstract classes aren't made, and their methods have to be there", () => {
    expect(
      inClasses(`class Bad extends Shape {
  public make(): Shape {
    return new Shape("x");
  }
}`),
    ).toEqual([
      "`Bad` needs the method `area`, because it's abstract in `Shape`.",
      "`Shape` is abstract, so make a class that extends it instead.",
    ]);
    expect(
      inClasses(`class Bad extends Shape {
  public area(scale: number): number {
    return super.area(scale);
  }
}`),
    ).toEqual(["`area` is abstract in `Shape`, so `super` has nothing to run."]);
    expect(
      inClasses(`class Bad {
  public abstract go(): void;
}`),
    ).toEqual(["`go` is abstract, so `Bad` has to be abstract too."]);
  });

  test("super is only for methods of a class that extends another", () => {
    const alone = b.program({
      classes: [
        b.class("A", [b.method("go", {}, types.void, [b.do(b.callMethod(b.parent(), "go"))])]),
        b.class("B", [b.method("get", {}, types.instance("A"), [b.return(b.parent())])], "A"),
      ],
    });
    expect(messages(alone)).toEqual([
      "Only the methods and constructor of a class that extends another have `super`.",
      "`super` only runs a method, like `super.speak()`.",
    ]);
  });
});
