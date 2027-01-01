import { b, check, types, type Program, type SceneInfo, type Stmt } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import {
  completeWord,
  completionsAt,
  GROUPS,
  narrowTo,
  oneOff,
  rank,
  type Point,
} from "../src/blocks/completion.ts";
import { crewScript } from "../src/project/sample.ts";

function labels(program: Program, point: Point, query = "", recency: string[] = []) {
  return rank(completionsAt(program, check(program), point), query, recency).map((c) => c.label);
}

function crewWith(stmt: Stmt) {
  const program = crewScript();
  const loop = program.scripts[0]!.body[1] as Extract<Stmt, { kind: "forEach" }>;
  loop.body.push(stmt);
  return { program, loop };
}

const none = b.program({});
const top = (query: string) => rank(completionsAt(none, check(none), { kind: "top" }), query, []);

describe("what's typed starts a block", () => {
  test("an operator first keeps matching once its number is typed", () => {
    for (const [query, op] of [
      ["/", "/"],
      ["/ 60", "/"],
      ["/60", "/"],
      ["== 2", "=="],
      ["= 2", "=="],
      ["< 3", "<"],
    ] as const)
      expect(top(query)[0]?.block).toMatchObject({ type: "sp_binary", fields: { OP: op } });
    expect(top("/ 60")[0]?.block?.inputs?.RIGHT?.shadow?.fields).toEqual({ NUM: 60 });
    expect(top("// 60")[0]?.label).toBe("// 60");
  });

  test("a value where a condition goes starts a comparison", () => {
    const branch = b.if(b.hole(), []);
    const program = b.program({
      globals: [b.let("score", b.num(0))],
      scripts: [b.onStart([branch])],
    });
    const at: Point = { kind: "value", parentId: branch.id, input: "CONDITION" };
    const labels = (query: string) =>
      rank(completionsAt(program, check(program), at), query, []).map((c) => c.label);
    expect(labels("5").slice(0, 3)).toEqual(["5 = ()", "5 < ()", "5 > ()"]);
    expect(labels("score").slice(0, 3)).toEqual(["score = ()", "score < ()", "score > ()"]);
    expect(labels("tru")[0]).toBe("true");
  });

  test("a name after define or def names the function", () => {
    for (const query of ["def testFunction", "define testFunction", "def testFunction()"]) {
      const [first] = top(query);
      expect(first?.label).toBe("define testFunction");
      expect(first?.block?.fields).toEqual({ NAME: "testFunction" });
    }
    expect(top("define")[0]?.key).toBe("top:function");
  });

  test("a word with one letter wrong still finds its block", () => {
    expect(oneOff("flag", "flag")).toBe(true);
    expect(oneOff("flga", "flag")).toBe(true);
    expect(oneOff("fag", "flag")).toBe(true);
    expect(oneOff("flags", "flag")).toBe(true);
    expect(oneOff("glas", "flag")).toBe(false);
    expect(top("repaet")[0]?.label).toMatch(/^repeat/);
  });

  test("operators come after sounds, and values after storage", () => {
    const groups = GROUPS.map((g) => g.name);
    const from = groups.indexOf("Sound");
    expect(groups.slice(from, from + 7)).toEqual([
      "Sound",
      "Operators",
      "Variables",
      "Lists",
      "Records",
      "Storage",
      "Values",
    ]);
  });
});

