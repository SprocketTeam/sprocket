import { b } from "@sprocket/lang";
import { strToU8, zipSync } from "fflate";
import { expect, test } from "vite-plus/test";
import { sharedTextProblem } from "../src/cloud/sharedText.ts";
import { toFile } from "../src/project/files.ts";
import { createNode, type Project } from "../src/project/model.ts";
import { TEMPLATES } from "../src/project/templates.ts";
import { lessons, solutionOf, starterOf } from "./lessons.ts";
import { attach, oneScene } from "./project.ts";

const problemIn = (project: Project) =>
  sharedTextProblem(toFile(project).slice().buffer as ArrayBuffer);
const label = (text: string, name = "Sign") => {
  const node = createNode("Label", name);
  node.props.text = text;
  return oneScene({ ...createNode("Container", "Main"), children: [node] });
};
const script = (text: string) => {
  const root = createNode("Container", "Main");
  attach(root, {
    id: "s",
    name: "Talk",
    program: b.program({ scripts: [b.onStart([b.do(b.call("print", b.text(text)))])] }),
  });
  return oneScene(root);
};

test("templates and lessons have nothing to refuse", () => {
  for (const template of TEMPLATES)
    expect(problemIn(template.make()), template.name).toBeUndefined();
  for (const lesson of lessons())
    for (const project of [starterOf(lesson), solutionOf(lesson)])
      if (project) expect(problemIn(project), lesson.id).toBeUndefined();
});

test("a rude word on screen, in a script, or in a name says where it is", () => {
  const rude = label("What the fuck");
  const { id } = rude.scenes[0]!.root!.children[0]!;
  expect(problemIn(rude)).toEqual({ name: "Sign", id });
  expect(problemIn(script("oh sh1t"))).toEqual({ name: "Talk.ts", id: "s" });
  expect(problemIn(label("Hi", "ShitSign"))?.id).toBeDefined();
  expect(problemIn({ ...label("Hi"), name: "Fuck Simulator" })).toEqual({
    name: "Project Settings",
  });
});

test("names, colors, IDs, and links aren't read as something else", () => {
  for (const text of [
    "playersHit",
    "players.hit",
    "#a55",
    "Assets",
    "https://example.com/classic",
    "Scunthorpe",
  ])
    expect(problemIn(label(text)), text).toBeUndefined();
  const id = "5417a55a-4a55-4a55-8a55-5417a55a5417";
  expect(problemIn({ ...label("Hi"), id } as Project)).toBeUndefined();
});

test("a list kept as text is read too, and a broken file isn't a problem", () => {
  const file = (text: string) => zipSync({ "x.node.json": strToU8(text) }).slice().buffer;
  const kept = JSON.stringify({ props: { "audio.sounds": [JSON.stringify({ name: "fuck" })] } });
  expect(sharedTextProblem(file(kept) as ArrayBuffer)).toEqual({ name: "x" });
  expect(sharedTextProblem(file("{") as ArrayBuffer)).toBeUndefined();
  expect(sharedTextProblem(new ArrayBuffer(4))).toBeUndefined();
});
