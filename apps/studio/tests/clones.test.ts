import { b, describeTestStep, SELF, types, type Program } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { createNode, type SceneNode } from "../src/project/model.ts";
import { toHtml } from "../src/project/html.ts";
import { AppSession, placedChildren, sceneRows } from "../src/project/session.ts";
import { runTests } from "../src/extensions/testing.ts";
import { oneScene, attach } from "./project.ts";

function play(root: SceneNode, unlimited = false, ticks = 5) {
  const lines: string[] = [];
  const session = new AppSession(oneScene(root), {
    print: (_node, _script, text) => lines.push(text),
    error: (_node, _script, message) => lines.push(`error: ${message}`),
    info: (message) => lines.push(`info: ${message}`),
    unlimited,
  });
  session.run();
  for (let i = 0; i < ticks; i++) session.tick(1 / 60);
  return { session, lines };
}

// What the Game shows, top to bottom: each Label's text in its own live copy.
function texts(session: AppSession, root: SceneNode): string[] {
  const out: string[] = [];
  const visit = (node: SceneNode, group: string, ids?: Record<string, string>) => {
    for (const at of placedChildren(node, group, ids, session.clones)) {
      if (at.node.type === "Label")
        out.push(String(session.prop(at.ids?.[at.node.id] ?? at.node.id, "text")));
      visit(at.node, at.group, at.ids);
    }
  };
  visit(root, "");
  return out;
}

const script = (program: Program) => [{ id: "s", name: "Label", program }];

function stamper() {
  const root = createNode("Container", "Main");
  const label = createNode("Label", "Label");
  const items = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"].map((t) => b.text(t));
  attach(
    label,
    ...script(
      b.program({
        scripts: [
          b.onStart([
            b.setProp("Label", "text", b.text("")),
            b.forEach("item", b.list(types.text, ...items), [
              b.setProp("Label", "text", b.v("item")),
              b.clone(),
            ]),
            b.setProp("Label", "text", b.text("ts makes 0 sense")),
          ]),
        ],
      }),
    ),
  );
  root.children = [label];
  return root;
}

