import { expect, test } from "vite-plus/test";
import { projectItems, ranked, searchName } from "../src/editor/shell/projectSearch.ts";
import { searchCommands } from "../src/editor/shell/commandSearch.ts";
import { sampleProject } from "../src/project/sample.ts";

const project = sampleProject();
const items = projectItems(project);
const find = (query: string) =>
  ranked(items, query, (item) => searchName(item, query)).map(({ item }) => item);

test("scenes, scripts, and nodes are found by name, once each", () => {
  expect(new Set(items.map((i) => `${i.kind}:${i.id}`)).size).toBe(items.length);
  const scene = project.scenes[0]!;
  expect(find(scene.name).some((i) => i.kind === "scene" && i.id === scene.id)).toBe(true);
  const child = scene.root!.children[0]!;
  expect(find(child.name).some((i) => i.kind === "node" && i.id === child.id)).toBe(true);
});

test("the whole name comes first, then the start, then inside", () => {
  const names = ["PauseMenu", "Main Menu", "Menu Music", "Menu", "Hills"];
  expect(ranked(names, "menu", (n) => n).map(({ item }) => item)).toEqual([
    "Menu",
    "Menu Music",
    "Main Menu",
    "PauseMenu",
  ]);
});

test("words match in any order, and letters far apart don't", () => {
  expect(ranked(["Slime Walk 1.svg"], "walk slime", (n) => n)).toHaveLength(1);
  expect(ranked(["Open Notifications"], "ofs", (n) => n)).toHaveLength(0);
});

test("initials find a command before letters inside a word do", () => {
  const command = (title: string) => ({ id: title, title, group: "File" as const });
  const titles = searchCommands(["Project Info", "New Folder"].map(command), "nf");
  expect(titles.map((c) => c.title)).toEqual(["New Folder", "Project Info"]);
});