describe("completion", () => {
  test("a page finds game blocks only by searching; a 2D scene browses them", () => {
    const program = crewScript();
    const page = { self: "Card", nodes: { Card: { type: "Container", props: {}, signals: {} } } };
    const top = (scene: SceneInfo, query = "") =>
      rank(completionsAt(program, check(program), { kind: "top" }, scene), query, []).map(
        (c) => c.label,
      );
    expect(top(page)).not.toContain("every frame");
    expect(top(page)).not.toContain("when I start as a clone");
    expect(top(page, "every frame")).toContain("every frame");
    expect(top({ ...page, game: true })).toContain("every frame");
    expect(top({ ...page, game: true })).toContain("when I start as a clone");
  });

  test("typing a key finds when key pressed and key pressed? with that key", () => {
    const program = crewScript();
    const scene = {
      self: "Hero",
      game: true,
      nodes: { Hero: { type: "Sprite", props: {}, signals: {} } },
    };
    const top = rank(
      completionsAt(program, check(program), { kind: "top" }, scene),
      "when space key pressed",
      [],
    );
    expect(top[0]?.label).toMatch(/^when .*Space.* key pressed$/i);
    expect(top[0]?.block).toMatchObject({ type: "sp_when_key", fields: { KEY: "Space" } });
    const branch = b.if(b.hole(), []);
    const { program: inIf } = crewWith(branch);
    const value = rank(
      completionsAt(inIf, check(inIf), { kind: "value", parentId: branch.id, input: "CONDITION" }),
      "key a pressed",
      [],
    );
    expect(value[0]?.block).toMatchObject({
      type: "sp_call",
      extraState: { name: "keyDown" },
      inputs: { ARG0: { shadow: { type: "sp_choice", fields: { CHOICE: "A" } } } },
    });
  });

  test("spawn finds the spawn blocks before a block that only has it as an alias", () => {
    const stmt = b.do(b.call("print", b.text("hi")));
    const { program } = crewWith(stmt);
    const scene = {
      self: "Hero",
      game: true,
      prefabs: ["Enemy"],
      nodes: { Hero: { type: "Container", props: {}, signals: {}, methods: ["clear"] } },
    };
    const found = rank(
      completionsAt(program, check(program), { kind: "statement", position: stmt.id }, scene),
      "spawn",
      [],
    ).map((c) => c.label);
    expect(found.slice(0, 2)).toEqual([
      "spawn prefab Enemy in ()",
      "spawn prefab Enemy at x: () y: ()",
    ]);
    expect(found.findIndex((l) => l.includes("clear"))).toBeGreaterThan(1);
  });

  test("fade and glide find the tween blocks, set to the node's opacity", () => {
    const program = crewScript();
    const scene = {
      self: "Hero",
      game: true,
      nodes: {
        Hero: {
          type: "Sprite",
          props: { x: types.number, opacity: types.number, visible: types.boolean },
          signals: {},
        },
      },
    };
    const found = (query: string) =>
      rank(completionsAt(program, check(program), { kind: "top" }, scene), query, []);
    const fade = found("fade");
    expect(fade[0]?.block).toMatchObject({
      type: "sp_tween",
      fields: { PROP: "opacity", EASE: "easeOut" },
    });
    expect(found("glide").map((c) => c.label)).toContain(
      "tween opacity of myself to () in () secs and wait",
    );
  });

  test("as number and as text are found by to number and to string", () => {
    const say = b.do(b.call("print", b.hole()));
    const { program } = crewWith(say);
    expect(
      labels(program, { kind: "value", parentId: say.id, input: "ARG0" }, "to string")[0],
    ).toBe("() as text");
  });

  test("only offers booleans for a condition", () => {
    const branch = b.if(b.hole(), []);
    const { program } = crewWith(branch);
    const offered = labels(program, { kind: "value", parentId: branch.id, input: "CONDITION" });
    expect(offered).toContain("goal.doneToday");
    expect(offered).toContain("<> and <>");
    expect(offered).not.toContain("goal.streak");
    expect(offered).not.toContain("number");
  });

  test("offers text-producing blocks for print, scope first", () => {
    const say = b.do(b.call("print", b.hole()));
    const { program } = crewWith(say);
    const offered = labels(program, { kind: "value", parentId: say.id, input: "ARG0" });
    expect(offered[0]).toBe("goal.name");
    expect(offered).toContain("describe(goal)");
    expect(offered).toContain("() as text");
    expect(offered).toContain("join () + ()");
    expect(offered).not.toContain("number");
    expect(offered.indexOf("describe(goal)")).toBeLessThan(offered.indexOf("“text”"));
  });

  test("offers statements that fit the scope at a gap", () => {
    const { program, loop } = crewWith(b.do(b.call("print", b.text("hi"))));
    const offered = labels(program, { kind: "statement", position: `${loop.id}:body` });
    // `goal` is the loop's item, so it can't be reassigned, but its fields can.
    expect(offered).not.toContain("set goal to ()");
    expect(offered).toContain("set goal.streak to ()");
    expect(offered).toContain("push(goals, ())");
    expect(offered).toContain("completeGoal(goal)");
    expect(offered).toContain("print(text)");
    expect(offered).not.toContain("return ()");
  });

  test("offers returning a value only inside a function that gives one back", () => {
    const program = crewScript();
    const describeFn = program.functions[1]!;
    const offered = labels(program, { kind: "statement", position: describeFn.body[0]!.id });
    expect(offered).toContain("return ()");
  });

  test("narrows to fields when typing a dot", () => {
    const say = b.do(b.call("print", b.hole()));
    const { program } = crewWith(say);
    expect(labels(program, { kind: "value", parentId: say.id, input: "ARG0" }, "go.")).toEqual([
      "goal.name",
    ]);
  });

  test("Tab finishes the last word of typed code", () => {
    const say = b.do(b.call("print", b.hole()));
    const { program } = crewWith(say);
    const set = completionsAt(program, check(program), {
      kind: "value",
      parentId: say.id,
      input: "ARG0",
    });
    expect(completeWord(set, "goal.na", [])).toBe("goal.name");
    expect(completeWord(set, "goal.name + goal.na", [])).toBe("goal.name + goal.name");
    expect(completeWord(set, "goal.name ", [])).toBeNull();
    expect(completeWord(set, 'print("limit ro', [])).toBeNull();
    expect(completeWord(set, '"a" + goal.na', [])).toBe('"a" + goal.name');
  });

  test("turns a typed number into a number block", () => {
    const loop = b.repeat(b.hole(), []);
    const program = b.program({ scripts: [b.onStart([loop])] });
    const set = completionsAt(program, check(program), {
      kind: "value",
      parentId: loop.id,
      input: "TIMES",
    });
    const [first] = rank(set, "12", []);
    expect(first!.label).toBe("12");
    expect(first!.block).toEqual({ type: "sp_number", fields: { NUM: 12 } });
  });

  test("lifts recently used built-ins above the rest", () => {
    const program = b.program({
      globals: [b.let("score", b.num(0))],
      scripts: [b.onStart([])],
    });
    const script = program.scripts[0]!;
    const point: Point = { kind: "statement", position: `${script.id}:body` };
    const offered = labels(program, point, "", ["builtin:wait"]);
    expect(offered.slice(0, 2)).toEqual(["set score to ()", "wait(seconds)"]);
  });

  test("checks builtin inputs against the other inputs' types", () => {
    const add = b.do(b.call("push", b.list(types.text), b.hole()));
    const program = b.program({ scripts: [b.onStart([add])] });
    const offered = labels(program, { kind: "value", parentId: add.id, input: "ARG1" });
    expect(offered).toContain("“text”");
    expect(offered).not.toContain("number");
  });
});