describe("clones", () => {
  test("at most 300 clones, unless the safety limits are off", () => {
    const many = () => {
      const root = createNode("Container", "Main");
      const label = createNode("Label", "Label");
      attach(
        label,
        ...script(b.program({ scripts: [b.onStart([b.repeat(b.num(320), [b.clone()])])] })),
      );
      root.children = [label];
      return root;
    };
    const limited = play(many());
    expect(limited.session.clones).toHaveLength(300);
    expect(new Set(limited.lines)).toEqual(
      new Set(["error: There can be at most 300 clones at once."]),
    );
    const unlimited = play(many(), true);
    expect(unlimited.session.clones).toHaveLength(320);
    expect(unlimited.lines).toEqual([]);
  });

  test("every clone shares one frame's step budget, unless the safety limits are off", () => {
    const busy = () => {
      const root = createNode("Container", "Main");
      const label = createNode("Label", "Label");
      attach(
        label,
        ...script(
          b.program({
            scripts: [
              b.onStart([b.repeat(b.num(200), [b.clone()])]),
              b.onClone([b.forever([b.repeat(b.num(5100), [])])]),
            ],
          }),
        ),
      );
      root.children = [label];
      return root;
    };
    const limited = play(busy(), false, 1);
    expect(limited.lines.length).toBeGreaterThan(0);
    expect(limited.lines[0]).toMatch(/All the scripts together ran 1,000,000 steps in one frame/);
    const unlimited = play(busy(), true, 1);
    expect(unlimited.lines).toEqual([]);
  });

  test("each clone is left behind its original, like a stamp", () => {
    const root = stamper();
    const { session, lines } = play(root);
    expect(lines).toEqual([]);
    expect(texts(session, root).join(" ")).toBe("1 2 3 4 5 6 7 8 9 10 ts makes 0 sense");
  });

  test("a clone of a clone goes right before the clone it came from", () => {
    const root = createNode("Container", "Main");
    const label = createNode("Label", "Label");
    label.props.text = "original";
    attach(
      label,
      ...script(
        b.program({
          scripts: [
            b.onStart([b.setProp(SELF, "text", b.text("first")), b.clone()]),
            b.onClone([
              b.if(
                b.op(b.prop(SELF, "text"), "==", b.text("first")),
                [b.setProp(SELF, "text", b.text("second")), b.clone()],
                [b.setProp(SELF, "text", b.text("third"))],
              ),
            ]),
          ],
        }),
      ),
    );
    root.children = [label];
    const { session } = play(root);
    expect(texts(session, root)).toEqual(["third", "second", "first"]);
  });

  test("a clone's scripts change the clone, not the original", () => {
    const root = createNode("Container", "Main");
    const label = createNode("Label", "Label");
    attach(
      label,
      ...script(
        b.program({
          scripts: [
            b.onStart([b.setProp("Label", "text", b.text("original")), b.clone()]),
            b.onClone([b.setProp("Label", "text", b.text("clone"))]),
          ],
        }),
      ),
    );
    root.children = [label];
    const { session } = play(root);
    expect(texts(session, root)).toEqual(["clone", "original"]);
  });

  test("the scene tree lists clones before their original, with their children", () => {
    const root = createNode("Container", "Main");
    const box = createNode("Container", "Box");
    const inner = createNode("Label", "Inner");
    box.children = [inner];
    attach(box, ...script(b.program({ scripts: [b.onStart([b.clone(), b.clone()])] })));
    root.children = [box];
    const { session } = play(root);
    const rows = sceneRows(root, session.clones).map((r) => ({
      name: r.node.name,
      depth: r.depth,
      clone: !!r.clone,
      cloned: r.cloned,
    }));
    expect(rows).toEqual([
      { name: "Main", depth: 0, clone: false, cloned: false },
      { name: "Box", depth: 1, clone: true, cloned: true },
      { name: "Inner", depth: 2, clone: false, cloned: true },
      { name: "Box", depth: 1, clone: true, cloned: true },
      { name: "Inner", depth: 2, clone: false, cloned: true },
      { name: "Box", depth: 1, clone: false, cloned: false },
      { name: "Inner", depth: 2, clone: false, cloned: false },
    ]);
    const ids = sceneRows(root, session.clones).map((r) => r.liveId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("a collapsed clone hides its children, and Run clears the clones", () => {
    const root = createNode("Container", "Main");
    const box = createNode("Container", "Box");
    box.children = [createNode("Label", "Inner")];
    attach(box, ...script(b.program({ scripts: [b.onStart([b.clone()])] })));
    root.children = [box];
    const { session } = play(root);
    const clone = sceneRows(root, session.clones).find((r) => r.clone)!;
    expect(sceneRows(root, session.clones, new Set([clone.liveId]))).toHaveLength(4);
    const before = session.clones[0]!.key;
    session.run();
    expect(session.clones).toHaveLength(1);
    expect(session.clones[0]!.key).not.toBe(before);
  });

  test("a Timer inside a clone alerts that clone's scripts, and stops with it", () => {
    const root = createNode("Container", "Main");
    const enemy = createNode("Container", "Enemy");
    const tick = createNode("Timer", "Tick");
    tick.props.seconds = 0.05;
    enemy.children = [tick];
    attach(enemy, {
      id: "s",
      name: "Enemy",
      program: b.program({
        globals: [b.let("clone", b.bool(false))],
        scripts: [
          b.onStart([b.clone()]),
          b.onClone([b.set("clone", b.bool(true))]),
          b.on("Tick", "timeout", {}, [
            b.do(b.call("print", b.conditional(b.v("clone"), b.text("clone"), b.text("original")))),
            b.if(b.v("clone"), [b.deleteClone()]),
          ]),
        ],
      }),
    });
    root.children = [enemy];
    const { session, lines } = play(root);
    for (let i = 0; i < 30; i++) session.tick(1 / 60);
    expect(lines.toSorted()).toEqual(["clone", "original"]);
    expect(session.clones).toEqual([]);
  });

  test("a script outside a clone hears its buttons, and the original's own scripts don't", () => {
    const root = createNode("Container", "Main");
    const row = createNode("Container", "Row");
    row.children = [createNode("Button", "Pick")];
    root.children = [row];
    const hears = (id: string, text: string, ...more: Program["scripts"]) => ({
      id,
      name: id,
      program: b.program({
        scripts: [...more, b.on("Pick", "pressed", {}, [b.do(b.call("print", b.text(text)))])],
      }),
    });
    attach(root, hears("Main", "main"));
    attach(row, hears("Row", "row", b.onStart([b.clone()])));
    const { session, lines } = play(root);
    session.press("Pick", session.clones[0]!.key);
    expect(lines.toSorted()).toEqual(["main", "row"]);
    session.press("Pick");
    expect(lines.toSorted()).toEqual(["main", "main", "row", "row"]);
  });

  test("a script can clone another node", () => {
    const root = createNode("Container", "Main");
    const label = createNode("Label", "Star");
    root.children = [label];
    attach(root, {
      id: "main",
      name: "Main",
      program: b.program({ scripts: [b.onStart([b.clone("Star"), b.clone("Star")])] }),
    });
    attach(label, {
      id: "star",
      name: "Star",
      program: b.program({ scripts: [b.onClone([b.setProp(SELF, "text", b.text("clone"))])] }),
    });
    const { session, lines } = play(root);
    expect(lines).toEqual([]);
    expect(session.cloneCount("Star")).toBe(2);
    expect(texts(session, root)).toEqual(["clone", "clone", "Label"]);
  });

  test("each clone has its own variables, worked out again from their starting values", () => {
    const say = b.do(b.call("print", b.call("toText", b.v("here"))));
    const program = b.program({
      globals: [b.let("here", b.call("random", b.num(1), b.num(1_000_000)))],
      scripts: [b.onStart([b.set("here", b.num(0)), b.clone(), b.clone(), say]), b.onClone([say])],
    });
    const star = attach(createNode("Label", "Star"), { id: "s", name: "Star", program });
    const { lines } = play({ ...createNode("Container", "App"), children: [star] });
    expect(lines).toHaveLength(3);
    expect(new Set(lines).size).toBe(3);
    expect(lines.filter((line) => line === "0")).toHaveLength(1);
  });

  test("clones listen for keys too", () => {
    const root = createNode("Container", "Main");
    const label = createNode("Label", "Label");
    attach(
      label,
      ...script(
        b.program({
          scripts: [
            b.onStart([b.clone(), b.clone()]),
            b.onKey("Space", [b.do(b.call("print", b.text("jump")))]),
          ],
        }),
      ),
    );
    root.children = [label];
    const { session, lines } = play(root);
    for (const { fire } of session.keys) fire();
    expect(lines).toEqual(["jump", "jump", "jump"]);
    expect(session.runtimes).toHaveLength(3);
  });

  test("the HTML view lists clones before their original, each with its own text", () => {
    const root = stamper();
    const { session } = play(root);
    const text = toHtml(root, (id) => session.live[id], undefined, session.clones)
      .map((l) => l.tokens.map((t) => t.text).join(""))
      .join("\n");
    expect(text).toContain('<p data-clone-of="Label">1</p>');
    expect(text).toContain('<p data-clone-of="Label">10</p>');
    expect(text.indexOf(">10<")).toBeLessThan(text.indexOf('<p id="Label">'));
  });
});

test("checks can count clones and see which scene is showing", () => {
  const project = oneScene(stamper());
  const [exact, range, wrong, scene, other] = runTests(project, [
    { name: "ten", steps: [{ do: "expectClones", node: "Label", toBe: 10 }] },
    { name: "some", steps: [{ do: "expectClones", node: "Label", atLeast: 5, atMost: 20 }] },
    { name: "three", steps: [{ do: "expectClones", node: "Label", toBe: 3 }] },
    { name: "main", steps: [{ do: "expectScene", name: "Main" }] },
    { name: "menu", steps: [{ do: "expectScene", name: "Menu" }] },
  ]);
  expect([exact, range, scene].map((r) => r!.passed)).toEqual([true, true, true]);
  expect(wrong).toMatchObject({ passed: false, message: "There are 10 clones of Label, not 3." });
  expect(other).toMatchObject({ passed: false, message: "Main is showing, not Menu." });
  expect(describeTestStep({ do: "expectClones", node: "Label", atLeast: 2 })).toBe(
    "Expects at least 2 clones of Label",
  );
});
