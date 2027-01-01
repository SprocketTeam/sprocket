import { afterEach, expect, test } from "vite-plus/test";
import { b, check, parseTypeScript, Runtime, type Program } from "../src/index.ts";

// A project's script is someone else's, so no name in it can reach the objects of the page it's on.
const page = Object.prototype as { changed?: string };
afterEach(() => void delete page.changed);

function run(program: Program) {
  const output: string[] = [];
  const runtime = new Runtime(program, { print: (text) => output.push(text) });
  runtime.start();
  runtime.tick(1 / 60);
  return output;
}

const program = (code: string): Program => {
  const parsed = parseTypeScript(code);
  if (!("program" in parsed)) throw new Error(parsed.problem.message);
  return parsed.program;
};

test.each(["__proto__", "toString"])("a field called %s isn't the page's", (name) => {
  const early = program(`type Goal = {
  changed: string;
};

class Hold {
  first: string = this.go();
  ${name}: Goal = { changed: "a" };
  go(): string {
    this.${name}.changed = "yes";
    return "";
  }
}

let hold: Hold = new Hold();
`);
  expect(check(early).diagnostics).toEqual([]);
  expect(() => run(early)).toThrow();
  expect(page.changed).toBeUndefined();
  expect(Object.values(Object.getOwnPropertyDescriptors(page)).some((p) => p.value?.changed)).toBe(
    false,
  );
});

test("a record's own field can still have that name", () => {
  const own = program(`type Goal = {
  points: string;
};

type Pair = {
  __proto__: Goal;
};

class Say {
  constructor() {
    const pair: Pair = { __proto__: { points: "1" } };
    pair.__proto__.points = "2";
    print(pair.__proto__.points);
  }
}

let say: Say = new Say();
`);
  expect(run(own)).toEqual(["2"]);
});

test("a node has only its own properties", () => {
  for (const name of ["constructor", "__proto__", "toString"]) {
    const reads = b.program({
      scripts: [b.onStart([b.do(b.call("print", b.prop("Ship", name)))])],
    });
    const ship = { type: "Label", props: {}, signals: {}, methods: {} } as never;
    const { diagnostics } = check(reads, { nodes: { Ship: ship } });
    expect(diagnostics.map((d) => d.message)).toEqual([
      `A Label has no property called \`${name}\`.`,
    ]);
  }
});
