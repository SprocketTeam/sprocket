import { b, check, printTypeScript, types } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { attach, lifted, scriptOn } from "./project.ts";
import {
  createNode,
  createScene,
  defaultsFor,
  PROJECT_SETTINGS,
  sceneInfo,
  type Project,
} from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";

// Game.ts keeps the score; Level1 adds to it and moves on; Level2 prints it.
function game(autoload = true): Project {
  const score = b.let("score", b.num(0));
  score.public = true;
  const level = (name: string, body: ReturnType<typeof b.setProp>[]) => {
    const scene = createScene(name);
    const root = createNode("Group2D", name);
    attach(root, {
      id: `${name}-script`,
      name,
      program: b.program({ scripts: [b.onStart(body)] }),
    });
    return { ...scene, root };
  };
  return lifted({
    name: "Game",
    scenes: [
      level("Level1", [
        b.setProp("Game", "score", b.op(b.prop("Game", "score"), "+", b.num(5))),
        b.changeScene("Level2"),
      ]),
      level("Level2", [b.do(b.call("print", b.call("toText", b.prop("Game", "score"))))]),
    ],
    files: [
      {
        id: "game",
        name: "Game",
        program: b.program({ globals: [score] }),
        ...(autoload && { autoload: true as const }),
      },
    ],
    settings: defaultsFor(PROJECT_SETTINGS),
  });
}

describe("autoloads", () => {
  test("every scene's scripts can read and set an autoload's public variables", () => {
    const project = game();
    for (const scene of project.scenes) {
      const info = sceneInfo(project, scene, scene.root!);
      expect(info.nodes.Game?.props.score).toEqual(types.number);
      expect(check(scriptOn(project, scene.root!).program, info).diagnostics).toEqual([]);
    }
    const plain = game(false);
    expect(sceneInfo(plain, plain.scenes[0], plain.scenes[0]!.root!).nodes.Game).toBeUndefined();
  });

  test("an autoload keeps running, and keeps its values, when the scene changes", () => {
    const lines: string[] = [];
    const session = new AppSession(game(), {
      print: (_node, _script, text) => lines.push(text),
      error: (_node, _script, message) => lines.push(`error: ${message}`),
      info: (message) => lines.push(`info: ${message}`),
    });
    expect(session.run()).toBe(true);
    for (let i = 0; i < 5; i++) session.tick(1 / 60);
    expect(session.playing?.name).toBe("Level2");
    expect(lines).toEqual(["5"]);
    expect(session.runtimeOf("game")?.readGlobal("score")).toBe(5);
    session.dispose();
    expect(session.runtimeOf("game")).toBeUndefined();
  });

  test("the TypeScript view reads it by the file's name", () => {
    const project = game();
    const scene = project.scenes[0]!;
    const code = printTypeScript(
      scriptOn(project, scene.root!).program,
      undefined,
      sceneInfo(project, scene, scene.root!),
    ).code;
    expect(code).toContain("Game.score");
    expect(code).toContain('import { Game } from "./Game";');
  });
});
