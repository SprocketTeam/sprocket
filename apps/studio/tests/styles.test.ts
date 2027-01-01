import { describe, expect, test } from "vite-plus/test";
import {
  createNode,
  styledProps,
  stylesOn,
  type Project,
  type SceneNode,
} from "../src/project/model.ts";
import { expandTree } from "../src/project/instances.ts";
import { migrateProject } from "../src/project/migrate.ts";
import { filesToProject, projectToFiles } from "../src/project/git/tree.ts";
import { store } from "../src/project/store.ts";
import {
  addStyleFile,
  attachStyle,
  prefabWithStyle,
  removeStyleFile,
  styledNodes,
  unstyledNodes,
} from "../src/project/styles.ts";
import { TEMPLATES } from "../src/project/templates.ts";
import { oneScene } from "./project.ts";

function setup() {
  const card = { ...createNode("Panel", "Card"), props: { background: "#fff" } };
  const ok = createNode("Button", "Ok");
  const root: SceneNode = { ...createNode("Container", "Main"), children: [card, ok] };
  let project: Project = oneScene(root);
  const [withButtons, buttons] = addStyleFile(project, {
    name: "Buttons",
    types: ["Button"],
    props: { color: "#111", borderRadius: 10 },
  });
  const [withRound, round] = addStyleFile(withButtons, {
    name: "Round",
    props: { borderRadius: 999, background: "#eee" },
  });
  project = withRound;
  return { project, card, ok, buttons, round };
}

describe("styles", () => {
  test("a style for a type styles every node of it, and goes in Styles", () => {
    const { project, ok, card, buttons } = setup();
    expect(stylesOn(project, ok)).toEqual([buttons]);
    expect(stylesOn(project, card)).toEqual([]);
    expect(project.folders?.find((f) => f.id === buttons.folder)?.name).toBe("Styles");
  });

  test("attached styles go over type styles, and the node's own props over both", () => {
    const { project, ok, round } = setup();
    const node = { ...attachStyle(ok, round.id), props: { ...ok.props, color: "red" } };
    expect(styledProps(project, node)).toMatchObject({ borderRadius: 999, color: "#111" });
    const root = expandTree(project, {
      ...project.scenes[0]!.root!,
      children: [node],
    }).root!;
    expect(root.children[0]!.props).toMatchObject({ borderRadius: 999, color: "red" });
  });

  test("a style only sets the props its node's type takes", () => {
    const { project, round } = setup();
    const sprite = attachStyle(createNode("Sprite", "S"), round.id);
    expect(styledProps(project, sprite)).toEqual({});
  });

  test("deleting a style takes it off every node", () => {
    const { project, ok, round } = setup();
    const root = project.scenes[0]!.root!;
    const attached: Project = {
      ...project,
      scenes: [{ ...project.scenes[0]!, root: { ...root, children: [attachStyle(ok, round.id)] } }],
    };
    expect(styledNodes(attached, round.id)).toHaveLength(1);
    const after = removeStyleFile(attached, round.id);
    expect(after.styles?.map((s) => s.name)).toEqual(["Buttons"]);
    expect(after.scenes[0]!.root!.children[0]!.styles).toBeUndefined();
  });

  test("opening a project leaves style props unset, so styles show", () => {
    const { project } = setup();
    const opened = migrateProject(project);
    const ok = opened.scenes[0]!.root!.children.find((n) => n.name === "Ok")!;
    expect("borderRadius" in ok.props).toBe(false);
    expect("text" in ok.props).toBe(true);
  });

  test("styles save to and open from a git tree", () => {
    const { project } = setup();
    const files = projectToFiles(project);
    expect(Object.keys(files)).toContain("files/Styles/Buttons.style.json");
    const back = filesToProject(files).project;
    expect(back.styles?.map((s) => s.name)).toEqual(["Buttons", "Round"]);
  });

  test("templates keep their styles in Styles", () => {
    for (const template of TEMPLATES) {
      const made = template.make();
      for (const style of made.styles ?? [])
        expect(made.folders?.find((f) => f.id === style.folder)?.name).toBe("Styles");
    }
  });
});

describe("the nodes a style is on", () => {
  test("lists those it's on and those it can go on, and undoes", () => {
    const { project, round } = setup();
    store.openWorkspace("style-nodes", () => ({ ...project, type: "app" }));
    const ids = (list: { node: SceneNode }[]) => list.map((u) => u.node.name);
    const on = () => ids(styledNodes(store.state.project, round.id));
    const free = () => ids(unstyledNodes(store.state.project, round.id));
    const was = on();
    const name = free()[0]!;
    const { node } = unstyledNodes(store.state.project, round.id)[0]!;
    const undo = () => {
      for (const entry of store.history.takeUndo() ?? [])
        if (entry.kind === "project") store.applyHistory(entry, "undo");
    };
    store.attachStyle(node.id, round.id);
    expect(on()).toContain(name);
    expect(free()).not.toContain(name);
    store.detachStyle(node.id, round.id);
    expect(on()).toEqual(was);
    undo();
    expect(on()).toContain(name);
    undo();
    expect(on()).toEqual(was);
  });

  test("a 2D node can't take one", () => {
    const project = oneScene(createNode("Group2D", "Main"), "2d");
    expect(unstyledNodes(project, "any")).toEqual([]);
  });

  test("a placed prefab's style is the prefab's", () => {
    const root = { ...createNode("Button", "Go"), styles: ["s"] };
    const prefab = { ...oneScene(root).scenes[0]!, id: "prefab" };
    const copy: SceneNode = { ...createNode("Button", "Copy"), styles: ["s"], instance: "prefab" };
    const project = { ...oneScene(copy), scenes: [...oneScene(copy).scenes, prefab] };
    expect(prefabWithStyle(project, copy, "s")?.id).toBe("prefab");
    expect(prefabWithStyle(project, copy, "other")).toBeUndefined();
    expect(prefabWithStyle(project, root, "s")).toBeUndefined();
  });
});
