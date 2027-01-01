import { readFileSync } from "node:fs";
import * as Blockly from "blockly/core";
import { parseTypeScript, printTypeScript, types, type SceneInfo } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { copyEvents, copyFields, setCopyFields } from "../src/blocks/copySignals.ts";
import { registerBlocks, setEditorHooks } from "../src/blocks/definitions.ts";
import { programToState, stateToProgram, type WorkspaceState } from "../src/blocks/serialize.ts";
import {
  allNodes,
  createNode,
  defaultsFor,
  findNode,
  PROJECT_SETTINGS,
  SCENE_SETTINGS,
  sceneInfo,
  type Project,
  type SceneNode,
} from "../src/project/model.ts";
import { renameInTree, renameSceneIn } from "../src/project/propSearch.ts";
import { renameVariable } from "../src/project/refactor.ts";
import { renamedPublic } from "../src/project/scopeRename.ts";
import { followRenames, replaceInScripts } from "../src/project/scriptReplace.ts";
import { store } from "../src/project/store.ts";
import { expandTree } from "../src/project/instances.ts";
import { scriptSymbols } from "../src/editor/scene/symbols.ts";
import { AppSession } from "../src/project/session.ts";

const parsed = (text: string, scene?: SceneInfo) => {
  const result = parseTypeScript(text, { scene });
  if (result.problem) throw new Error(result.problem.message);
  return result.program;
};

const node = (
  type: Parameters<typeof createNode>[0],
  name: string,
  children: SceneNode[] = [],
  scripts: string[] = [],
): SceneNode => ({ ...createNode(type, name), id: name, children, scripts });

/** A Main page with a Row in it, and the templates given, each with one script of the same name. */
function project(
  scripts: Record<string, string>,
  main: SceneNode[] = [node("Container", "Row")],
  inside: Record<string, SceneNode[]> = {},
): Project {
  const templates = Object.keys(scripts).filter((name) => name !== "Main" && name !== "Stats");
  const settings = defaultsFor(SCENE_SETTINGS.ui);
  let made = {
    name: "Test",
    type: "app",
    main: "Main",
    scenes: [
      { id: "Main", name: "Main", settings, root: node("Container", "Main", main, ["Main-file"]) },
      ...templates.map((name) => ({
        id: name,
        name,
        settings,
        folder: "templates",
        root: node("Container", name, inside[name], [`${name}-file`]),
      })),
    ],
    folders: [{ id: "templates", name: "Components" }],
    settings: defaultsFor(PROJECT_SETTINGS),
    files: [],
  } as unknown as Project;
  // Each script is read knowing the ones before it, so Main comes last.
  const order = Object.keys(scripts).sort((a, b) => Number(a === "Main") - Number(b === "Main"));
  if (scripts.Stats) order.unshift(...order.splice(order.indexOf("Stats"), 1));
  for (const name of order) {
    const scene = made.scenes.find((s) => s.name === name);
    const info = scene && sceneInfo(made, scene, scene.root!);
    const files = [
      ...made.files!,
      {
        id: `${name}-file`,
        name,
        program: parsed(scripts[name]!, info),
        ...(scene ? { extends: "Container" as const } : { autoload: true as const }),
      },
    ];
    made = { ...made, files };
  }
  return made;
}

function play(p: Project, unlimited = false) {
  const lines: string[] = [];
  const session = new AppSession(p, {
    print: (_node, _script, text) => lines.push(text),
    error: (_node, _script, message) => lines.push(`error: ${message}`),
    info: (message) => lines.push(`info: ${message}`),
    unlimited,
  });
  const ran = session.run();
  expect(session.problems).toEqual([]);
  expect(ran).toBe(true);
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) session.tick(1 / 60);
  };
  const nodes = () => allNodes(expandTree(p, session.tree).root);
  const copies = (name: string) => nodes().filter((n) => n.name === name && n.id.includes("spawn"));
  return { session, lines, tick, nodes, copies };
}

const script = (name: string, body: string, fields = "", more = "") =>
  `export default class ${name} extends Container {
${fields}
  private async start() {
${body}
  }
${more}}
`;
const CHIP = script("Chip", "print(this.label);", `public label: string = "none";`);