describe("the full palette", () => {
  const scene = {
    nodes: {
      Greeting: { type: "Label", props: { text: types.text }, signals: {} },
      HelloButton: { type: "Button", props: { text: types.text }, signals: { pressed: [] } },
    },
  };

  test("“clicked” finds when Run clicked before the pressed signals it's an alias for", () => {
    const program = b.program({});
    const set = completionsAt(program, check(program), { kind: "top" }, scene);
    for (const query of ["clicked", "click", "when clicked"]) {
      const found = rank(set, query, []).map((c) => c.key);
      expect(found[0]).toBe("top:script");
      expect(found).toContain("signal:HelloButton.pressed");
    }
  });

  test("a lesson's block list narrows the menu to categories, keys and key starts", () => {
    const program = b.program({});
    const all = completionsAt(program, check(program), { kind: "top" }, scene);
    const narrowed = narrowTo(all, ["event", "control:if", "setProp:Greeting"]);
    const keys = narrowed.items.map((c) => c.key);
    expect(keys).toContain("signal:HelloButton.pressed");
    expect(keys).toContain("control:if");
    expect(keys).toContain("setProp:Greeting.text");
    expect(keys).not.toContain("control:forever");
    expect(keys).not.toContain("builtin:toNumber");
    expect(keys).not.toContain("prop:Greeting.text");
    expect(narrowed.composes).toBeUndefined();
    expect(rank(narrowed, "1 + 2", []).map((c) => c.key)).not.toContain("compose:0");
    expect(narrowTo(all, undefined)).toBe(all);
  });

  test("Clicking the canvas with the block-menu key offers every block, grouped, with the scene's signals and properties", () => {
    const program = b.program({});
    const { items } = completionsAt(program, check(program), { kind: "top" }, scene);
    const keys = items.map((c) => c.key);
    expect(keys).toContain("top:script");
    expect(keys).toContain("signal:HelloButton.pressed");
    expect(keys).toContain("setProp:Greeting.text");
    expect(keys).toContain("prop:Greeting.text");
    expect(keys).toContain("control:if");
    expect(keys).toContain("builtin:toNumber");
    expect(new Set(keys).size).toBe(keys.length);
    // Palette order: groups never interleave.
    const groups = items.map((c) => c.group);
    const order = groups.filter((g, i) => g !== groups[i - 1]);
    expect(new Set(order).size).toBe(order.length);
    expect(items.find((c) => c.key === "builtin:toText")).toMatchObject({
      group: "Operators",
      subgroup: "Casting",
    });
  });

  test("offers class members below a class whose id has a colon", () => {
    const program = crewScript();
    program.classes = [{ id: "a:b", name: "Thing", members: [] }];
    const offered = labels(program, { kind: "statement", position: "a:b:after" });
    expect(offered).toContain("constructor");
    expect(offered).toContain("public static field");
  });
});

