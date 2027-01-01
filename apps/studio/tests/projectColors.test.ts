import { expect, test } from "vite-plus/test";
import { projectColors } from "../src/project/projectColors.ts";
import { sampleProject } from "../src/project/sample.ts";

test("lists each color once, the most used first, and skips text that isn't one", () => {
  const project = sampleProject();
  const root = project.scenes[0]!.root!;
  const node = (id: string, props: object) => ({ ...root, id, props, children: [] }) as typeof root;
  root.props = {};
  root.children = [
    node("a", { color: "#ff0000", text: "#1 fan" }),
    node("b", { color: "rgb(0, 0, 255)", fill: "#00F" }),
    node("c", { colors: ["#0000ff", "none"], text: "red" }),
  ];
  expect(projectColors({ ...project, scenes: [project.scenes[0]!], styles: [] })).toEqual([
    "#0000ff",
    "#ff0000",
  ]);
});
