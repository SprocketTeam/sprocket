import { b, printTypeScript, types, type Expr, type Program } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import {
  createNode,
  createScene,
  defaultsFor,
  fileNode,
  PROJECT_SETTINGS,
  sceneInfo,
  type Project,
  type PropValue,
} from "../src/project/model.ts";
import { oneScene, rootOf, withRoot, attach, lifted } from "./project.ts";
import { AppSession } from "../src/project/session.ts";
import { AppUnderTest } from "../src/extensions/testing.ts";

function app(program: Program) {
  const root = createNode("Container", "Main");
  const label = createNode("Label", "Shown");
  label.props.text = "…";
  const input = createNode("TextInput", "Input");
  const button = createNode("Button", "Add");
  root.children = [label, input, button];
  attach(root, { id: "main", name: "Main", program });
  return oneScene(root);
}

function play(project: Project) {
  const lines: string[] = [];
  const session = new AppSession(lifted(project), {
    print: (_node, _script, text) => lines.push(text),
    error: (_node, _script, message) => lines.push(`error: ${message}`),
    info: (message) => lines.push(`info: ${message}`),
  });
  const ran = session.run();
  const shown = () => session.prop(session.idOf("Shown")!, "text");
  return { session, lines, shown, ran };
}

const withProgram = (project: Project, program: Program): Project =>
  withRoot(project, attach({ ...rootOf(project) }, { id: "main", name: "Main", program }));

const counter = (step: number) =>
  b.program({
    globals: [b.let("count", b.num(0))],
    scripts: [
      b.on("Add", "pressed", {}, [
        b.set("count", b.op(b.v("count"), "+", b.num(step))),
        b.setProp("Shown", "text", b.call("toText", b.v("count"))),
      ]),
    ],
  });