describe("spawning into a node", () => {
  test("each copy is inside the node with its own values, and clear() removes only them", () => {
    const main = script(
      "Main",
      `for (const name of ["a", "b"]) { spawn(Chip, Row, { label: name }); }`,
      "",
      `@onKey("C") private onC() { Row.clear(); }`,
    );
    const { nodes, copies, lines, tick, session } = play(
      project({ Main: main, Chip: CHIP }, [node("Container", "Row", [node("Label", "Kept")])]),
    );
    tick();
    expect(lines).toEqual(["a", "b"]);
    const row = nodes().find((n) => n.name === "Row")!;
    expect(row.children.map((c) => c.name)).toEqual(["Kept", "Chip", "Chip"]);
    expect(copies("Chip")).toHaveLength(2);
    session.keys.find((k) => k.key === "C")!.fire();
    tick();
    expect(copies("Chip")).toHaveLength(0);
    expect(nodes().some((n) => n.name === "Kept")).toBe(true);
    expect(session.runtimes.filter((r) => r.node.name === "Chip")).toHaveLength(0);
  });

  test("a node that can't hold others says so", () => {
    const { lines, tick } = play(
      project({ Main: script("Main", "spawn(Chip, Title);"), Chip: CHIP }, [
        node("Label", "Title"),
      ]),
    );
    tick();
    expect(lines).toEqual(["error: A Label can't hold Chip."]);
  });

  test("spawning inside a loop over the nodes that run doesn't skip or repeat any", () => {
    const main = script(
      "Main",
      "",
      "public frames: number = 0;",
      "private update(delta: number) { this.frames = this.frames + 1; spawn(Chip, Row); }",
    );
    const chip = script("Chip", "", "", `private update(delta: number) { print("frame"); }`);
    const { session, copies, lines, tick } = play(project({ Main: main, Chip: chip }));
    tick(5);
    expect(copies("Chip")).toHaveLength(5);
    const runner = session.runtimes.find((r) => r.node.name === "Main")!;
    expect(session.problems).toEqual([]);
    expect(runner.runtime.state).toBe("running");
    const before = lines.length;
    tick();
    expect(lines.length - before).toBeGreaterThanOrEqual(5);
    expect(lines.length - before).toBeLessThanOrEqual(7);
  });
});

describe("when a copy's start scripts run", () => {
  const stats = `export default class Stats {
  public static next: string = "before";
}
`;

  test("lists and records are starting values too, and each copy has its own", () => {
    const chip = script(
      "Chip",
      `this.tags.push("new"); print(this.tags.join(" ") + String(this.at.x));`,
      `public tags: string[] = []; public at: Spot = { x: 1 };`,
    );
    const stats = `type Spot = { x: number };
export default class Stats { static seen = 0; }`;
    const main = script(
      "Main",
      `const tags: string[] = ["a"];
    spawn(Chip, Row, { tags: tags, at: { x: 5 } });
    spawn(Chip, Row, { tags: tags });
    print(String(tags.length));`,
    );
    const { lines, tick } = play(project({ Main: main, Stats: stats, Chip: chip }));
    tick();
    expect(lines).toEqual(["a new5", "a new1", "1"]);
  });

  test("a plain spawn still starts later, so it sees what the script sets after it", () => {
    const { lines, tick } = play(
      project({
        Main: script("Main", `spawn(Chip, 1, 2); Stats.next = "after";`),
        Chip: script("Chip", "print(Stats.next);"),
        Stats: stats,
      }),
    );
    tick(3);
    expect(lines).toEqual(["after"]);
  });

  test("one with values or a node starts at once, before the next line", () => {
    const { lines, tick } = play(
      project({
        Main: script(
          "Main",
          `spawn(Chip, Row); spawn(Chip, 1, 2, { spot: 1 }); Stats.next = "after";`,
        ),
        Chip: script("Chip", "print(Stats.next);", "public spot: number = 0;"),
        Stats: stats,
      }),
    );
    tick(3);
    expect(lines).toEqual(["before", "before"]);
  });

  const twins = (spawns: string) =>
    project({
      Main: script("Main", "spawn(Chip, Row);"),
      Chip: script("Chip", spawns, "public spot: number = 0;"),
    });

  test("a copy that spawns two of its own kind stops at the limit", () => {
    const { copies, lines, tick } = play(
      twins("spawn(Chip, 1, 2, { spot: 1 }); spawn(Chip, 1, 2, { spot: 2 });"),
    );
    tick(20);
    expect(copies("Chip")).toHaveLength(300);
    expect(new Set(lines)).toEqual(new Set(["error: There can be at most 300 spawned at once."]));
  });

  test("with no limits, one frame still makes only so many", () => {
    const { copies, tick } = play(twins("spawn(Chip, 1, 2, { spot: 1 });"), true);
    tick();
    const first = copies("Chip").length;
    expect(first).toBeGreaterThan(1);
    expect(first).toBeLessThan(30);
    tick();
    expect(copies("Chip").length).toBeGreaterThan(first);
  });
});

