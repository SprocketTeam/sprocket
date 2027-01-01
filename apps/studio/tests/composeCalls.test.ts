import { b, builtins, check } from "@sprocket/lang";
import { expect, test } from "vite-plus/test";
import { completionsAt, rank } from "../src/blocks/completion.ts";

const score = b.let("score", b.num(0));
const program = b.program({ scripts: [b.onStart([score])] });

function typed(code: string) {
  const at = { kind: "statement", position: `${score.id}:after` } as const;
  return rank(completionsAt(program, check(program), at), code, []).find((c) =>
    c.key.startsWith("compose:"),
  )?.block;
}

// Written as more than one call or value, which typing a block doesn't read.
const LONG = /^(clock|storage.*)$/;
const SETS = / = /;

const calls = Object.entries(builtins)
  .map(([name, builtin]) => ({ name, code: builtin.print((i) => `"${i}"`) }))
  .filter(({ name, code }) => !LONG.test(name) && !SETS.test(code));

test.each(calls)("$code is the $name block", ({ name, code }) => {
  expect(JSON.stringify(typed(`score = ${code}`))).toContain(`"name":"${name}"`);
});
