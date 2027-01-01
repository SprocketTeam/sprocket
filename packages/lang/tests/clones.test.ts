import { describe, expect, test } from "vite-plus/test";
import {
  b,
  check,
  printTypeScript,
  Runtime,
  SELF,
  types,
  type Program,
  type SceneHost,
  type SceneInfo,
  type Value,
} from "../src/index.ts";

const info: SceneInfo = {
  nodes: { Star: { type: "Label", props: { text: types.text }, signals: {} } },
  self: "Star",
};

function host(props: Record<string, Value>, events: string[]): SceneHost {
  return {
    info,
    get: (node, prop) => (node === SELF || node === "Star" ? props[prop] : undefined),
    set: (node, prop, value) => {
      if (node === SELF || node === "Star") props[prop] = value;
    },
    clone: () => events.push("clone"),
    remove: () => events.push("remove"),
  };
}

function start(program: Program, clone = false) {
  const props: Record<string, Value> = { text: "" };
  const events: string[] = [];
  const runtime = new Runtime(program, { scene: host(props, events), print: () => {} });
  runtime.start({ clone });
  for (let i = 0; i < 5; i++) runtime.tick(1 / 60);
  return { props, events, runtime };
}

describe("self and clones", () => {
  test("a script reads and sets its own node as self", () => {
    const program = b.program({
      scripts: [b.onStart([b.setProp(SELF, "text", b.text("me"))])],
    });
    expect(check(program, info).diagnostics).toEqual([]);
    expect(start(program).props.text).toBe("me");
  });

  test("self needs a node", () => {
    const program = b.program({ scripts: [b.onStart([b.clone()])] });
    expect(check(program, { nodes: {} }).diagnostics).toHaveLength(1);
  });

  test("a clone runs its own scripts, not the original's", () => {
    const program = b.program({
      scripts: [
        b.onStart([b.clone()]),
        b.onClone([b.setProp(SELF, "text", b.text("copy")), b.deleteClone()]),
      ],
    });
    const original = start(program);
    expect(original.events).toEqual(["clone"]);
    expect(original.props.text).toBe("");
    const copy = start(program, true);
    expect(copy.props.text).toBe("copy");
    expect(copy.events).toEqual(["remove"]);
    expect(copy.runtime.state).toBe("finished");
  });

  test("each clone keeps its own variables", () => {
    const program = b.program({
      globals: [b.let("health", b.num(3))],
      scripts: [b.onClone([b.set("health", b.op(b.v("health"), "-", b.num(1)))])],
    });
    const a = start(program, true).runtime.inspect().globals.health;
    const c = start(program, true).runtime.inspect().globals.health;
    expect([a, c]).toEqual([2, 2]);
  });

  test("prints self and clones", () => {
    const program = b.program({
      scripts: [
        b.onStart([b.clone()]),
        b.onClone([b.setProp(SELF, "text", b.text("copy")), b.deleteClone()]),
      ],
    });
    const { code } = printTypeScript(program, undefined, info);
    expect(code).toContain(
      'import { Label, currentNode, onClone, onStart } from "@sprocket/runtime";',
    );
    expect(code).toContain("const self = currentNode<Label>();");
    expect(code).toContain("self.clone();");
    expect(code).toContain('self.text = "copy";');
    expect(code).toContain("self.remove();");
  });
});
