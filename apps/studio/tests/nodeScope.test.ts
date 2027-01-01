import { b, check, parseTypeScript, printTypeScript } from "@sprocket/lang";
import { expect, test } from "vite-plus/test";
import { sceneInfo, type Project, type SceneNode } from "../src/project/model.ts";
import { node, projectOf, scene } from "../src/project/templateKit.ts";

const button = node("Button", "Send");
const deep = node("Button", "Deep");
const card = node("Container", "Card", {}, [node("Container", "Row", {}, [deep])]);
const form = node("Container", "Form", {}, [button, node("Label", "Status")]);

const project = (deepNode: SceneNode = deep): Project => {
  const root = node("Container", "Page", {}, [
    form,
    { ...card, children: [{ ...card.children[0]!, children: [deepNode] }] },
  ]);
  return projectOf("app", {}, { scenes: [scene("Home", root)] });
};
const infoFor = (self?: SceneNode, p = project()) => {
  const at = p.scenes[0]!;
  return sceneInfo(p, at, self === undefined ? undefined : self.name === "Page" ? at.root! : self);
};
const names = (self?: SceneNode, p?: Project) => Object.keys(infoFor(self, p).nodes);

test("a script sees its node, what's beside it, and what's beside the nodes it's in", () => {
  expect(names(button)).toEqual(["Send", "Status", "Form", "Card", "Page"]);
  expect(infoFor(button).hidden).toEqual({ Row: "Card", Deep: "Row" });
});

test("a parent sees everything inside it", () => {
  expect(names(node("Container", "Page")).sort()).toEqual(
    ["Card", "Deep", "Form", "Page", "Row", "Send", "Status"].sort(),
  );
});

test("a public node is seen from anywhere in its scene", () => {
  const info = infoFor(button, project({ ...deep, public: true }));
  expect(info.nodes.Deep).toBeDefined();
  expect(info.hidden).toEqual({ Row: "Card" });
});

test("using a private node says how to make it public, and the code still reads", () => {
  const info = infoFor(button);
  const program = b.program({
    scripts: [b.on("Deep", "pressed", {}, [b.setProp("Deep", "text", b.text("Hi"))])],
  });
  const { diagnostics } = check(program, info);
  expect(diagnostics.map((d) => d.privateNode)).toEqual(["Deep", "Deep"]);
  const problems = diagnostics.map((d) => d.message);
  expect(problems).toHaveLength(2);
  expect(problems[0]).toBe(
    "`Deep` is private to `Row`. To use it here, right-click `Deep` in the Scene tree and pick Make Public.",
  );
  const code = printTypeScript(program, new Set(), info).code;
  expect(code).toContain('import { Deep } from "./scene"');
  expect(parseTypeScript(code, { scene: info }).problem).toBeUndefined();
});
