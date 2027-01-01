import {
  b,
  check,
  registerExtension,
  Runtime,
  types,
  unregisterExtension,
  type Extension,
} from "@sprocket/lang";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { completionsAt, setEnabledExtensions } from "../src/blocks/completion.ts";
import { byRisk } from "../src/extensions/installed.ts";
import { programToState, stateToProgram, type BlockState } from "../src/blocks/serialize.ts";

const echo: Extension = {
  id: "test.echo",
  name: "Echo",
  version: "1.0.0",
  publisher: "Test",
  description: "",
  repository: "",
  color: "#000",
  module: "./echo",
  permissions: ["blocks"],
  contributes: {},
  blocks: [
    {
      opcode: "reverse",
      kind: "reporter",
      text: "reverse [TEXT]",
      icon: "swap",
      doc: "",
      args: { TEXT: { type: types.text } },
      returns: types.text,
      print: { imports: ["reverse"], code: "reverse({TEXT})" },
    },
  ],
  behaviors: {
    reverse: {
      run: ({ args }) => Promise.resolve((args[0] as string).split("").reverse().join("")),
    },
  },
};

beforeAll(() => {
  registerExtension(echo);
  setEnabledExtensions(() => ["test.echo"]);
});
afterAll(() => {
  unregisterExtension("test.echo");
  setEnabledExtensions(() => []);
});

describe("extension reporters", () => {
  test("the palette's block fills a slot and reads back as a working program", async () => {
    const say = b.do(b.call("print", b.hole()));
    const program = b.program({ scripts: [b.onStart([say])] });
    const { checked } = { checked: check(program) };
    const set = completionsAt(
      program,
      checked,
      { kind: "value", parentId: say.id, input: "ARG0" },
      { nodes: {} },
    );
    const entry = set.items.find((c) => c.key === "ext:test.echo:reverse");
    expect(entry).toBeDefined();

    const state = programToState(program);
    const print = state.blocks!.blocks[0]!.next!.block!;
    const reverse = structuredClone(entry!.block!) as BlockState;
    reverse.id = "rev";
    reverse.inputs!.ARG0 = { shadow: { type: "sp_text", id: "lit", fields: { TEXT: "hello" } } };
    print.inputs!.ARG0 = { ...print.inputs!.ARG0, block: reverse };
    const read = stateToProgram(state, program).program;
    expect(check(read).diagnostics).toEqual([]);

    const output: string[] = [];
    const runtime = new Runtime(read, { print: (text) => output.push(text) });
    runtime.start();
    for (let i = 0; i < 5 && !output.length; i++) {
      runtime.tick(1 / 60);
      await Promise.resolve();
    }
    expect(output).toEqual(["olleh"]);
  });
});

test("blocks from an extension that isn't installed survive a round trip as placeholders", () => {
  const program = b.program({
    scripts: [
      b.onExt("nobody.keys", "whenTapped", { KEY: "A" }, [
        b.ext("nobody.timer", "later", { MS: 5 }, [], [b.do(b.call("print", b.text("hi")))]),
      ]),
    ],
  });
  const state = programToState(program);
  expect(state.blocks!.blocks[0]!.type).toBe("sp_missing_hat");
  expect(stateToProgram(state, program).program).toEqual(program);
});

test("permissions list the high-risk ones first, otherwise in the manifest's order", () => {
  expect(byRisk(["blocks", "storage", "network", "timers", "clipboard"])).toEqual([
    "network",
    "clipboard",
    "storage",
    "blocks",
    "timers",
  ]);
});
