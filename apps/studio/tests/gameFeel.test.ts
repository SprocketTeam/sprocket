import { b, check, printTypeScript, parseTypeScript, type Program } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import {
  cameraView,
  createNode,
  findScene,
  sceneInfo,
  type PropValue,
} from "../src/project/model.ts";
import { worldAt } from "../src/editor/scene/camera.ts";
import { programToState } from "../src/blocks/serialize.ts";
import { AppSession } from "../src/project/session.ts";
import { attach, oneScene } from "./project.ts";

function play(program: Program, camera: Record<string, PropValue> = {}) {
  const root = createNode("Group2D", "World");
  const eye = createNode("Camera2D", "Camera");
  root.children = [{ ...eye, props: { ...eye.props, ...camera } }];
  attach(root, { id: "s", name: "World", program });
  const lines: string[] = [];
  const shakes: number[] = [];
  const session = new AppSession(oneScene(root), {
    print: (_n, _s, text) => lines.push(text),
    error: (_n, _s, message) => lines.push(`error: ${message}`),
    info: (message) => lines.push(`info: ${message}`),
    shake: (x, y) => shakes.push(Math.hypot(x, y)),
  });
  session.run();
  return { session, lines, shakes };
}

const say = (text: string) => b.do(b.call("print", b.text(text)));

describe("game feel", () => {
  test("hit stop holds every script still, then the game goes on", () => {
    const { session, lines } = play(
      b.program({
        scripts: [
          b.onStart([
            b.do(b.call("hitStop", b.num(0.1))),
            b.do(b.call("wait", b.num(0.05))),
            say("after"),
          ]),
        ],
      }),
    );
    for (let i = 0; i < 5; i++) session.tick(0.02);
    expect(lines).toEqual([]);
    for (let i = 0; i < 4; i++) session.tick(0.02);
    expect(lines).toEqual(["after"]);
  });

  test("a shake gets weaker, and ends still", () => {
    const { session, shakes } = play(
      b.program({ scripts: [b.onStart([b.nodeCall("Camera", "shake", b.num(10), b.num(0.5))])] }),
    );
    for (let i = 0; i < 6; i++) session.tick(0.1);
    expect(shakes.map((s) => Math.round(s))).toEqual([8, 6, 4, 2, 0, 0]);
  });

  test("stopping leaves the world still", () => {
    const { session, shakes } = play(
      b.program({ scripts: [b.onStart([b.nodeCall("Camera", "shake", b.num(10), b.num(5))])] }),
    );
    session.tick(0.1);
    session.dispose();
    expect(shakes.at(-1)).toBe(0);
  });

  test("a frame that takes seconds pauses its slowest script, unless the safety limits are off", () => {
    const slow = (unlimited: boolean) => {
      const root = createNode("Group2D", "World");
      let clock = 0;
      attach(root, {
        id: "slow",
        name: "World",
        program: b.program({ scripts: [b.onStart([b.forever([say("lag")])])] }),
      });
      const errors: string[] = [];
      const session = new AppSession(oneScene(root), {
        print: () => void (clock += 2500),
        error: (_n, _s, message) => errors.push(message),
        info: () => {},
        now: () => clock,
        unlimited,
      });
      session.run();
      for (let i = 0; i < 3; i++) session.tick(1 / 60);
      return { errors, state: session.runtimes[0]!.runtime.state };
    };
    expect(slow(false)).toEqual({
      errors: ["One frame took 3 seconds, so the game was paused at its slowest script."],
      state: "paused",
    });
    expect(slow(true)).toEqual({ errors: [], state: "running" });
  });

  test("only the camera the screen uses shows its shake", () => {
    const { session, shakes } = play(
      b.program({ scripts: [b.onStart([b.nodeCall("Camera", "shake", b.num(10), b.num(5))])] }),
      { current: false },
    );
    session.tick(0.1);
    expect(shakes).toEqual([0]);
  });

  test("scripts set and tween a camera's place, offset, zoom, and turn", () => {
    const { session, lines } = play(
      b.program({
        scripts: [
          b.onStart([
            b.setProp("Camera", "position.x", b.num(50)),
            b.setProp("Camera", "offset.y", b.num(-20)),
            b.tween("Camera", "zoom", b.num(2), b.num(0.5), "linear"),
            b.tween("Camera", "rotation", b.num(90), b.num(0.5), "linear"),
            b.tween("Camera", "offset.x", b.num(8), b.num(0.5), "linear"),
          ]),
        ],
      }),
    );
    for (let i = 0; i < 40; i++) session.tick(1 / 60);
    expect(lines).toEqual([]);
    const view = cameraView(session.tree, (n) => session.live[n.id] ?? n.props)!;
    expect(view).toMatchObject({ x: 50, zoom: 2, rotation: 90, offset: { x: 8, y: -20 } });
    // Turned a quarter clockwise, the screen's right is the world's down.
    const at = worldAt(view, { x: 20, y: 0 });
    expect(at.x).toBeCloseTo(58);
    expect(at.y).toBeCloseTo(-10);
  });

  test("the blocks read back from TypeScript", () => {
    const root = createNode("Group2D", "World");
    root.children = [createNode("Camera2D", "Camera")];
    const project = oneScene(root, "2d");
    const info = sceneInfo(project, findScene(project, project.scenes[0]!.id));
    const program = b.program({
      scripts: [
        b.onStart([
          b.nodeCall("Camera", "shake", b.num(8), b.num(0.3)),
          b.setProp("Camera", "offset.x", b.num(4)),
          b.do(b.call("hitStop", b.num(0.1))),
        ]),
      ],
    });
    const { code } = printTypeScript(program);
    expect(code).toContain("Camera.shake(8, 0.3);");
    const read = parseTypeScript(code, { scene: info });
    if (read.problem) throw new Error(read.problem.message);
    expect(printTypeScript(read.program).code).toBe(code);
    expect(check(read.program, info).diagnostics).toEqual([]);
    const shake = programToState(read.program).blocks!.blocks[0]!.next?.block;
    expect(shake).toMatchObject({ type: "sp_shake", fields: { NODE: "Camera" } });

    const bare = parseTypeScript(code.replace("(8, 0.3)", '(8, "long")'), { scene: info });
    if (bare.problem) throw new Error(bare.problem.message);
    expect(check(bare.program, info).diagnostics).toHaveLength(1);
  });
});