describe("blocks and renaming", () => {
  const code = script(
    "Main",
    `spawn(Chip, 1, 2, { label: "x" }); spawn(Chip, Row); spawn(Chip, Row, { label: "y" });`,
  );

  test("the blocks load and save every shape", () => {
    registerBlocks();
    const program = parsed(code);
    const workspace = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(programToState(program), workspace);
    expect(workspace.getBlocksByType("sp_spawn_in", false)).toHaveLength(2);
    const saved = Blockly.serialization.workspaces.save(workspace) as WorkspaceState;
    expect(printTypeScript(stateToProgram(saved, program).program).code).toBe(
      printTypeScript(program).code,
    );
  });

  test("scripts know a prefab's public variables", () => {
    const p = project({ Main: code, Chip: CHIP });
    expect(sceneInfo(p, p.scenes[0]!, p.scenes[0]!.root!).spawnValues?.Chip).toEqual({
      label: types.text,
    });
  });

  test("renaming the prefab or the node follows into spawn", () => {
    const main = (p: Project) =>
      printTypeScript(p.files!.find((f) => f.name === "Main")!.program).code;
    const p = project({ Main: code, Chip: CHIP });
    expect(main(renameSceneIn(p, "Chip", "Tag"))).toContain('spawn(Tag, Row, { label: "y" });');
    expect(main(renameInTree(p, "Main", "Row", "List"))).toContain("spawn(Chip, List);");
  });
});

