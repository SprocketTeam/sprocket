import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { b } from "@sprocket/lang";
import * as git from "isomorphic-git";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { mergeLines, mergeProjects } from "../src/project/git/merge.ts";
import { changeGroups, withMoves } from "../src/project/git/moves.ts";
import { Repo, type GitFs } from "../src/project/git/repo.ts";
import {
  filesToProject,
  indexFiles,
  isProjectFile,
  projectToFiles,
} from "../src/project/git/tree.ts";
import { migrateProject } from "../src/project/migrate.ts";
import {
  allNodes,
  createNode,
  findNode,
  updateNode,
  type Asset,
  type Project,
  type Scene,
  type SceneNode,
  type ScriptFile,
} from "../src/project/model.ts";
import { TEMPLATES } from "../src/project/templates.ts";

let dir: string;
let repo: Repo;
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sprocket-merge-"));
  repo = new Repo(git, fs as unknown as GitFs, dir, isProjectFile, mergeProjects);
  await repo.init();
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const group = (name: string, ...children: SceneNode[]): SceneNode => ({
  ...createNode("Group2D", name),
  id: `id-${name}`,
  children,
});
const scene = (name: string, root: SceneNode, id = `scene-${name}`): Scene => ({
  id,
  name,
  root,
  settings: {},
});
const script = (id: string, name: string, texts: Record<string, string>): ScriptFile => ({
  id,
  name,
  program: b.program({
    scripts: Object.entries(texts).map(([at, text]) => ({
      id: at,
      event: { kind: "start" as const },
      body: [
        {
          kind: "print" as const,
          id: `${at}-print`,
          value: { kind: "text", id: `${at}-text`, value: text },
        },
      ],
    })) as never,
  }),
});

const start = (): Project =>
  migrateProject({
    name: "Hop",
    type: "game",
    settings: {},
    folders: [{ id: "scripts", name: "Scripts" }],
    files: [{ ...script("s1", "Player", { a: "one", b: "two" }), folder: "scripts" }],
    scenes: [
      scene(
        "Main",
        group(
          "Main",
          { ...group("Player"), scripts: ["s1"] },
          group("Enemy"),
          group("HUD", group("Score")),
        ),
      ),
    ],
  } as Project);

type Change = (project: Project) => Project;
const inMain =
  (change: (root: SceneNode) => SceneNode): Change =>
  (p) => ({ ...p, scenes: p.scenes.map((s, i) => (i ? s : { ...s, root: change(s.root!) })) });
const setProps = (name: string, props: SceneNode["props"]) =>
  inMain((root) =>
    updateNode(root, `id-${name}`, (n) => ({ ...n, props: { ...n.props, ...props } })),
  );
const rename = (from: string, to: string) =>
  inMain((root) => updateNode(root, `id-${from}`, (n) => ({ ...n, name: to })));
const add = (to: string, ...nodes: SceneNode[]) =>
  inMain((root) =>
    updateNode(root, `id-${to}`, (n) => ({ ...n, children: [...n.children, ...nodes] })),
  );
const drop = (name: string) =>
  inMain(function without(node): SceneNode {
    return {
      ...node,
      children: node.children.filter((c) => c.name !== name).map(without),
    };
  });
const move =
  (name: string, to: string): Change =>
  (p) =>
    add(to, findNode(p.scenes[0]!.root, `id-${name}`)!)(drop(name)(p));

// Written as the studio does: from the project, with the commit's and the working tree's keys.
async function save(project: Project, assets = {}) {
  const head = (await repo.hasCommits()) ? await repo.treeAt("HEAD") : {};
  const working = await repo.readTree();
  await repo.writeTree(
    projectToFiles(project, assets, indexFiles(head), indexFiles(working)),
    Object.fromEntries(Object.entries(working).filter(([p]) => isProjectFile(p))),
  );
}
const open = async () => filesToProject(await repo.readTree());