describe("searching the add block menu", () => {
  const scene: SceneInfo = {
    self: "Player",
    nodes: {
      Player: {
        type: "Sprite",
        props: { position: types.number, x: types.number },
        signals: {},
        sounds: ["jump"],
      },
      Greeting: { type: "Label", props: { text: types.text }, signals: {} },
    },
  };
  const program = b.program({ scripts: [b.onStart([])] });
  const inside: Point = { kind: "statement", position: `${program.scripts[0]!.id}:body` };
  const found = (query: string, point: Point = inside) =>
    rank(completionsAt(program, check(program), point, scene), query, []);

  test.each(["set position", "set pos", "setpos", "set positon"])(
    "%s finds the set position blocks before code typed whole",
    (query) => {
      const keys = found(query).map((c) => c.key);
      expect(keys.slice(0, 2)).toEqual(["setProp:self.position", "setProp:Player.position"]);
      const firstComposite = keys.findIndex((k) => k.startsWith("compose:"));
      if (firstComposite >= 0) expect(firstComposite).toBeGreaterThan(1);
    },
  );

  test("a guessed composite never outranks a block, and copies of blocks aren't listed", () => {
    const results = found("set position");
    const labels = results.map((c) => c.label);
    expect(new Set(labels).size).toBe(labels.length);
    const volume = results.findIndex((c) => c.label.includes("volume"));
    expect(volume).toBeGreaterThan(labels.indexOf("set position of Player to ()"));
  });

  test("a modifier's props are their own blocks, in a category after Nodes", () => {
    const withPhysics: SceneInfo = {
      ...scene,
      nodes: {
        ...scene.nodes,
        Ball: {
          type: "Sprite",
          props: { x: types.number, "physics.velocity.x": types.number },
          signals: {},
        },
      },
    };
    const listed = rank(completionsAt(program, check(program), inside, withPhysics), "", []);
    const velocity = listed.find((c) => c.key === "setProp:Ball.physics.velocity.x");
    expect(velocity).toMatchObject({
      label: "set physics velocity.x of Ball to ()",
      group: "Physics",
      subgroup: "Properties",
    });
    const groups = [...new Set(listed.map((c) => c.group))];
    expect(groups.indexOf("Physics")).toBe(groups.indexOf("Nodes") + 1);
  });

  test("position lists the position blocks, the simpler first", () => {
    expect(found("position", { kind: "top" })[0]?.key).toBe("prop:self.position");
    expect(found("position")[0]?.key).toBe("setProp:self.position");
  });

  test("volume, say and when key find their blocks first", () => {
    expect(found("volume")[0]?.key).toBe("builtin:setVolume");
    expect(found("volume", { kind: "top" })[0]?.key).toBe("builtin:volumeOf");
    expect(found("say")[0]?.key).toBe("builtin:print");
    expect(found("when key", { kind: "top" })[0]?.key).toBe("top:key");
  });

  test("code typed whole still goes first when no block's words match", () => {
    expect(found("set score to 5")[0]?.key).toBe("compose:0");
  });

  test("scattered letters across words don't match", () => {
    expect(found("say").map((c) => c.key)).not.toContain("tween:self");
  });
});

