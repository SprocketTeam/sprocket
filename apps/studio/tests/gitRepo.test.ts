import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as git from "isomorphic-git";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { Repo, type GitFs } from "../src/project/git/repo.ts";

let dir: string;
let repo: Repo;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sprocket-git-"));
  repo = new Repo(git, fs as unknown as GitFs, dir);
  await repo.init();
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const base = { "sprocket.json": "{}\n", "scenes/Main/scene.json": '{ "a": 1 }\n' };

describe("repo", () => {
  test("commits everything when nothing is staged, then is clean", async () => {
    await repo.writeTree(base);
    expect((await repo.status()).map((c) => [c.path, c.kind, c.staged])).toEqual([
      ["scenes/Main/scene.json", "added", false],
      ["sprocket.json", "added", false],
    ]);
    await repo.commit("First");
    expect(await repo.status()).toEqual([]);
    expect((await repo.log()).map((c) => c.message)).toEqual(["First"]);
  });

  test("a packed repo opens somewhere else with its commits, and nothing outside it", async () => {
    await repo.writeTree(base);
    await repo.commit("First");
    const files = await repo.pack();
    expect(Object.keys(files).every((p) => p.startsWith(".git/"))).toBe(true);
    const other = new Repo(git, fs as unknown as GitFs, path.join(dir, "all", "other"));
    await other.init();
    await other.unpack({
      ...files,
      ".git/../../out.txt": new Uint8Array(1),
      "in.txt": new Uint8Array(1),
    });
    expect(fs.readdirSync(path.join(dir, "all"))).toEqual(["other"]);
    expect(fs.readdirSync(path.join(dir, "all", "other"))).toEqual([".git"]);
    await other.writeTree(base);
    expect((await other.log()).map((c) => c.message)).toEqual(["First"]);
    expect(await other.status()).toEqual([]);
  });

  test("removing a repo leaves the ones beside it", async () => {
    const inside = (name: string) =>
      new Repo(git, fs as unknown as GitFs, path.join(dir, "all", name));
    const [gone, kept] = [inside("gone"), inside("kept")];
    for (const each of [gone, kept]) {
      await each.init();
      await each.writeTree(base);
      await each.commit("First");
    }
    await gone.remove();
    expect(fs.readdirSync(path.join(dir, "all"))).toEqual(["kept"]);
    expect((await kept.log()).map((c) => c.message)).toEqual(["First"]);
    await gone.remove();
    expect(await kept.status()).toEqual([]);
  });

  test("a repo with no folder of its own removes nothing", async () => {
    // A stand-in, never the real file system.
    const calls: string[] = [];
    const fake = { promises: new Proxy({}, { get: (_, name) => () => calls.push(String(name)) }) };
    await new Repo(git, fake as unknown as GitFs, "/").remove();
    expect(calls).toEqual([]);
  });

  test("commits only what's staged", async () => {
    await repo.writeTree(base);
    await repo.commit("First");
    await repo.writeTree({ ...base, "sprocket.json": '{ "b": 2 }\n', "new.json": "1\n" });
    await repo.stage(["new.json"]);
    await repo.commit("Add new");
    expect(await repo.status()).toEqual([
      { path: "sprocket.json", kind: "modified", staged: false, unstaged: true },
    ]);
  });

  test("sees deletions and discards them", async () => {
    await repo.writeTree(base);
    await repo.commit("First");
    await repo.writeTree({ "sprocket.json": "{}\n" });
    expect(await repo.status()).toEqual([
      { path: "scenes/Main/scene.json", kind: "deleted", staged: false, unstaged: true },
    ]);
    const files = await repo.discard(["scenes/Main/scene.json"]);
    expect(files).toEqual(base);
  });

  test("branches, switches and fast-forward merges", async () => {
    await repo.writeTree(base);
    await repo.commit("First");
    await repo.createBranch("idea");
    await repo.writeTree({ ...base, "idea.json": "1\n" });
    await repo.commit("Try an idea");
    expect(await repo.checkout("main")).toEqual(base);
    expect(await repo.merge("idea")).toEqual({ alreadyMerged: false, fastForward: true });
    expect(await repo.readTree()).toEqual({ ...base, "idea.json": "1\n" });
    expect(await repo.currentBranch()).toBe("main");
  });

  test("merges different files from two branches, refuses a conflict", async () => {
    await repo.writeTree(base);
    await repo.commit("First");
    await repo.createBranch("left");
    await repo.writeTree({ ...base, "left.json": "1\n" });
    await repo.commit("Left");
    await repo.checkout("main");
    await repo.writeTree({ ...base, "right.json": "1\n" });
    await repo.commit("Right");
    await repo.merge("left");
    expect(Object.keys(await repo.readTree()).sort()).toEqual([
      "left.json",
      "right.json",
      "scenes/Main/scene.json",
      "sprocket.json",
    ]);

    await repo.createBranch("other");
    await repo.writeTree({ ...(await repo.readTree()), "sprocket.json": '{ "x": 1 }\n' });
    await repo.commit("Other");
    await repo.checkout("main");
    await repo.writeTree({ ...(await repo.readTree()), "sprocket.json": '{ "x": 2 }\n' });
    await repo.commit("Main");
    await expect(repo.merge("other")).rejects.toThrow(/Both branches changed sprocket.json/);
  });

  test("stashes and brings back changes, new files too", async () => {
    await repo.writeTree(base);
    await repo.commit("First");
    const changed = { ...base, "sprocket.json": '{ "c": 3 }\n', "extra.json": "1\n" };
    await repo.writeTree(changed);
    expect(await repo.stashPush()).toEqual(base);
    expect(await repo.stashes()).toHaveLength(1);
    expect(await repo.stashPop()).toEqual(changed);
  });

  test("lists changed files between commits", async () => {
    await repo.writeTree(base);
    const first = await repo.commit("First");
    await repo.writeTree({ "sprocket.json": '{ "d": 4 }\n', "b.json": "1\n" });
    const second = await repo.commit("Second");
    expect((await repo.changesBetween(first, second!)).map((c) => [c.path, c.kind])).toEqual([
      ["b.json", "added"],
      ["scenes/Main/scene.json", "deleted"],
      ["sprocket.json", "modified"],
    ]);
  });
});