/** Two people change the same commit; the second one's branch is merged into the first's. */
async function mergeOf(ours: Change, theirs: Change, from = start()) {
  await save(from);
  await repo.commit("Start");
  await repo.createBranch("theirs");
  await save(theirs((await open()).project));
  if ((await repo.status()).length) await repo.commit("Theirs");
  await repo.checkout("main");
  await save(ours((await open()).project));
  if ((await repo.status()).length) await repo.commit("Ours");
  await repo.merge("theirs");
  const { project } = await open();
  await save(project);
  expect(await repo.status()).toEqual([]);
  return project;
}
const main = (p: Project) => p.scenes[0]!.root!;
const nodeOf = (p: Project, name: string) => allNodes(main(p)).find((n) => n.name === name)!;
const childrenOf = (p: Project, name: string) => nodeOf(p, name).children.map((n) => n.name);

describe("two branches of a project", () => {
  test("edit different nodes in one scene", async () => {
    const merged = await mergeOf(setProps("Player", { x: 50 }), setProps("Enemy", { x: 70 }));
    expect([nodeOf(merged, "Player").props.x, nodeOf(merged, "Enemy").props.x]).toEqual([50, 70]);
    expect((await repo.log())[0]!.parents).toHaveLength(2);
  });

  test("edit different props of one node", async () => {
    const merged = await mergeOf(setProps("Player", { x: 50 }), setProps("Player", { y: 70 }));
    expect(nodeOf(merged, "Player").props).toMatchObject({ x: 50, y: 70 });
  });

  test("both add a node, in the same place", async () => {
    const merged = await mergeOf(add("Main", group("Coin")), add("Main", group("Key")));
    expect(childrenOf(merged, "Main")).toEqual(["Player", "Enemy", "HUD", "Coin", "Key"]);
  });

  test("both add a node with one name", async () => {
    const merged = await mergeOf(
      add("Main", { ...group("Coin"), id: "ours" }),
      add("Main", { ...group("Coin"), id: "theirs" }),
    );
    expect(childrenOf(merged, "Main").slice(-2)).toEqual(["Coin", "Coin2"]);
  });

  test("one moves a node and one edits it", async () => {
    const merged = await mergeOf(move("Enemy", "HUD"), setProps("Enemy", { x: 9 }));
    expect(childrenOf(merged, "Main")).toEqual(["Player", "HUD"]);
    expect(childrenOf(merged, "HUD")).toEqual(["Score", "Enemy"]);
    expect(nodeOf(merged, "Enemy").props.x).toBe(9);
  });

  test("one renames a node and one edits it", async () => {
    for (const [ours, theirs] of [
      [rename("Player", "Hero"), setProps("Player", { x: 9 })],
      [setProps("Player", { x: 9 }), rename("Player", "Hero")],
    ] as const) {
      fs.rmSync(dir, { recursive: true, force: true });
      await repo.init();
      const merged = await mergeOf(ours, theirs);
      expect(childrenOf(merged, "Main")).toEqual(["Hero", "Enemy", "HUD"]);
      expect(nodeOf(merged, "Hero").props.x).toBe(9);
      expect(Object.keys(await repo.readTree())).not.toContain("scenes/Main/Player.node.json");
    }
  });

  test("one renames the scene and one adds to it", async () => {
    const renamed: Change = (p) => ({ ...p, scenes: [{ ...p.scenes[0]!, name: "Home" }] });
    const merged = await mergeOf(renamed, add("Main", group("Coin")));
    expect(merged.scenes.map((s) => s.name)).toEqual(["Home"]);
    expect(childrenOf(merged, "Main")).toContain("Coin");
    const paths = Object.keys(await repo.readTree()).filter((p) => p.startsWith("scenes/"));
    expect(paths.every((p) => p.startsWith("scenes/Home/"))).toBe(true);
  });

  test("both add a scene, with one name", async () => {
    const level =
      (id: string): Change =>
      (p) => ({ ...p, scenes: [...p.scenes, scene("Level", { ...group(id) }, id)] });
    const merged = await mergeOf(level("ours"), level("theirs"));
    expect(merged.scenes.map((s) => [s.name, s.root!.name])).toEqual([
      ["Main", "Main"],
      ["Level", "ours"],
      ["Level2", "theirs"],
    ]);
  });

  test("both add a script, a picture, and a folder", async () => {
    const more =
      (id: string): Change =>
      (p) => ({
        ...p,
        folders: [...p.folders!, { id: `folder-${id}`, name: "Art" }],
        files: [...p.files!, script(id, id, {})],
        assets: [
          {
            id: `cat-${id}`,
            name: "cat.png",
            type: "image/png",
            size: 0,
            folder: `folder-${id}`,
          } as Asset,
        ],
      });
    const merged = await mergeOf(more("Bat"), more("Rat"));
    expect(merged.files!.map((f) => f.name)).toEqual(["Player", "Bat", "Rat"]);
    expect(merged.assets!.map((a) => a.name)).toEqual(["cat.png", "cat 2.png"]);
    expect(merged.folders!.map((f) => f.name)).toEqual(["Scripts", "Art"]);
    expect(new Set(merged.assets!.map((a) => a.folder)).size).toBe(1);
  });

  test("change different blocks of one script, and drag blocks around", async () => {
    const say =
      (at: string, text: string, x: number): Change =>
      (p) => {
        const file = structuredClone(p.files![0]!) as ScriptFile;
        const stmt = file.program.scripts.find((s) => s.id === at)!.body[0] as unknown as {
          value: { value: string };
        };
        stmt.value.value = text;
        file.layout = { a: { x, y: 0 } } as never;
        return { ...p, files: [file] };
      };
    const merged = await mergeOf(say("a", "ours", 1), say("b", "theirs", 2));
    const text = JSON.stringify(merged.files![0]!.program);
    expect(text).toContain('"ours"');
    expect(text).toContain('"theirs"');
    expect(merged.files![0]!.layout).toEqual({ a: { x: 1, y: 0 } });
  });

  test("one deletes a group and one adds to it: the new node stays", async () => {
    const merged = await mergeOf(drop("HUD"), add("HUD", group("Lives")));
    expect(childrenOf(merged, "Main")).toEqual(["Player", "Enemy", "Lives"]);
  });

  test("put two nodes inside each other: both stay", async () => {
    const merged = await mergeOf(move("Player", "Enemy"), move("Enemy", "Player"));
    expect(
      allNodes(main(merged))
        .map((n) => n.name)
        .sort(),
    ).toEqual(["Enemy", "HUD", "Main", "Player", "Score"]);
  });

  test("both sort the nodes", async () => {
    const last = (name: string) => move(name, "Main");
    const merged = await mergeOf(last("Player"), last("Enemy"));
    expect(childrenOf(merged, "Main").sort()).toEqual(["Enemy", "HUD", "Player"]);
  });

  test("what doesn't fit together stops the merge, by name, and changes nothing", async () => {
    await expect(
      mergeOf(setProps("Player", { x: 1 }), setProps("Player", { x: 2 })),
    ).rejects.toThrow(
      "Both branches changed Player in Main. Undo one side's change, commit, and merge again.",
    );
    expect(await repo.status()).toEqual([]);
    expect(nodeOf((await open()).project, "Player").props.x).toBe(1);
    expect((await repo.log()).map((c) => c.message)).toEqual(["Ours", "Start"]);
  });

  test("a deleted node that the other branch edited stops the merge", async () => {
    await expect(mergeOf(drop("Enemy"), setProps("Enemy", { x: 2 }))).rejects.toThrow(
      "Both branches changed Enemy in Main.",
    );
  });

  test("a deleted scene that the other branch added to stops the merge", async () => {
    await expect(
      mergeOf((p) => ({ ...p, scenes: [] }), add("Main", group("Coin"))),
    ).rejects.toThrow("Both branches changed Main.");
  });

  test("a README from GitHub merges by lines", async () => {
    const readme = path.join(dir, "README.md");
    fs.writeFileSync(readme, "a\nb\nc\nd\n");
    await save(start());
    await repo.commit("Start");
    await repo.createBranch("theirs");
    fs.writeFileSync(readme, "a\nb\nc\nD!\n");
    await repo.commit("Theirs");
    await repo.checkout("main");
    fs.writeFileSync(readme, "A long one!\nb\nc\nd\n");
    await repo.commit("Ours");
    await repo.merge("theirs");
    expect(fs.readFileSync(readme, "utf8")).toBe("A long one!\nb\nc\nD!\n");
  });

  test.each(TEMPLATES.map((t) => [t.id, t] as const))(
    "%s merges two edits",
    async (_, template) => {
      const from = migrateProject(template.make());
      if (!from.scenes[0]?.root) return;
      const named =
        (name: string): Change =>
        (p) => ({
          ...p,
          scenes: p.scenes.map((s, i) =>
            i ? s : { ...s, root: { ...s.root!, children: [...s.root!.children, group(name)] } },
          ),
        });
      const merged = await mergeOf(named("Mine1"), named("Yours1"), from);
      const both = named("Yours1")(named("Mine1")(from));
      expect(merged.scenes.map((s) => allNodes(s.root).length)).toEqual(
        both.scenes.map((s) => allNodes(s.root).length),
      );
      expect(merged.files).toEqual(from.files);
    },
    // Platformer's merge writes hundreds of real files, which is slow while the whole suite runs.
    20_000,
  );
});

