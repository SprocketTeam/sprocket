import { b } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { diffLines, fileChanges } from "../src/project/changes.ts";
import { createNode, updateNode, type Project } from "../src/project/model.ts";
import { oneScene, rootOf, withRoot, attach } from "./project.ts";

function withLabel(): Project {
  const app = createNode("Container", "App");
  attach(app, { id: crypto.randomUUID(), name: "App", program: b.program({}) });
  app.children.push(createNode("Label", "Title"));
  return oneScene(app);
}

const edit = (project: Project, id: string, update: Parameters<typeof updateNode>[2]) =>
  withRoot(project, updateNode(rootOf(project), id, update));

describe("fileChanges", () => {
  test("everything is added before the first commit", () => {
    const paths = fileChanges(undefined, withLabel()).map((c) => `${c.status} ${c.path}`);
    expect(paths).toEqual(["added App.ts", "added Main/App.node", "added Main/App/Title.node"]);
  });

  test("a property change touches only the node's file", () => {
    const before = withLabel();
    const label = rootOf(before).children[0]!;
    const after = edit(before, label.id, (n) => ({ ...n, props: { ...n.props, text: "Hi" } }));
    expect(fileChanges(before, after).map((c) => `${c.status} ${c.path}`)).toEqual([
      "modified Main/App/Title.node",
    ]);
  });

  test("a script change touches only the script's file", () => {
    const before = withLabel();
    const after = {
      ...before,
      files: before.files!.map((s) => ({
        ...s,
        program: b.program({ scripts: [b.onStart([b.do(b.call("print", b.text("hi")))])] }),
      })),
    };
    expect(fileChanges(before, after).map((c) => `${c.status} ${c.path}`)).toEqual([
      "modified App.ts",
    ]);
  });

  test("each of a node's scripts is its own file", () => {
    const before = withLabel();
    const label = rootOf(before).children[0]!;
    const after = withRoot(
      before,
      updateNode(rootOf(before), label.id, (n) =>
        attach(
          { ...n },
          { id: "a", name: "Title", program: b.program({}) },
          { id: "b", name: "Title2", program: b.program({}) },
        ),
      ),
    );
    expect(fileChanges(before, after).map((c) => `${c.status} ${c.path}`)).toEqual([
      "added Title.ts",
      "added Title2.ts",
    ]);
  });

  test("renaming a node renames its files", () => {
    const before = withLabel();
    const label = rootOf(before).children[0]!;
    const after = edit(before, label.id, (n) => ({ ...n, name: "Heading" }));
    const [change] = fileChanges(before, after);
    expect(change).toMatchObject({
      status: "renamed",
      path: "Main/App/Heading.node",
      oldPath: "Main/App/Title.node",
    });
  });
});

test("diffLines marks added and removed lines", () => {
  expect(diffLines("a\nb\nc\n", "a\nc\nd\n").map((l) => `${l.kind[0]}${l.text}`)).toEqual([
    "sa",
    "rb",
    "sc",
    "ad",
  ]);
});