describe("typing a member after a dot", () => {
  const scene: SceneInfo = {
    self: "Hero",
    game: true,
    records: [{ id: "task", name: "Task", fields: [{ name: "title", type: types.text }] }],
    nodes: {
      Hero: {
        type: "Sprite",
        props: { visible: types.boolean, "collider.width": types.number },
        signals: {},
        methods: ["grabFocus"],
      },
      Store: {
        type: "Node",
        props: { userName: types.text, theme: types.text, task: types.record("Task") },
        signals: {},
        module: "./Store",
      },
    },
  } as SceneInfo;
  const kept = b.let("kept", b.hole());
  const say = b.do(b.call("print", b.hole()));
  const program = b.program({
    globals: [b.let("score", b.num(0))],
    scripts: [b.onStart([kept, say])],
  });
  const ranked = (point: Point, query: string) =>
    rank(completionsAt(program, check(program, scene), point, scene), query, []);
  const slot: Point = { kind: "value", parentId: kept.id, input: "VALUE" };
  const body: Point = { kind: "statement", position: `${program.scripts[0]!.id}:body` };

  test("finds an autoload's variable by its start, in any case, and loosely", () => {
    for (const query of ["Store.user", "store.user", "Store.userName", "Store.name", "Store.usrnm"])
      expect(ranked(slot, query)[0]?.key).toBe("prop:Store.userName");
    expect(ranked(slot, "Store.").map((c) => c.key)).toEqual([
      "prop:Store.task",
      "prop:Store.theme",
      "prop:Store.userName",
    ]);
    expect(ranked(body, "Store.user")[0]?.key).toBe("setProp:Store.userName");
    expect(ranked({ kind: "top" }, "Store.user")[0]?.key).toBe("prop:Store.userName");
  });

  test("finds methods, modifiers' props, and the script's own variables", () => {
    expect(ranked(body, "Hero.grab")[0]?.key).toBe("nodeCall:Hero.grabFocus");
    expect(ranked(slot, "Hero.collider.w")[0]?.key).toBe("prop:Hero.collider.width");
    expect(ranked(slot, "this.sc")[0]?.key).toBe("var:score");
    expect(ranked(body, "this.vis")[0]?.key).toBe("setProp:self.visible");
  });

  test("a member of another type comes up only when nothing that fits does", () => {
    const text: Point = { kind: "value", parentId: say.id, input: "ARG0" };
    expect(ranked(text, "Store.").map((c) => c.key)).toEqual([
      "prop:Store.theme",
      "prop:Store.userName",
    ]);
    expect(ranked(text, "Hero.collider.w")[0]?.key).toBe("prop:Hero.collider.width");
  });

  test("offers no code that reads something that isn't there", () => {
    for (const query of [
      "Store.user",
      "Store.nope",
      "Nope.user",
      "score.user",
      "Store.user + 1",
      "print(Store.user)",
      "Store.nope = 1",
    ])
      for (const point of [slot, body, { kind: "top" } as const])
        expect(ranked(point, query).map((c) => c.detail)).not.toContainEqual(
          expect.stringMatching(/^composite/),
        );
  });

  test("still composes code around members that exist", () => {
    const first = ranked(slot, 'store.userName + "!"')[0];
    expect(first?.detail).toBe("composite");
    expect(ranked(body, "print(Store.userName)")[0]?.detail).toBe("composite");
    expect(ranked(slot, "Hero.collider.width + 1")[0]?.detail).toBe("composite");
    expect(ranked(slot, "Store.task.title")[0]?.detail).toBe("composite");
  });
});