test("lines merge like git's", () => {
  expect(mergeLines("a\nb\nc", "x\nb\nc", "a\nb\ny")).toBe("x\nb\ny");
  expect(mergeLines("a\nb", "a\nb\nc", "a\nb")).toBe("a\nb\nc");
  expect(mergeLines("a\nb\nc", "a\nc", "a\nb\nc")).toBe("a\nc");
  expect(mergeLines("a", "b", "b")).toBe("b");
  expect(mergeLines("a", "b", "c")).toBeUndefined();
});

describe("rows in Source Control", () => {
  const rowsOf = async (change: Change) => {
    await save(start());
    await repo.commit("Start");
    const before = indexFiles(await repo.readTree());
    await save(change((await open()).project));
    const changes = withMoves(await repo.status(), before, indexFiles(await repo.readTree()));
    return changeGroups(changes).flatMap(({ scene: name, rows }) =>
      rows.map((r) => [name ?? "", r.kind, r.label.name, r.paths.length]),
    );
  };

  test("a changed node is under its scene", async () => {
    expect(await rowsOf(setProps("Player", { x: 3 }))).toEqual([["Main", "modified", "Player", 1]]);
  });
  test("a renamed node is one row", async () => {
    expect(await rowsOf(rename("Player", "Hero"))).toEqual([["Main", "renamed", "Hero", 2]]);
  });
  test("a renamed scene is one row, with every node's file", async () => {
    const rows = await rowsOf((p) => ({ ...p, scenes: [{ ...p.scenes[0]!, name: "Home" }] }));
    expect(rows).toEqual([["Home", "renamed", "Home", 12]]);
  });
  test("a renamed folder is one row, with what's in it", async () => {
    const rows = await rowsOf((p) => ({ ...p, folders: [{ id: "scripts", name: "Code" }] }));
    expect(rows).toEqual([["", "renamed", "Code", 4]]);
  });
  test("a new scene is one row", async () => {
    const rows = await rowsOf((p) => ({
      ...p,
      scenes: [...p.scenes, scene("Two", group("Root", group("X")))],
    }));
    expect(rows).toEqual([["Two", "added", "Two", 3]]);
  });
});