describe("play mode", () => {
  test("a clicked value is the running app's, also while its script has a problem", async () => {
    const program = (extra: ReturnType<typeof b.let>[] = []) =>
      b.program({
        globals: [b.let("count", b.num(1)), ...extra],
        scripts: [b.onStart([b.set("count", b.num(9)), b.setProp("Shown", "text", b.text("on"))])],
      });
    const project = app(program());
    const { session } = play(project);
    session.tick(1 / 60);
    const wrong = b.let("wrong", b.text("not a number"), types.number);
    session.update(withProgram(project, program([wrong])));
    expect(session.problems).toHaveLength(1);

    const value = (expr: Expr) => session.readerOf("main")!.report(expr);
    expect(await value(b.prop("Shown", "text"))).toEqual({ ok: true, value: "on" });
    expect(await value(b.v("count"))).toEqual({ ok: true, value: 9 });

    // A second edit that doesn't fix it changes nothing.
    session.update(withProgram(project, program([wrong, b.let("more", b.num(0))])));
    expect(await value(b.v("count"))).toEqual({ ok: true, value: 9 });
  });

  test("keeps responding after every script has finished", () => {
    const { session, shown } = play(app(counter(1)));
    for (let i = 0; i < 120; i++) session.tick(1 / 60);
    session.press("Add");
    expect(shown()).toBe("1");
  });

  test("Run starts from the design and fresh memory", () => {
    const project = app(counter(1));
    const { session, shown } = play(project);
    session.press("Add");
    session.press("Add");
    expect(shown()).toBe("2");
    expect(session.run()).toBe(true);
    expect(shown()).toBe("…");
    session.press("Add");
    expect(shown()).toBe("1");
  });

  test("an edit applies right away and keeps the app's memory", () => {
    const project = app(counter(1));
    const { session, shown } = play(project);
    session.press("Add");
    session.update(withProgram(project, counter(10)));
    session.press("Add");
    expect(shown()).toBe("11");
  });

  test("a script that's mid-way starts again with its new code", () => {
    const loop = (text: string) =>
      b.program({
        scripts: [
          {
            ...b.onStart([
              b.forever([
                b.setProp("Shown", "text", b.text(text)),
                b.do(b.call("wait", b.num(0.1))),
              ]),
            ]),
            id: "loop",
          },
        ],
      });
    const project = app(loop("old"));
    const { session, shown } = play(project);
    session.tick(1 / 60);
    expect(shown()).toBe("old");
    session.update(withProgram(project, loop("new")));
    session.tick(1 / 60);
    expect(shown()).toBe("new");
  });

  test("an edited start script runs again; an unchanged one doesn't", () => {
    const start = (text: string) =>
      b.program({
        globals: [b.let("runs", b.num(0))],
        scripts: [
          { ...b.onStart([b.setProp("Shown", "text", b.text(text))]), id: "setup" },
          { ...b.onStart([b.set("runs", b.op(b.v("runs"), "+", b.num(1)))]), id: "count" },
          {
            ...b.on("Add", "pressed", {}, [
              b.setProp("Shown", "text", b.call("toText", b.v("runs"))),
            ]),
            id: "show",
          },
        ],
      });
    const first = start("old");
    const project = app(first);
    const { session, shown } = play(project);
    session.tick(1 / 60);
    expect(shown()).toBe("old");
    const edited = start("new");
    edited.scripts[1] = first.scripts[1]!;
    edited.scripts[2] = first.scripts[2]!;
    edited.globals = first.globals;
    session.update(withProgram(project, edited));
    session.tick(1 / 60);
    expect(shown()).toBe("new");
    session.press("Add");
    session.tick(1 / 60);
    expect(shown()).toBe("1");
  });

  test("changing a prop in the design shows in the app", () => {
    const project = app(counter(1));
    const { session, shown } = play(project);
    const root = rootOf(project);
    const label = root.children[0]!;
    session.update(
      withRoot(project, {
        ...root,
        children: [{ ...label, props: { ...label.props, text: "Hi" } }, ...root.children.slice(1)],
      }),
    );
    expect(shown()).toBe("Hi");
  });

  test("a project with problems doesn't start", () => {
    const broken = b.program({
      scripts: [b.on("Add", "pressed", {}, [b.setProp("Shown", "text", b.num(1))])],
    });
    const { ran, session } = play(app(broken));
    expect(ran).toBe(false);
    expect(session.problems).toHaveLength(1);
  });

  test("an edit that adds a problem says so once when the script should respond", () => {
    const project = app(counter(1));
    const { session, lines } = play(project);
    const broken = b.program({
      scripts: [b.on("Add", "pressed", {}, [b.setProp("Shown", "text", b.num(1))])],
    });
    session.update(withProgram(project, broken));
    session.press("Add");
    session.press("Add");
    expect(lines.filter((l) => l.includes("has problems"))).toHaveLength(1);
  });
});

function signUp(program: Program, { clear = false } = {}): Project {
  const root = createNode("Container", "Main");
  const label = createNode("Label", "Shown");
  const form = createNode("Form", "SignUp");
  form.props.clearOnSubmit = clear;
  const field = createNode("Field", "NameField");
  const name = createNode("TextInput", "NameInput");
  name.props.required = true;
  const note = createNode("TextInput", "NoteInput");
  const send = createNode("SubmitButton", "Send");
  field.children = [name];
  form.children = [field, note, send];
  root.children = [label, form];
  attach(root, { id: "main", name: "Main", program });
  return oneScene(root, "ui", "Forms");
}

const greet = b.program({
  scripts: [
    b.on("SignUp", "submitted", {}, [
      b.setProp("Shown", "text", b.op(b.text("Hi "), "+", b.prop("NameInput", "value"))),
    ]),
  ],
});