describe("spawning and removing many", () => {
  // Time this thread spent working, so a busy computer doesn't fail the test.
  const work = (run: () => void) => {
    const { user, system } = process.threadCpuUsage();
    run();
    const spent = process.threadCpuUsage({ user, system });
    return (spent.user + spent.system) / 1000;
  };
  const press = ({ session }: ReturnType<typeof play>, key: string) =>
    session.keys.find((k) => k.key === key)!.fire();
  const COIN = script(
    "Coin",
    "Mark.visible = false; if (this.worth < 0) { await wait(0.01); this.remove(); }",
    "public worth: number = 0;",
  );
  const spawner = script(
    "Main",
    "",
    "private i: number = 0;",
    `@onKey("S") private onS() { this.i = 0; while (this.i < 250) { spawn(Coin, Row, { worth: this.i }); this.i = this.i + 1; } }
@onKey("R") private onR() { this.i = 0; while (this.i < 250) { spawn(Coin, 1, 2, { worth: 0 - 1 }); this.i = this.i + 1; } }
@onKey("C") private onC() { Row.clear(); }`,
  );
  const mark = { Coin: [node("Container", "Mark")], Nest: [node("Container", "Mark")] };

  test("250 in one step are quick to spawn, to clear, and to remove themselves", () => {
    const p = project({ Coin: COIN, Main: spawner }, undefined, mark);
    const best = { spawn: Infinity, clear: Infinity, remove: Infinity };
    for (let i = 0; i < 3; i++) {
      const running = play(p);
      running.tick();
      best.spawn = Math.min(
        best.spawn,
        work(() => press(running, "S")),
      );
      expect(running.copies("Coin")).toHaveLength(250);
      expect(running.session.runtimes).toHaveLength(251);
      best.clear = Math.min(
        best.clear,
        work(() => press(running, "C")),
      );
      expect(running.copies("Coin")).toHaveLength(0);
      press(running, "R");
      expect(running.copies("Coin")).toHaveLength(250);
      best.remove = Math.min(
        best.remove,
        work(() => running.tick()),
      );
      expect(running.lines).toEqual([]);
      expect(running.copies("Coin")).toHaveLength(0);
      expect(running.session.runtimes).toHaveLength(1);
    }
    expect(best.spawn).toBeLessThan(100);
    expect(best.clear).toBeLessThan(100);
    expect(best.remove).toBeLessThan(100);
  });

  test("the app redraws once a step, however many were spawned", () => {
    let redraws = 0;
    const session = new AppSession(project({ Coin: COIN, Main: spawner }, undefined, mark), {
      print: () => {},
      error: () => {},
      info: () => {},
      changed: () => redraws++,
    });
    session.run();
    session.tick(1 / 60);
    redraws = 0;
    session.keys.find((k) => k.key === "S")!.fire();
    expect(redraws).toBe(1);
  });

  test("the tree and the order scripts run in are the same as when it's all built again", () => {
    const main = script(
      "Main",
      "",
      "",
      `@onKey("1") private on1() { spawn(Coin, 1, 2); spawn(Nest, Row, { deep: 2 }); spawn(Coin, Late, { worth: 1 }); }
@onKey("2") private on2() { spawn(Coin, this, { worth: 2 }); spawn(Nest, 3, 4); spawn(Coin, Row); }
@onKey("3") private on3() { Row.clear(); }
@onKey("4") private on4() { spawn(Coin, Boxed, { worth: 4 }); }
@onKey("5") private on5() { spawn(Coin, 0, 0, { worth: 0 - 1 }); }`,
    );
    const nest = script(
      "Nest",
      "if (this.deep > 0) { spawn(Nest, Mark, { deep: this.deep - 1 }); } spawn(Coin, Mark);",
      "public deep: number = 0;",
    );
    const boxed = script("Boxed", "this.clone();");
    const p = project(
      { Coin: COIN, Boxed: boxed, Nest: nest, Main: main },
      [
        node("Container", "Row"),
        node("Container", "Boxed", [], ["Boxed-file"]),
        node("Container", "Late"),
      ],
      mark,
    );
    const running = play(p);
    const { session, tick } = running;
    const matches = () => {
      const grown = expandTree(p, session.tree);
      // Another project object, so nothing kept from before is used.
      const again = expandTree({ ...p }, session.tree);
      const shown = (root: SceneNode | null) => ({ ...root, spawned: undefined });
      expect(shown(grown.root)).toEqual(shown(again.root));
      expect(Object.fromEntries(grown.placed)).toEqual(Object.fromEntries(again.placed));
      const ids = allNodes(again.root).map((n) => n.id);
      expect(
        Object.keys(session.live)
          .filter((id) => !id.includes("~"))
          .sort(),
      ).toEqual([...ids].sort());
      const order = session.runtimes.map((r) => ids.indexOf(r.node.id));
      // Each node has one script, and the clones' scripts come after all of those.
      const own = order.slice(0, new Set(order).size);
      expect(own).toEqual([...own].sort((a, b) => a - b));
      expect(order).not.toContain(-1);
    };
    tick();
    for (const key of "1241352141325") {
      press(running, key);
      matches();
      tick();
      matches();
    }
    expect(running.copies("Nest").length).toBeGreaterThan(1);
    expect(running.lines).toEqual([]);
  });
});

