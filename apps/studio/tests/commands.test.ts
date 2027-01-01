import { beforeAll, afterAll, describe, expect, test, vi } from "vite-plus/test";
import { COMMANDS } from "../src/editor/shell/commands.ts";
import { searchCommands } from "../src/editor/shell/commandSearch.ts";
import { nodeSelection } from "../src/editor/scene/nodeSelection.ts";
import { locateNode } from "../src/project/model.ts";
import { sampleProject } from "../src/project/sample.ts";
import { editedScene, store } from "../src/project/store.ts";

beforeAll(() => vi.stubGlobal("matchMedia", () => ({ matches: false })));
afterAll(() => vi.unstubAllGlobals());

const command = (id: string) => COMMANDS.find((c) => c.id === id)!;
const found = (query: string) => searchCommands(COMMANDS, query).map((c) => c.id);

test("every command has its own id, and an icon or a group that goes without", () => {
  const ids = COMMANDS.map((c) => c.id);
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  const bare = COMMANDS.filter((c) => !c.icon).map((c) => c.group);
  expect([...new Set(bare)].toSorted()).toEqual(["Blocks", "Developer", "Theme"]);
});

describe("finding commands", () => {
  test("linking a repo is found by the words people use for it", () => {
    for (const query of ["link repo", "connect repo", "github repo", "choose repo", "create repo"])
      expect(found(query)).toContain("github.chooseRepo");
  });

  test("words match in any order, and titles come before groups and keywords", () => {
    expect(found("branch create")[0]).toBe("git.createBranch");
    expect(found("pu").slice(0, 2).toSorted()).toEqual(["git.pull", "git.push"]);
    expect(found("zzz")).toEqual([]);
  });

  test("one picked before comes first, if its title has the words", () => {
    expect(found("dark")[0]).toBe("blocks.dark");
    const again = (query: string, recent: string[]) =>
      searchCommands(COMMANDS, query, { recent }).map((c) => c.id);
    expect(again("dark", ["file.new", "theme.dark"])[0]).toBe("theme.dark");
    expect(again("dark", ["help.docs"])[0]).toBe("blocks.dark");
  });
});

test("node commands act on every picked node", () => {
  store.openWorkspace("command-test", sampleProject);
  const root = editedScene(store.state)!.root!.id;
  const ids = [store.addNode(root, "Timer")!, store.addNode(root, "Timer")!];
  store.select(ids[1]!);
  nodeSelection.set({ ids: new Set(ids), lead: ids[1]! });
  expect(command("node.delete").title).toBe("Delete 2 Nodes");
  expect(command("node.rename").when!()).toBe(false);
  command("node.duplicate").run();
  expect(nodeSelection.get().ids.size).toBe(2);
  expect([...nodeSelection.get().ids]).not.toEqual(ids);
  command("node.delete").run();
  expect(ids.every((id) => locateNode(store.state.project, id))).toBe(true);
});