describe("forms", () => {
  test("Enter in a box submits its Form", () => {
    const app_ = new AppUnderTest(signUp(greet));
    app_.submit("NameInput", "Ada");
    expect(app_.prop("Shown", "text")).toBe("Hi Ada");
  });

  test("a SubmitButton submits its Form", () => {
    const app_ = new AppUnderTest(signUp(greet));
    app_.type("NameInput", "Sam");
    app_.press("Send");
    expect(app_.prop("Shown", "text")).toBe("Hi Sam");
  });

  test("an empty required box stops it and is marked until someone types", () => {
    const app_ = new AppUnderTest(signUp(greet));
    expect(app_.submitForm("SignUp")).toEqual(["NameInput"]);
    expect(app_.prop("Shown", "text")).not.toContain("Hi");
    expect(app_.prop("NameInput", "error")).toBe("Fill this in.");
    app_.type("NameInput", "A");
    expect(app_.prop("NameInput", "error")).toBe("");
  });

  test("clearOnSubmit empties the boxes after scripts read them", () => {
    const app_ = new AppUnderTest(signUp(greet, { clear: true }));
    app_.type("NoteInput", "hello");
    app_.submit("NameInput", "Ada");
    expect(app_.prop("Shown", "text")).toBe("Hi Ada");
    expect(app_.prop("NameInput", "value")).toBe("");
    expect(app_.prop("NoteInput", "value")).toBe("");
  });

  test("a handler reads the boxes before clearOnSubmit empties them, even while another script waits", () => {
    const busy = b.program({
      scripts: [...greet.scripts, b.onStart([b.do(b.call("wait", b.num(10)))])],
    });
    const app_ = new AppUnderTest(signUp(busy, { clear: true }));
    app_.submit("NameInput", "Ada");
    expect(app_.prop("Shown", "text")).toBe("Hi Ada");
    expect(app_.prop("NameInput", "value")).toBe("");
  });

  test("a box outside a Form still sends its own submitted", () => {
    const program = b.program({
      scripts: [
        b.on("Input", "submitted", { text: types.text }, [b.setProp("Shown", "text", b.v("text"))]),
      ],
    });
    const app_ = new AppUnderTest(app(program));
    app_.submit("Input", "Ada");
    expect(app_.prop("Shown", "text")).toBe("Ada");
  });

  test("scripts can submit, reset and validate", () => {
    const program = b.program({
      scripts: [
        ...greet.scripts,
        b.on("NoteInput", "changed", { text: types.text }, [b.nodeCall("SignUp", "submit")]),
        b.on("Send", "pressed", {}, [b.nodeCall("NameInput", "validate")]),
      ],
    });
    const app_ = new AppUnderTest(signUp(program));
    app_.type("NameInput", "Ada");
    app_.type("NoteInput", "x");
    expect(app_.prop("Shown", "text")).toBe("Hi Ada");
    const reset = b.program({
      scripts: [
        b.on("Send", "pressed", {}, [b.nodeCall("NameInput", "validate")]),
        b.on("NoteInput", "changed", { text: types.text }, [b.nodeCall("SignUp", "reset")]),
      ],
    });
    const other = new AppUnderTest(signUp(reset));
    other.press("Send");
    expect(other.prop("NameInput", "error")).toBe("Fill this in.");
    other.type("NameInput", "Sam");
    other.type("NoteInput", "y");
    expect(other.prop("NameInput", "value")).toBe("");
    expect(other.prop("NameInput", "error")).toBe("");
  });

  test("only Forms submit", () => {
    const program = b.program({ scripts: [b.onStart([b.nodeCall("Shown", "submit")])] });
    const { session } = play(signUp(program));
    expect(session.problems[0]?.diagnostic.message).toContain("can't `submit`");
  });
});

function withValidator(
  rules: Record<string, PropValue>,
  program: Program = greet,
  { required = false } = {},
): Project {
  const project = signUp(program);
  const field = rootOf(project).children[1]!.children[0]!;
  field.children[0]!.props.required = required;
  field.modifiers = ["Validator"];
  for (const [k, v] of Object.entries(rules)) field.props[`validator.${k}`] = v;
  return project;
}