describe("hearing any copy of a prefab", () => {
  const hears = (name: string, body = "", more = "") =>
    script(
      name,
      body,
      "",
      `@on(Answer.pressed) private onAnswerPressed(answer: Answer) { print("${name} " + answer.letter); }
${more}`,
    );
  const ANSWER = script("Answer", "", `public letter: string = "?";`);
  const placed = (name: string, id: string): SceneNode => ({
    ...node("Container", name),
    id,
    instance: name,
  });
  const press = ({ session, tick }: ReturnType<typeof play>, n: SceneNode) => {
    session.press(n.name, "", n.id);
    tick();
  };

  test("spawned in a node, spawned at a point, and placed", () => {
    const main = hears("Main", `spawn(Answer, Row, { letter: "A" }); spawn(Answer, 1, 2);`);
    const p = project({ Answer: ANSWER, Main: main }, [
      node("Container", "Row"),
      { ...placed("Answer", "own"), fields: { "Answer-file": { letter: "P" } } },
    ]);
    const running = play(p);
    running.tick(2);
    for (const copy of running.copies("Answer")) press(running, copy);
    press(
      running,
      running.nodes().find((n) => n.id === "own")!,
    );
    expect(running.lines).toEqual(["Main A", "Main ?", "Main P"]);
  });

  test("the TypeScript view offers the prefab's signals and the copy's variables", () => {
    const p = project({ Answer: ANSWER, Main: hears("Main") });
    const { global, members } = scriptSymbols(p, "Main-file", undefined)!;
    const names = (key?: string) => members.get(key ?? "")?.map((s) => s.name);
    expect(names(global.find((s) => s.name === "Answer")?.of)).toContain("pressed");
    expect(names("Answer")).toContain("letter");
    expect(names("Answer")).not.toContain("pressed");
  });

  test("a copy's breakpoints can be set before its start scripts run", () => {
    const calls: string[] = [];
    const main = script("Main", `spawn(Chip, Row, { label: "a" });`);
    const session = new AppSession(project({ Chip: CHIP, Main: main }), {
      print: (_node, _script, text) => calls.push(text),
      error: () => {},
      info: () => {},
      spawned: () => calls.push(`spawned ${session.scripts.length}`),
    });
    session.run();
    session.tick(1 / 60);
    expect(calls).toEqual(["spawned 2", "a"]);
  });

  test("the example in the docs runs", () => {
    const docs = readFileSync(
      new URL("../../docs/content/docs/games/clones.mdx", import.meta.url),
      "utf8",
    );
    const example = /```ts tab="Game script"\n(export default class Quiz[\s\S]*?)```/.exec(
      docs,
    )![1]!;
    const main = example.replace(
      "Quiz extends Panel {",
      'Main extends Container {\n  private start() { spawn(Answer, Answers, { word: "Paris", right: true }); }',
    );
    const answer = script(
      "Answer",
      "",
      'public word: string = "";\n  public right: boolean = false;',
    );
    const running = play(
      project({ Answer: answer, Main: main }, [
        node("Container", "Answers"),
        node("Label", "Score"),
      ]),
    );
    running.tick();
    press(running, running.copies("Answer")[0]!);
    expect(running.session.prop("Score", "text")).toBe("Correct: Paris");
    expect(running.copies("Answer")).toEqual([]);
  });

  test("the copy is the same value each time, and its properties can be set", () => {
    const main = script(
      "Main",
      `spawn(Answer, Row, { letter: "A" }); spawn(Answer, Row, { letter: "B" });`,
      "",
      `@on(Answer.pressed) private async onAnswerPressed(answer: Answer) {
        const same = answer === answer;
        answer.letter = answer.letter + "!";
        answer.visible = false;
        await wait(0.1);
        print(answer.letter);
        if (same) { Row.clear(); }
        print(answer.letter);
      }`,
    );
    const running = play(project({ Answer: ANSWER, Main: main }));
    running.tick();
    const [, second] = running.copies("Answer");
    press(running, second!);
    expect(running.session.prop(second!.id, "visible")).toBe(false);
    running.tick(10);
    expect(running.lines).toEqual([
      "B!",
      "error: This Answer was removed. Read what you need from it before removing it.",
    ]);
  });

  test("a copy in another copy or a subpage is heard there, and not by the page around it", () => {
    const p = project(
      {
        Answer: ANSWER,
        Card: hears("Card"),
        Sub: hears("Sub", `spawn(Answer, Holder, { letter: "in" }); spawn(Answer, 1, 2);`),
        Main: hears("Main"),
      },
      [placed("Card", "card1"), node("Subpages", "Subpages")],
    );
    const scene = (name: string) => p.scenes.find((s) => s.name === name)!;
    scene("Card").root!.children.push(placed("Answer", "inner"));
    Object.assign(scene("Sub"), { parent: "Main", folder: undefined });
    scene("Sub").root!.children.push(node("Container", "Holder"));
    const running = play(p);
    running.tick(2);
    press(
      running,
      running.nodes().find((n) => n.id === "card1/inner")!,
    );
    expect(running.lines).toEqual(["Card ?"]);
    const [inside, atTop] = running.copies("Answer");
    press(running, inside!);
    expect(running.lines.slice(1)).toEqual(["Sub in"]);
    // At the top of the page, so the page hears it, and so does the subpage that spawned it.
    press(running, atTop!);
    expect(running.lines.slice(2)).toEqual(["Main ?", "Sub ?"]);
  });

  test("a signal's own inputs come after the copy", () => {
    const p = project({
      Answer: ANSWER,
      Main: script("Main", "spawn(Answer, Row);"),
    });
    const prefab = p.scenes.find((s) => s.name === "Answer")!;
    prefab.root = { ...createNode("TextInput", "Answer"), id: "box" };
    const read = parsed(
      script(
        "Main",
        `spawn(Answer, Row);`,
        "",
        `@on(Answer.changed) private onAnswerChanged(answer: Answer, text: string) { print(text + answer.value); }`,
      ),
      sceneInfo(p, p.scenes[0]!, p.scenes[0]!.root!),
    );
    const { session, lines, tick, copies } = play({
      ...p,
      files: p.files!.map((f) => (f.name === "Main" ? { ...f, program: read } : f)),
    });
    tick();
    session.input("Answer", "value", "hi", "changed", "", copies("Answer")[0]!.id);
    tick();
    expect(lines).toEqual(["hihi"]);
  });

  test("the block loads, saves, and offers the copy's properties", () => {
    registerBlocks();
    const p = project({ Answer: ANSWER, Main: hears("Main") });
    const { program } = p.files!.find((f) => f.name === "Main")!;
    const info = sceneInfo(p, p.scenes[0]!, p.scenes[0]!.root!);
    const workspace = new Blockly.Workspace();
    setEditorHooks(workspace, { program: () => program, scene: () => info } as never);
    Blockly.serialization.workspaces.load(programToState(program), workspace);
    expect(workspace.getBlocksByType("sp_when_copy_signal", false)).toHaveLength(1);
    const saved = Blockly.serialization.workspaces.save(workspace) as WorkspaceState;
    const back = stateToProgram(saved, program).program;
    expect(back.scripts.map((s) => s.event)).toEqual(program.scripts.map((s) => s.event));
    const field = workspace.getBlocksByType("sp_field", false)[0]!.getField("NAME");
    const offered = (field as Blockly.FieldDropdown).getOptions(false).map(([, value]) => value);
    expect(offered).toContain("letter");
    expect(offered).toContain("visible");

    const picked = copyEvents(info).find((c) => c.key === "copySignal:Answer.pressed")!;
    expect(picked.label).toBe("when any Answer pressed");
    const made = Blockly.serialization.blocks.append(picked.block as never, workspace);
    expect(made.getFieldValue("SIGNAL")).toBe("pressed");
    const scope = [{ name: "answer", type: types.instance("Answer"), constant: false }];
    const letters = copyFields(info, scope, (t) => t.kind === "text").map((c) => c.label);
    expect(letters[0]).toBe("answer.letter");
    expect(setCopyFields(info, scope).map((c) => c.label)).toContain("set answer.letter to ()");
  });
});

