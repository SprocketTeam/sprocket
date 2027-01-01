import { describe, expect, test } from "vite-plus/test";
import { check, parseTypeScript, printTypeScript, types, type SceneInfo } from "../src/index.ts";

const scene: SceneInfo = {
  nodes: {
    Ball: {
      type: "Sprite",
      props: {
        position: types.record("Vector2"),
        "position.x": types.number,
        "position.y": types.number,
        "draggable.enabled": types.boolean,
        "collider.enabled": types.boolean,
        "physics.velocity": types.record("Vector2"),
        "physics.velocity.x": types.number,
        "physics.velocity.y": types.number,
      },
      signals: {},
    },
  },
};

const wrap = (line: string) => `onStart(async () => {\n  ${line}\n});`;

function parsed(line: string) {
  const result = parseTypeScript(wrap(line), { scene });
  if (result.problem) throw new Error(result.problem.message);
  return result.program;
}

describe("Vector2 props", () => {
  test("one number of a vector reads and sets as its own prop, and prints back the same", () => {
    const code = "Ball.position.x = Ball.position.x + 5;";
    const program = parsed(code);
    expect(JSON.stringify(program)).toContain('"name":"position.x"');
    expect(printTypeScript(program, check(program, scene).asyncFunctions, scene).code).toContain(
      code,
    );
    expect(check(program, scene).diagnostics).toEqual([]);
  });

  test("a whole vector is set with a Vector2", () => {
    const program = parsed("Ball.position = { x: 10, y: 20 };");
    expect(JSON.stringify(program)).toContain('"name":"Vector2"');
    expect(check(program, scene).diagnostics).toEqual([]);
  });

  test("a vector's field must be a number", () => {
    const program = parsed('Ball.position.y = "high";');
    expect(check(program, scene).diagnostics.length).toBeGreaterThan(0);
  });

  test("tweening one number of a vector reads as tween on the vector", () => {
    const code = 'tween(Ball.position, { y: 100 }, 1, "linear");';
    const program = parsed(code);
    expect(JSON.stringify(program)).toContain('"name":"position.y"');
    expect(printTypeScript(program, check(program, scene).asyncFunctions, scene).code).toContain(
      code,
    );
  });
});

describe("modifier props", () => {
  test("each modifier keeps its own props, so two can share a name", () => {
    const code = "Ball.draggable.enabled = !Ball.collider.enabled;";
    const program = parsed(code);
    expect(JSON.stringify(program)).toContain('"name":"draggable.enabled"');
    expect(JSON.stringify(program)).toContain('"name":"collider.enabled"');
    expect(check(program, scene).diagnostics).toEqual([]);
    expect(printTypeScript(program, check(program, scene).asyncFunctions, scene).code).toContain(
      code,
    );
  });

  test("a vector under a modifier reads, sets and tweens by its path", () => {
    const code = "Ball.physics.velocity.x = Ball.physics.velocity.y * 2;";
    const program = parsed(code);
    expect(JSON.stringify(program)).toContain('"name":"physics.velocity.x"');
    expect(check(program, scene).diagnostics).toEqual([]);
    expect(printTypeScript(program, check(program, scene).asyncFunctions, scene).code).toContain(
      code,
    );
    const tween = 'tween(Ball.physics.velocity, { x: 0 }, 1, "linear");';
    const tweened = parsed(tween);
    expect(JSON.stringify(tweened)).toContain('"name":"physics.velocity.x"');
    expect(printTypeScript(tweened, check(tweened, scene).asyncFunctions, scene).code).toContain(
      tween,
    );
  });
});