describe("validators", () => {
  test("check in order and the first problem is shown", () => {
    const app_ = new AppUnderTest(withValidator({ minLength: 3, pattern: "[a-z]+" }));
    expect(app_.submitForm("SignUp")).toEqual(["NameInput"]);
    expect(app_.prop("NameInput", "error")).toBe("Use at least 3 characters.");
    app_.type("NameInput", "ABCD");
    expect(app_.prop("NameInput", "error")).toBe("This doesn't look right.");
    app_.submit("NameInput", "abcd");
    expect(app_.prop("Shown", "text")).toBe("Hi abcd");
  });

  test("an empty check is off, and message replaces the standard one", () => {
    const app_ = new AppUnderTest(withValidator({ maxLength: 2, message: "Too long." }));
    app_.submit("NameInput", "Ada");
    expect(app_.prop("NameInput", "error")).toBe("Too long.");
    app_.submit("NameInput", "Al");
    expect(app_.prop("Shown", "text")).toBe("Hi Al");
  });

  test("change checks wait for the first submit unless told not to", () => {
    const waits = new AppUnderTest(withValidator({ maxLength: 2 }));
    waits.type("NameInput", "long");
    expect(waits.prop("NameInput", "error")).toBe("");
    const eager = new AppUnderTest(withValidator({ maxLength: 2, afterFirstSubmit: false }));
    eager.type("NameInput", "long");
    expect(eager.prop("NameInput", "error")).toBe("Use at most 2 characters.");
  });

  test("blur checks run when the box loses focus", () => {
    const app_ = new AppUnderTest(
      withValidator({ email: true, checkOn: "blur", afterFirstSubmit: false }),
    );
    app_.type("NameInput", "ada");
    expect(app_.prop("NameInput", "error")).toBe("");
    app_.leave("NameInput");
    expect(app_.prop("NameInput", "error")).toBe("Enter an email address.");
  });

  test("a custom check doesn't run while an earlier one fails", () => {
    const program = b.program({
      globals: [b.let("calls", b.num(0))],
      scripts: [
        b.on("NameField", "validating", { value: types.text }, [
          b.set("calls", b.op(b.v("calls"), "+", b.num(1))),
          b.setProp("Shown", "text", b.call("toText", b.v("calls"))),
        ]),
      ],
    });
    const app_ = new AppUnderTest(
      withValidator({ custom: true, checkOn: "submit" }, program, { required: true }),
    );
    app_.submitForm("SignUp");
    expect(app_.prop("Shown", "text")).toBe("Label");
    app_.submit("NameInput", "Ada");
    expect(app_.prop("Shown", "text")).toBe("1");
  });

  const slow = b.program({
    scripts: [
      b.on("NameField", "validating", { value: types.text }, [
        b.do(b.call("wait", b.num(1))),
        b.if(b.op(b.v("value"), "==", b.text("admin")), [
          b.setProp("NameField", "validator.valid", b.bool(false)),
          b.setProp("NameField", "validator.message", b.text("That name is taken.")),
        ]),
      ]),
      ...greet.scripts,
    ],
  });
  const slowly = () => {
    const { session } = play(withValidator({ custom: true }, slow));
    const prop = (node: string, name: string) => session.prop(session.idOf(node)!, name);
    return { session, prop, checking: () => prop("NameField", "validator.checking") };
  };

  test("a check that waits holds the submit until it's done", () => {
    const { session, prop, checking } = slowly();
    session.input("NameInput", "value", "ada");
    expect(session.submit("SignUp")).toEqual([]);
    expect(checking()).toBe(true);
    expect(prop("Shown", "text")).toBe("Label");
    // Pressing again doesn't start the check over.
    session.tick(0.6);
    session.submit("SignUp");
    session.tick(0.6);
    expect(checking()).toBe(false);
    expect(prop("Shown", "text")).toBe("Hi ada");
  });

  test("a check that waits and fails shows its message and doesn't submit", () => {
    const { session, prop, checking } = slowly();
    session.input("NameInput", "value", "admin");
    session.submit("SignUp");
    session.tick(1.1);
    expect(checking()).toBe(false);
    expect(prop("NameInput", "error")).toBe("That name is taken.");
    expect(prop("Shown", "text")).toBe("Label");
  });

  test("editing starts a waiting check over and cancels the submit", () => {
    const { session, prop, checking } = slowly();
    session.input("NameInput", "value", "admin");
    session.submit("SignUp");
    session.tick(0.6);
    session.input("NameInput", "value", "ada");
    session.tick(0.6);
    expect(checking()).toBe(true);
    session.tick(0.6);
    expect(checking()).toBe(false);
    expect(prop("NameInput", "error")).toBe("");
    expect(prop("Shown", "text")).toBe("Label");
    session.submit("SignUp");
    session.tick(1.1);
    expect(prop("Shown", "text")).toBe("Hi ada");
  });

  test("a custom check is a script that sets valid and message", () => {
    const program = b.program({
      scripts: [
        b.on("NameField", "validating", { value: types.text }, [
          b.if(b.op(b.v("value"), "==", b.text("admin")), [
            b.setProp("NameField", "validator.valid", b.bool(false)),
            b.setProp("NameField", "validator.message", b.text("That name is taken.")),
          ]),
        ]),
        ...greet.scripts,
      ],
    });
    const app_ = new AppUnderTest(withValidator({ custom: true }, program));
    app_.submit("NameInput", "admin");
    expect(app_.prop("NameInput", "error")).toBe("That name is taken.");
    app_.submit("NameInput", "ada");
    expect(app_.prop("Shown", "text")).toBe("Hi ada");
  });
});