describe("renaming a prefab's public variable", () => {
  const LISTENS = script(
    "Main",
    `spawn(Chip, 1, 2, { label: "x" }); spawn(Other, Row, { label: "z" });`,
    'public label: string = "mine";',
    `@on(Chip.pressed) private onChipPressed(chip: Chip) { chip.label = chip.label + this.label; }`,
  );
  const made = () => {
    const p = project(
      {
        Main: LISTENS,
        Chip: CHIP,
        Other: script("Other", `spawn(Chip, Hold, { label: "y" });`, `public label: string = "";`),
        Stats: `export default class Stats {
  public static count: number = 0;
}
`,
      },
      [
        node("Container", "Row"),
        {
          ...node("Container", "One"),
          instance: "Chip",
          fields: { "Chip-file": { label: "set" }, "Other-file": { label: "kept" } },
        },
      ],
    );
    p.scenes.find((s) => s.name === "Other")!.root!.children.push(node("Container", "Hold"));
    return p;
  };
  const code = (p: Project, name: string) =>
    printTypeScript(p.files!.find((f) => f.name === name)!.program, undefined, undefined, {}).code;
  const renamed = (p: Project) => {
    const before = p.files!.find((f) => f.name === "Chip")!.program;
    const after = renameVariable(before, "label", "word");
    expect(renamedPublic(before, after)).toEqual([["label", "word"]]);
    return { before, after };
  };

  test("reaches spawn calls in every script, copies in handlers, and placed copies", () => {
    const p = made();
    const { before, after } = renamed(p);
    const next = followRenames(p, "Chip-file", renamedPublic(before, after));
    expect(code(next, "Main")).toContain('spawn(Chip, 1, 2, { word: "x" });');
    expect(code(next, "Main")).toContain('spawn(Other, Row, { label: "z" });');
    expect(code(next, "Main")).toContain("chip.word = chip.word + label;");
    expect(code(next, "Other")).toContain('spawn(Chip, Hold, { word: "y" });');
    expect(findNode(next.scenes[0]!.root, "One")!.fields).toEqual({
      "Chip-file": { word: "set" },
      "Other-file": { label: "kept" },
    });
    const stats = (q: Project) => q.files!.find((f) => f.name === "Stats");
    expect(stats(next)).toBe(stats(p));
  });

  test("in the studio, it's one step with the rename", () => {
    const p = made();
    store.openWorkspace("rename-public-test", () => p);
    const { after } = renamed(p);
    store.rewriteScript("Chip-file", after);
    expect(code(store.state.project, "Main")).toContain('spawn(Chip, 1, 2, { word: "x" });');
    expect(Object.values(store.state.analyses).flatMap((a) => a.checked.diagnostics)).toEqual([]);
    expect(store.state.reloads["Other-file"]).toBeGreaterThan(
      store.state.reloads["Stats-file"] ?? 0,
    );
  });

  test("find and replace keeps the renames and its own replacements", () => {
    const next = replaceInScripts(made(), { pattern: /^(label|x)$/g, replacement: "word" });
    expect(code(next, "Main")).toContain('spawn(Chip, 1, 2, { word: "word" });');
    expect(code(next, "Other")).toContain('spawn(Chip, Hold, { word: "y" });');
  });

  test("renaming the prefab follows into the handler", () => {
    const next = renameSceneIn(made(), "Chip", "Name Tag");
    expect(code(next, "Main")).toContain("NameTag.pressed.listen((chip: NameTag) => {");
    const same = renameInTree(made(), "Main", "One", "Chip");
    expect(code(renameInTree(same, "Main", "One", "Two"), "Main")).toContain("Chip.pressed.listen");
  });
});

test("a copy placed in another copy signals the one it's in, and not the scene around it", () => {
  const listens = (name: string) =>
    script(name, "", "", `@on(Chip.pressed) private onChip() { print("${name}"); }`);
  const placed = (type: "Container" | "Button", name: string, id: string): SceneNode => ({
    ...node(type, name),
    id,
    instance: name,
  });
  const p = project({ Main: listens("Main"), Card: listens("Card"), Chip: script("Chip", "") }, [
    placed("Container", "Card", "card1"),
    placed("Button", "Chip", "chip1"),
  ]);
  const root = (name: string) => p.scenes.find((s) => s.name === name)!.root!;
  root("Chip").type = "Button";
  root("Chip").scripts = [];
  root("Card").children.push(placed("Button", "Chip", "inner"));
  const { session, lines, tick } = play(p);
  tick();
  session.press("Chip", "", "card1/inner");
  tick();
  expect(lines).toEqual(["Card"]);
  session.press("Chip", "", "chip1");
  tick();
  expect(lines).toEqual(["Card", "Main"]);
});
