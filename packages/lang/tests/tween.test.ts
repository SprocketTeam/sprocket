import { describe, expect, test } from "vite-plus/test";
import {
  b,
  check,
  EASES,
  easeAt,
  printTypeScript,
  Runtime,
  types,
  type SceneInfo,
  type Stmt,
  type Value,
} from "../src/index.ts";

const scene: SceneInfo = {
  nodes: {
    Flash: {
      type: "Shape2D",
      props: { opacity: types.number, x: types.number, visible: types.boolean },
      signals: {},
    },
    Log: { type: "Label", props: { text: types.text }, signals: {} },
  },
};

function run(
  body: Stmt[],
  start: Record<string, Value> = { opacity: 1, x: 0 },
  frame: Stmt[] = [],
) {
  const props: Record<string, Record<string, Value>> = {
    Flash: { visible: true, ...start },
    Log: { text: "" },
  };
  const runtime = new Runtime(
    b.program({ scripts: [b.onStart(body), ...(frame.length ? [b.everyFrame(frame)] : [])] }),
    {
      scene: {
        info: scene,
        get: (node, prop) => props[node]![prop],
        set: (node, prop, value) => void (props[node]![prop] = value),
      },
    },
  );
  runtime.start();
  const tick = (seconds: number, step = 0.05) => {
    for (let t = 0; t < seconds - 1e-9; t += step) runtime.tick(step);
  };
  return { props, runtime, tick, flash: () => props.Flash!, log: () => props.Log!.text };
}

const tween = (to: number, seconds: number, ease = "linear" as const, wait = false) =>
  b.tween("Flash", "opacity", b.num(to), b.num(seconds), ease, wait);

describe("tween", () => {
  test("changes a prop smoothly over its seconds on the game's clock, then holds the target", () => {
    const { tick, flash } = run([tween(0, 1)]);
    // It starts on the frame its block runs: the first tick.
    tick(0.55);
    expect(flash().opacity).toBeCloseTo(0.5);
    tick(0.5);
    expect(flash().opacity).toBe(0);
    tick(0.5);
    expect(flash().opacity).toBe(0);
  });

  test("goes on to the next block at once, while 'and wait' holds the script until it's done", () => {
    const later = b.setProp("Log", "text", b.text("next"));
    const going = run([tween(0, 1), later]);
    going.tick(0.05);
    expect(going.log()).toBe("next");

    const waiting = run([tween(0, 1, "linear", true), b.setProp("Log", "text", b.text("next"))]);
    waiting.tick(0.9);
    expect(waiting.log()).toBe("");
    expect(waiting.flash().opacity).toBeGreaterThan(0);
    waiting.tick(0.15);
    expect(waiting.log()).toBe("next");
    expect(waiting.flash().opacity).toBe(0);
  });

  test("an every-frame script keeps running while a tween it started plays", () => {
    const { runtime, tick, flash } = run([], { opacity: 1, x: 0 }, [
      b.if(b.op(b.prop("Flash", "x"), "==", b.num(0)), [tween(0, 1)]),
      b.setProp("Flash", "x", b.op(b.prop("Flash", "x"), "+", b.num(1))),
    ]);
    tick(0.5);
    expect(flash().x).toBe(10);
    expect(Number(flash().opacity)).toBeGreaterThan(0);
    // A live edit starts what's mid-way again, and a tween isn't.
    expect(runtime.running).toEqual([]);
  });

  test("an easing changes how it gets there, not where", () => {
    const easeOut = run([b.tween("Flash", "x", b.num(100), b.num(1), "easeOut")], { x: 0 });
    easeOut.tick(0.5);
    expect(Number(easeOut.flash().x)).toBeGreaterThan(50);
    easeOut.tick(0.6);
    expect(easeOut.flash().x).toBe(100);
  });

  test("a newer tween of the same prop takes over from where the older one got to", () => {
    const { tick, flash } = run([tween(0, 1), b.do(b.call("wait", b.num(0.5))), tween(1, 0.5)]);
    tick(0.5);
    const midway = Number(flash().opacity);
    tick(0.25);
    expect(Number(flash().opacity)).toBeGreaterThan(midway);
    tick(0.5);
    expect(flash().opacity).toBe(1);
  });

  test("zero seconds sets the target at once", () => {
    const { tick, flash } = run([tween(0.25, 0)]);
    tick(0.05);
    expect(flash().opacity).toBe(0.25);
  });

  test("stands still while the debugger is paused, like timers", () => {
    const stop = b.setProp("Log", "text", b.text("frame"));
    const { runtime, tick, flash } = run([tween(0, 1)], undefined, [stop]);
    tick(0.25);
    runtime.breakpoints.add(stop.id);
    tick(0.05);
    expect(runtime.state).toBe("paused");
    const held = flash().opacity;
    tick(1);
    expect(flash().opacity).toBe(held);
    runtime.breakpoints.clear();
    runtime.resume();
    tick(1);
    expect(flash().opacity).toBe(0);
  });

  test("only number props tween, to a number, over a number of seconds", () => {
    const program = b.program({
      scripts: [
        b.onStart([
          b.tween("Flash", "visible", b.bool(false), b.num(1)),
          b.tween("Flash", "opacity", b.text("none"), b.num(1)),
          b.tween("Flash", "opacity", b.num(0), b.text("soon")),
          b.tween("Flash", "size", b.num(0), b.num(1)),
        ]),
      ],
    });
    expect(check(program, scene).diagnostics.map((d) => d.message)).toEqual([
      '`visible` is a boolean, and only numbers can tween. Use "set" to change it at once.',
      "`opacity` needs a number, but this is a text.",
      '"tween" needs a number, but this is a text.',
      "A Shape2D has no property called `size`.",
    ]);
  });

  test("'and wait' makes the function it's in pause, like wait", () => {
    const program = b.program({
      functions: [
        b.fn("fadeOut", {}, types.void, [tween(0, 0.4, "linear", true)]),
        b.fn("fadeIn", {}, types.void, [tween(1, 0.4)]),
      ],
    });
    const { asyncFunctions } = check(program, scene);
    expect(asyncFunctions.has("fadeOut")).toBe(true);
    expect(asyncFunctions.has("fadeIn")).toBe(false);
  });

  test("prints as a tween call, awaited for 'and wait'", () => {
    const program = b.program({
      scripts: [
        b.onStart([
          b.tween("Flash", "opacity", b.num(0), b.num(0.4), "easeOut"),
          b.tween("Flash", "x", b.op(b.num(10), "+", b.num(5)), b.num(1), "backOut", true),
        ]),
      ],
    });
    const { code } = printTypeScript(program, undefined, scene);
    expect(code).toContain('import { onStart, tween } from "@sprocket/runtime";');
    expect(code).toContain('tween(Flash, { opacity: 0 }, 0.4, "easeOut");');
    expect(code).toContain('await tween(Flash, { x: 10 + 5 }, 1, "backOut");');
  });

  test("every easing starts at 0 and ends at 1", () => {
    for (const { value } of EASES) {
      expect(easeAt(value, 0)).toBe(0);
      expect(easeAt(value, 1)).toBe(1);
      expect(easeAt(value, 0.5)).toBeGreaterThan(0);
    }
  });
});