describe("list items", () => {
  test("scripts push rows and the change shows", () => {
    const project = app(
      b.program({
        scripts: [
          b.on("Add", "pressed", {}, [
            b.do(b.call("push", b.prop("Rows", "items"), b.prop("Input", "value"))),
          ]),
        ],
      }),
    );
    rootOf(project).children.push(createNode("List", "Rows"));
    const { session } = play(project);
    const before = session.live;
    session.setProp(session.idOf("Input")!, "value", "Milk");
    session.press("Add");
    expect(session.live).not.toBe(before);
    expect(session.prop(session.idOf("Rows")!, "items")).toEqual(["Milk"]);
    expect(rootOf(project).children.at(-1)!.props.items).toEqual([]);
  });
});

describe("the Crew template", () => {
  test("adds goals from its form and marks them done from the list", async () => {
    const { sampleProject } = await import("../src/project/sample.ts");
    const crew = new AppUnderTest(sampleProject());
    expect(crew.prop("GoalList", "items")).toEqual(["Run: 3"]);
    crew.submit("GoalInput", "Stretch");
    expect(crew.prop("GoalList", "items")).toEqual(["Run: 3", "Stretch: 0"]);
    expect(crew.prop("GoalInput", "value")).toBe("");
    expect(crew.submitForm("GoalForm")).toEqual(["GoalInput"]);
    crew.type("GoalInput", "x".repeat(41));
    expect(crew.prop("GoalInput", "error")).toBe("Keep it under 40 characters.");
  });
});

const sceneWithRoot = (name: string, kind: "ui" | "2d") => ({
  ...createScene(name),
  root: createNode(kind === "2d" ? "Group2D" : "Container", name),
});

