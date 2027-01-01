import { describe, expect, test } from "vite-plus/test";
import {
  b,
  parseTypeScript,
  printTypeScript,
  Runtime,
  types,
  type SceneInfo,
  type Value,
} from "../src/index.ts";

const params = [
  { name: "event", type: types.text },
  { name: "animation", type: types.text },
];
const scene: SceneInfo = {
  game: true,
  self: "Hero",
  nodes: {
    Hero: { type: "Sprite", props: {}, signals: { animationEvent: params } },
    Label: { type: "Label", props: { text: types.text }, signals: {} },
  },
};

const program = () =>
  b.program({
    scripts: [
      b.on(
        "Hero",
        "animationEvent",
        { event: types.text, animation: types.text },
        [b.setProp("Label", "text", b.op(b.prop("Label", "text"), "+", b.v("event")))],
        "footstep",
      ),
    ],
  });

describe("an event that waits for one value", () => {
  test("runs only when the signal's first input is that value", () => {
    const props: Record<string, Record<string, Value>> = { Label: { text: "" } };
    const runtime = new Runtime(program(), {
      scene: {
        info: scene,
        get: (node, prop) => props[node]![prop],
        set: (node, prop, value) => void (props[node]![prop] = value),
      },
    });
    runtime.start();
    runtime.emit("Hero", "animationEvent", ["land", "run"]);
    runtime.emit("Hero", "animationEvent", ["footstep", "run"]);
    runtime.tick(1 / 60);
    expect(props.Label!.text).toBe("footstep");
  });

  test("prints with what it waits for, and reads back", () => {
    const { code } = printTypeScript(program(), undefined, scene, { className: "Hero" });
    expect(code).toContain('@on(Hero.animationEvent, "footstep")');
    const parsed = parseTypeScript(code, { scene });
    if (parsed.problem) throw new Error(parsed.problem.message);
    expect(parsed.program.scripts[0]?.event).toMatchObject({
      kind: "signal",
      signal: "animationEvent",
      filter: "footstep",
    });
  });

  test("a freeform script listens with it first", () => {
    const { code } = printTypeScript(program(), undefined, { ...scene, game: false });
    expect(code).toContain(
      'Hero.animationEvent.listen("footstep", (event: string, animation: string) => {',
    );
    const parsed = parseTypeScript(code, { scene: { ...scene, game: false } });
    if (parsed.problem) throw new Error(parsed.problem.message);
    expect(parsed.program.scripts[0]?.event).toMatchObject({ filter: "footstep" });
  });
});
