import * as Blockly from "blockly/core";
import { b, check, types, type Program } from "@sprocket/lang";
import { publicDataStart } from "../src/project/startValues.ts";
import { describe, expect, test } from "vite-plus/test";
import { registerBlocks } from "../src/blocks/definitions.ts";
import { programToState, stateToProgram, type WorkspaceState } from "../src/blocks/serialize.ts";
import {
  copyTree,
  createNode,
  publicFields,
  publicData,
  publicValues,
  sceneInfo,
  type SceneNode,
} from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { oneScene, rootOf, attach, scriptOn } from "./project.ts";

registerBlocks();

function roundTrip(program: Program) {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(programToState(program), workspace);
  const saved = Blockly.serialization.workspaces.save(workspace) as WorkspaceState;
  return stateToProgram(saved, program).program;
}

function withSpeed() {
  const speed = b.let("speed", b.num(5));
  speed.public = true;
  return b.program({
    globals: [speed, b.let("hits", b.num(0))],
    scripts: [b.everyFrame([b.setProp("Shown", "text", b.call("toText", b.v("speed")))])],
  });
}

describe("blocks", () => {
  test("every frame and public variables survive a trip through the blocks", () => {
    const program = withSpeed();
    expect(roundTrip(program)).toEqual(program);
  });
});

describe("public variables", () => {
  test("only public numbers, text, booleans and colors are listed", () => {
    expect(publicFields(withSpeed())).toEqual([{ name: "speed", kind: "number", value: 5 }]);
  });

  test("a node's value that no longer fits the variable is left out", () => {
    const node = { fields: { main: { speed: "fast", hits: 3 } } };
    expect(publicValues(node, "main", withSpeed())).toEqual({});
    expect(publicValues({ fields: { main: { speed: 9 } } }, "main", withSpeed())).toEqual({
      speed: 9,
    });
  });

  const withData = () =>
    b.program({
      records: [b.record("Drop", { name: types.text, chance: types.number })],
      globals: [
        { ...b.let("tags", b.list(types.text, b.text("slime"))), public: true },
        {
          ...b.let("drop", b.rec("Drop", { name: b.text("gem"), chance: b.num(1) })),
          public: true,
        },
        {
          ...b.let("later", b.list(types.number, b.call("random", b.num(1), b.num(2)))),
          public: true,
        },
        b.let("mine", b.list(types.number)),
      ],
    });

  test("each node starts public lists and records at its own copy", () => {
    const program = withData();
    expect(publicData(program).map((f) => f.name)).toEqual(["tags", "drop", "later"]);
    const node = {
      fields: {
        main: { tags: ["bat"], drop: { name: "bone", chance: 2 }, later: ["no"], mine: [1] },
      },
    };
    const values = publicValues(node, "main", program);
    expect(values).toEqual({ tags: ["bat"], drop: { name: "bone", chance: 2 } });
    expect(values.tags).not.toBe(node.fields.main.tags);
    // A record that has since got another field is left out, so the script's own start is used.
    const old = { fields: { main: { drop: { name: "bone" } } } };
    expect(publicValues(old, "main", program)).toEqual({});
  });

  test("the Inspector shows the node's list, then its prefab's, then the script's", () => {
    const script = { id: "main", program: withData() };
    const { records } = script.program;
    const start = (...nodes: Pick<SceneNode, "fields">[]) =>
      publicDataStart(script, "tags", records, nodes);
    const prefab = { fields: { main: { tags: ["ghost"] } } };
    expect(start({}, prefab)).toEqual(["ghost"]);
    expect(start({ fields: { main: { tags: [] } } }, prefab)).toEqual([]);
    expect(start({})).toEqual(["slime"]);
    expect(publicDataStart(script, "later", records, [{}])).toBeUndefined();
  });

  test("a copied node keeps the same script and its own values", () => {
    const node: SceneNode = {
      ...createNode("Label", "Shown"),
      scripts: ["main"],
      fields: { main: { speed: 9 }, "base-script": { size: 2 } },
    };
    const copy = copyTree(node);
    expect(copy.scripts).toEqual(["main"]);
    expect(copy.fields).toEqual({ main: { speed: 9 }, "base-script": { size: 2 } });
  });

  test("a running node starts the variable at its own value", () => {
    const root = createNode("Container", "Main");
    const label = createNode("Label", "Shown");
    attach(label, { id: "main", name: "Main", program: withSpeed() });
    label.fields = { main: { speed: 42 } };
    root.children = [label];
    const lines: string[] = [];
    const session = new AppSession(oneScene(root), {
      print: () => {},
      error: (_node, _script, message) => lines.push(message),
      info: () => {},
    });
    session.run();
    session.tick(1 / 60);
    expect(lines).toEqual([]);
    expect(session.prop(session.idOf("Shown")!, "text")).toBe("42");
  });
});

describe("scripts talking", () => {
  function race(publicSpeed: boolean) {
    const root = createNode("Group2D", "Main");
    const turtle = createNode("Sprite", "Turtle");
    const speed = b.let("speed", b.num(2));
    if (publicSpeed) speed.public = true;
    attach(turtle, { id: "turtle", name: "Turtle", program: b.program({ globals: [speed] }) });
    turtle.fields = { turtle: { speed: 3 } };
    const hare = createNode("Sprite", "Hare");
    attach(hare, {
      id: "hare",
      name: "Hare",
      program: b.program({
        scripts: [
          b.onStart([
            b.do(b.call("print", b.call("toText", b.prop("Turtle", "speed")))),
            b.setProp("Turtle", "speed", b.num(7)),
            b.do(b.call("print", b.call("toText", b.prop("Turtle", "speed")))),
          ]),
        ],
      }),
    });
    root.children = [turtle, hare];
    return oneScene(root, "2d");
  }

  test("a script reads and sets another script's public variable", () => {
    const project = race(true);
    const info = sceneInfo(project, project.scenes[0], rootOf(project).children[1]);
    expect(info.nodes.Turtle!.props.speed).toEqual(types.number);
    expect(
      check(scriptOn(project, rootOf(project).children[1]!).program, info).diagnostics,
    ).toEqual([]);
    const lines: string[] = [];
    const session = new AppSession(project, {
      print: (_node, _script, text) => lines.push(text),
      error: (_node, _script, message) => lines.push(message),
      info: () => {},
    });
    session.run();
    session.tick(1 / 60);
    expect(lines).toEqual(["3", "7"]);
  });

  test("a private one says to make it public", () => {
    const project = race(false);
    const hare = rootOf(project).children[1]!;
    const { diagnostics } = check(
      scriptOn(project, hare).program,
      sceneInfo(project, project.scenes[0], hare),
    );
    expect(diagnostics[0]?.message).toBe(
      "`speed` is private to Turtle.ts. Make it public there (right-click its `let`) to use it from another script.",
    );
  });
});