describe("pages and scenes", () => {
  // Each page is its own tree: Home has Go, About has Shown, and each has its own script.
  function pages(home: Program, about: Program): Project {
    const first = sceneWithRoot("Home", "ui");
    const second = sceneWithRoot("About", "ui");
    first.root!.children = [createNode("Button", "Go")];
    attach(first.root!, { id: "home", name: "Home", program: home });
    const shown = createNode("Label", "Shown");
    second.root!.children = [shown, createNode("Button", "Back")];
    attach(second.root!, { id: "about", name: "About", program: about });
    return { name: "Test", type: "app", scenes: [first, second], settings: {} };
  }

  const aboutShows = b.program({
    scripts: [b.onStart([b.setProp("Shown", "text", b.text("about"))])],
  });

  test("the main page shows on Run, and open page switches after the step", () => {
    const home = b.program({
      scripts: [
        b.on("Go", "pressed", {}, [
          b.changeScene("About"),
          b.do(b.call("print", b.text("still here"))),
        ]),
      ],
    });
    const project = pages(home, aboutShows);
    const { session, shown, ran, lines } = play(project);
    expect(ran).toBe(true);
    expect(session.playing?.name).toBe("Home");
    expect(session.idOf("Shown")).toBeUndefined();
    session.press("Go");
    expect(lines).toContain("still here");
    expect(session.playing?.name).toBe("About");
    expect(session.idOf("Go")).toBeUndefined();
    session.tick(1 / 60);
    expect(shown()).toBe("about");
  });

  test("the main page can be any page", () => {
    const project = pages(b.program({}), aboutShows);
    project.main = project.scenes[1]!.id;
    const { session, shown } = play(project);
    expect(session.playing?.name).toBe("About");
    session.tick(1 / 60);
    expect(shown()).toBe("about");
  });

  test("going back builds the page fresh, variables included", () => {
    const counts = b.program({
      globals: [b.let("visits", b.num(0))],
      scripts: [
        b.onStart([
          b.set("visits", b.op(b.v("visits"), "+", b.num(1))),
          b.setProp("Shown", "text", b.call("toText", b.v("visits"))),
        ]),
        b.on("Back", "pressed", {}, [b.changeScene("Home")]),
      ],
    });
    const home = b.program({ scripts: [b.on("Go", "pressed", {}, [b.changeScene("About")])] });
    const { session, shown } = play(pages(home, counts));
    session.press("Go");
    session.tick(1 / 60);
    expect(shown()).toBe("1");
    session.press("Back");
    expect(session.playing?.name).toBe("Home");
    session.press("Go");
    session.tick(1 / 60);
    expect(shown()).toBe("1");
  });

  test("a game's scene root hears presses on the screen", () => {
    const title = sceneWithRoot("Title", "2d");
    const level = sceneWithRoot("Level1", "2d");
    attach(title.root!, {
      id: "title",
      name: "Title",
      program: b.program({
        scripts: [
          b.on("Title", "pressed", { x: types.number, y: types.number }, [b.changeScene("Level1")]),
        ],
      }),
    });
    const { session } = play({
      name: "Test",
      type: "game",
      scenes: [title, level],
      settings: defaultsFor(PROJECT_SETTINGS),
    });
    expect(session.playing?.name).toBe("Title");
    session.emit("Title", "pressed", [10, 20]);
    expect(session.playing?.name).toBe("Level1");
  });

  test("a page's Play button starts a 2D scene in the same project", () => {
    const about = sceneWithRoot("About", "ui");
    const level = sceneWithRoot("Level1", "2d");
    about.root!.children = [createNode("Button", "Play")];
    const program = b.program({
      scripts: [b.on("Play", "pressed", {}, [b.changeScene("Level1")])],
    });
    attach(about.root!, { id: "about", name: "About", program });
    const project: Project = {
      name: "Test",
      type: "game",
      scenes: [about, level],
      settings: defaultsFor(PROJECT_SETTINGS),
    };
    const info = sceneInfo(project, about);
    expect(info.pages).toEqual(["About"]);
    expect(printTypeScript(program, undefined, info).code).toContain('loadScene("Level1");');
    const { session } = play(project);
    expect(session.playing?.name).toBe("About");
    session.press("Play");
    session.tick(1 / 60);
    expect(session.playing?.name).toBe("Level1");
  });

  test("going to a page that doesn't exist is a problem", () => {
    const home = b.program({ scripts: [b.onStart([b.changeScene("Nowhere")])] });
    const { session, ran } = play(pages(home, aboutShows));
    expect(ran).toBe(false);
    expect(session.problems[0]?.diagnostic.message).toBe("There's no scene named `Nowhere`.");
  });
});

