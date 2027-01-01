import { b, SELF } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { findFolder } from "../src/project/folders.ts";
import {
  attachedTo,
  createNode,
  findFile,
  findScript,
  type Project,
} from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { store } from "../src/project/store.ts";
import { oneScene, rootOf } from "./project.ts";

// Two Labels share Show.ts, which shows its public `word`; each Label sets its own.
function shared(): Project {
  const word = b.let("word", b.text("?"));
  word.public = true;
  const root = createNode("Container", "Main");
  const a = { ...createNode("Label", "A"), scripts: ["show"], fields: { show: { word: "one" } } };
  const c = { ...createNode("Label", "B"), scripts: ["show"], fields: { show: { word: "two" } } };
  root.children = [a, c];
  return {
    ...oneScene(root),
    files: [
      {
        id: "show",
        name: "Show",
        extends: "Label",
        program: b.program({
          globals: [word],
          scripts: [b.onStart([b.setProp(SELF, "text", b.v("word"))])],
        }),
      },
    ],
  };
}

let workspaces = 0;
const open = (make: () => Project) => store.openWorkspace(`script-files-${++workspaces}`, make);

describe("one script file on several nodes", () => {
  test("runs on each, with self the node it's on and that node's own values", () => {
    const session = new AppSession(shared(), { print: () => {}, error: () => {}, info: () => {} });
    session.run();
    session.tick(1 / 60);
    expect(session.prop(session.idOf("A")!, "text")).toBe("one");
    expect(session.prop(session.idOf("B")!, "text")).toBe("two");
  });

  test("is found where it's first attached", () => {
    const project = shared();
    expect(attachedTo(project, "show").map((a) => a.node.name)).toEqual(["A", "B"]);
    expect(findScript(project, "show")?.node.name).toBe("A");
  });
});

describe("attaching", () => {
  test("a new script is named after its node, in Scripts, and unique", () => {
    open(shared);
    const [a] = rootOf(store.state.project).children;
    const first = store.addScript(a!.id)!;
    const file = findFile(store.state.project, first)!;
    expect(file).toMatchObject({ name: "A", extends: "Label" });
    expect(findFolder(store.state.project, file.folder)?.name).toBe("Scripts");
    const second = store.addScript(a!.id)!;
    expect(findFile(store.state.project, second)?.name).toBe("A2");
  });

  test("removing keeps the file; attaching only fits its type", () => {
    open(shared);
    const [a] = rootOf(store.state.project).children;
    store.detachScript(a!.id, "show");
    expect(rootOf(store.state.project).children[0]!.scripts).toBeUndefined();
    expect(rootOf(store.state.project).children[0]!.fields).toBeUndefined();
    expect(findFile(store.state.project, "show")).toBeDefined();
    store.attachScript(rootOf(store.state.project).id, "show");
    expect(rootOf(store.state.project).scripts).toBeUndefined();
    store.attachScript(a!.id, "show");
    expect(rootOf(store.state.project).children[0]!.scripts).toEqual(["show"]);
  });

  test("deleting the file takes it off every node", () => {
    open(shared);
    store.deleteScript("show");
    expect(rootOf(store.state.project).children.map((n) => n.scripts)).toEqual([
      undefined,
      undefined,
    ]);
  });
});

describe("blocks or code", () => {
  test("a new script is what the setting says, or what's asked for", () => {
    open(shared);
    const [a] = rootOf(store.state.project).children;
    expect(findFile(store.state.project, store.addFile()!)?.code).toBeUndefined();
    const code = store.addScript(a!.id, "code")!;
    expect(findFile(store.state.project, code)?.code).toBe(true);
  });

  test("converts both ways, but not code that doesn't read as blocks", () => {
    open(shared);
    store.convertScript("show", "code");
    expect(findFile(store.state.project, "show")?.code).toBe(true);
    store.setDraft("show", { text: "let word = ;", base: "" });
    expect(store.blocksProblem("show")).toMatch(/^Line 1 doesn't read as blocks yet/);
    store.convertScript("show", "blocks");
    expect(findFile(store.state.project, "show")?.code).toBe(true);
    store.setDraft("show", undefined);
    store.convertScript("show", "blocks");
    expect(findFile(store.state.project, "show")?.code).toBeUndefined();
  });
});