describe("text and anchor props in scripts", () => {
  test("scripts read and set them, and they print as TypeScript", () => {
    const root = createNode("Group2D", "Main");
    root.children = [createNode("Text2D", "Score")];
    const program = b.program({
      scripts: [
        b.onStart([
          b.setProp("Score", "anchor", b.text("top-left")),
          b.setProp("Score", "lineHeight", b.num(1.5)),
          b.setProp("Score", "wrap", b.bool(true)),
        ]),
      ],
    });
    attach(root, { id: "main", name: "Main", program });
    const project = oneScene(root, "2d");
    const info = sceneInfo(project, project.scenes[0], root);
    expect(info.nodes.Score!.props).toMatchObject({
      anchor: types.text,
      horizontalAlign: types.text,
      lineHeight: types.number,
      maxWidth: types.number,
      wrap: types.boolean,
      fontWeight: types.text,
    });
    const code = printTypeScript(program, undefined, info).code;
    expect(code).toContain('Score.anchor = "top-left";');
    expect(code).toContain("Score.lineHeight = 1.5;");
    const { session, lines } = play(project);
    session.tick(1 / 60);
    expect(lines).toEqual([]);
    const id = session.idOf("Score")!;
    expect(session.prop(id, "anchor")).toBe("top-left");
    expect(session.prop(id, "wrap")).toBe(true);
  });
});

describe("script files", () => {
  const sandbox = (program: Program): Project => ({
    name: "Sandbox",
    type: "app",
    scenes: [],
    files: [{ id: "f1", name: "main", program }],
    settings: defaultsFor(PROJECT_SETTINGS),
  });
  const hello = (text: string) =>
    b.program({ scripts: [b.onStart([b.do(b.call("print", b.text(text)))])] });

  test("Run starts the main file with no scene, and it prints", () => {
    const { session, lines, ran } = play(sandbox(hello("Hello")));
    session.tick(1 / 60);
    expect(ran).toBe(true);
    expect(session.fileId).toBe("f1");
    expect(lines).toEqual(["Hello"]);
  });

  test("an edit to the running file takes effect, as a scene's scripts do", () => {
    const project = sandbox(hello("one"));
    const { session, lines } = play(project);
    session.tick(1 / 60);
    session.update({ ...project, files: [{ ...project.files![0]!, program: hello("two") }] });
    session.tick(1 / 60);
    expect(lines).toEqual(["one", "two"]);
  });

  test("a main scene runs in place of a file that isn't main", () => {
    const project = { ...app(b.program({ scripts: [] })), files: sandbox(hello("Hi")).files };
    const { session, lines } = play(project);
    session.tick(1 / 60);
    expect(session.fileId).toBe("");
    expect(lines).toEqual([]);
    const second = play({ ...project, main: "f1" });
    second.session.tick(1 / 60);
    expect(second.lines).toEqual(["Hi"]);
  });

  test("a file sees no nodes, only the scenes' names", () => {
    const project = { ...app(b.program({ scripts: [] })), files: sandbox(hello("Hi")).files };
    const file = fileNode(project.files![0]!);
    expect(sceneInfo(project, undefined, file)).toEqual({
      scenes: ["Main"],
      pages: ["Main"],
      nodes: {},
      buses: ["Master", "Music", "Effects"],
      assets: [],
      sounds: [],
      app: true,
    });
  });
});

describe("Camera2D smoothing", () => {
  const followed = (smoothing: PropValue) => {
    const root = createNode("Group2D", "Main");
    const player = createNode("Sprite", "Player");
    player.props.x = 240;
    player.props.y = 180;
    const camera = createNode("Camera2D", "Camera");
    camera.props.smoothing = smoothing;
    player.children = [camera];
    root.children = [player];
    const { session } = play(oneScene(root, "2d"));
    session.tick(1 / 60);
    return { session, player: session.idOf("Player")! };
  };

  test("the view catches up to the camera over time", () => {
    const { session, player } = followed(5);
    expect(session.view).toEqual({ x: 240, y: 180 });
    session.setProp(player, "x", 1240);
    session.tick(1 / 60);
    const first = session.view!.x;
    expect(first).toBeGreaterThan(240);
    expect(first).toBeLessThan(400);
    for (let i = 0; i < 300; i++) session.tick(1 / 60);
    expect(session.view).toEqual({ x: 1240, y: 180 });
  });

  test("without smoothing there's no view to follow", () => {
    const { session, player } = followed("");
    session.setProp(player, "x", 1240);
    session.tick(1 / 60);
    expect(session.view).toBeNull();
  });
});
