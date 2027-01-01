import type * as Git from "isomorphic-git";
import { parseRepo, repoUrl } from "../../github/names.ts";
import { mergePaths, type MergeTrees } from "./merge.ts";
import { isBinaryPath, type TreeFiles } from "./tree.ts";

export type GitApi = typeof Git;
type HttpClient = Git.HttpClient;

/** The promise half of a Node-style fs, which isomorphic-git and lightning-fs share. */
export interface GitFs {
  promises: {
    readFile(path: string, options?: { encoding?: "utf8" } | "utf8"): Promise<Uint8Array | string>;
    writeFile(path: string, data: Uint8Array | string, options?: unknown): Promise<void>;
    unlink(path: string): Promise<void>;
    readdir(path: string): Promise<string[]>;
    mkdir(path: string, options?: unknown): Promise<void>;
    rmdir(path: string): Promise<void>;
    stat(path: string): Promise<{ isDirectory(): boolean }>;
    lstat(path: string): Promise<unknown>;
    readlink?(path: string): Promise<string>;
    symlink?(target: string, path: string): Promise<void>;
  };
}

export type ChangeKind = "added" | "modified" | "deleted";

export interface GitChange {
  path: string;
  kind: ChangeKind;
  staged: boolean;
  unstaged: boolean;
  /** For an added file: the deleted one it was, renamed or moved. */
  from?: string;
  /** Moved with nothing in it changed. */
  same?: boolean;
}

export interface GitCommit {
  oid: string;
  message: string;
  author: string;
  /** Milliseconds, like Date.now(). */
  time: number;
  parents: string[];
}

export interface GitStash {
  index: number;
  message: string;
}

export interface MergeResult {
  alreadyMerged: boolean;
  fastForward: boolean;
}

/** How the current branch compares to the linked GitHub repo, as of the last fetch. */
export interface RemoteState {
  /** `owner/name`. */
  repo: string;
  /** Commits only here. */
  ahead: number;
  /** Commits only on GitHub. */
  behind: number;
  /** Whether the current branch is on GitHub. */
  published: boolean;
  /** Branches that are only on GitHub. */
  branches: string[];
}

const REMOTE = "origin";

/** A git problem worded for people, not a stack trace. */
export class GitError extends Error {}

export const AUTHOR = { name: "You", email: "you@sprocket.local" };
export const DEFAULT_BRANCH = "main";
const TREE_MODE = "040000";
const FILE_MODE = "100644";

const isBinary = isBinaryPath;
const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);
const bytesOf = (value: string | Uint8Array) =>
  typeof value === "string" ? new TextEncoder().encode(value) : value;

function friendly(error: unknown): never {
  if (error instanceof GitError) throw error;
  const e = error as { code?: string; message?: string };
  switch (e.code) {
    case "AlreadyExistsError":
      throw new GitError("A branch with that name already exists.");
    case "InvalidRefNameError":
      throw new GitError("Branch names can't have spaces or symbols like ~ ^ : ? * [.");
    case "NotFoundError":
      throw new GitError("That branch or commit doesn't exist.");
    default:
      throw new GitError(e.message ?? String(error));
  }
}

/** A file in a commit. */
interface Stored {
  oid: string;
  mode: string;
  type: "blob" | "commit";
}

function conflictText(names: string[]) {
  const shown = names.slice(0, 5);
  const more = names.length - shown.length;
  return `Both branches changed ${shown.join(", ")}${more ? `, and ${more} more` : ""}. Undo one side's change, commit, and merge again.`;
}

const notAProject = (repo: string, error: unknown) =>
  `Sprocket can't open the project in ${repo}: ${error instanceof Error ? error.message : String(error)}`;

export class Repo {
  constructor(
    private readonly git: GitApi,
    private readonly fs: GitFs,
    readonly dir: string,
    /** Which files the project writes. Others, like a README from GitHub, stay as they are. */
    private readonly owns: (path: string) => boolean = () => true,
    private readonly mergeTrees: MergeTrees = mergePaths,
  ) {}

  private get base() {
    return { fs: this.fs, dir: this.dir };
  }

  private async exists(path: string) {
    try {
      await this.fs.promises.stat(path);
      return true;
    } catch {
      return false;
    }
  }

  private async mkdirs(path: string) {
    const parts = path.split("/").filter(Boolean);
    for (let i = 1; i <= parts.length; i++) {
      const at = `/${parts.slice(0, i).join("/")}`;
      if (!(await this.exists(at))) await this.fs.promises.mkdir(at);
    }
  }

  async init() {
    if (await this.exists(`${this.dir}/.git`)) return false;
    await this.mkdirs(this.dir);
    await this.git.init({ ...this.base, defaultBranch: DEFAULT_BRANCH });
    await this.git.setConfig({ ...this.base, path: "user.name", value: AUTHOR.name });
    await this.git.setConfig({ ...this.base, path: "user.email", value: AUTHOR.email });
    return true;
  }

  /** Who the next commits are by. */
  author = AUTHOR;

  /** Deletes the repo and its working tree, and nothing outside its folder. */
  async remove() {
    if (!/^\/.*[^/]/.test(this.dir) || !(await this.exists(this.dir))) return;
    await this.removeFolder(this.dir);
  }

  /** Every file of the repo itself, by path, without the working tree. */
  async pack(dir = ".git"): Promise<Record<string, Uint8Array>> {
    const files: Record<string, Uint8Array> = {};
    for (const name of await this.fs.promises.readdir(`${this.dir}/${dir}`)) {
      const path = `${dir}/${name}`;
      const full = `${this.dir}/${path}`;
      const stat = (await this.fs.promises.lstat(full)) as { isDirectory(): boolean };
      if (stat.isDirectory()) Object.assign(files, await this.pack(path));
      else files[path] = (await this.fs.promises.readFile(full)) as Uint8Array;
    }
    return files;
  }

  /** Replaces the repo with one from `pack`. */
  async unpack(files: Record<string, Uint8Array>) {
    await this.remove();
    for (const [path, bytes] of Object.entries(files)) {
      if (!path.startsWith(".git/") || path.split("/").includes("..")) continue;
      const full = `${this.dir}/${path}`;
      await this.mkdirs(full.slice(0, full.lastIndexOf("/")));
      await this.fs.promises.writeFile(full, bytes);
    }
  }

  private async removeFolder(dir: string) {
    for (const name of await this.fs.promises.readdir(dir)) {
      const full = `${dir}/${name}`;
      const stat = (await this.fs.promises.lstat(full)) as { isDirectory(): boolean };
      if (stat.isDirectory()) await this.removeFolder(full);
      else await this.fs.promises.unlink(full);
    }
    await this.fs.promises.rmdir(dir);
  }

  private async list(dir = this.dir, prefix = ""): Promise<string[]> {
    const names = await this.fs.promises.readdir(dir);
    const found = await Promise.all(
      names.map(async (name) => {
        if (!prefix && name === ".git") return [];
        const full = `${dir}/${name}`;
        // Not `stat`, which fails on a link to a missing file.
        const stat = (await this.fs.promises.lstat(full)) as { isDirectory(): boolean };
        return stat.isDirectory() ? this.list(full, `${prefix}${name}/`) : [`${prefix}${name}`];
      }),
    );
    return found.flat();
  }

  private async read(path: string): Promise<string | Uint8Array> {
    const full = `${this.dir}/${path}`;
    return isBinary(path)
      ? ((await this.fs.promises.readFile(full)) as Uint8Array)
      : ((await this.fs.promises.readFile(full, "utf8")) as string);
  }

  /**
   * Makes the working tree's project files exactly these, touching only what differs. `existing` is
   * what's there now, when it was just read.
   */
  async writeTree(files: TreeFiles, existing?: TreeFiles) {
    const there = existing ?? (await this.readTree(this.owns));
    for (const [path, content] of Object.entries(files)) {
      const was = there[path];
      if (was !== undefined && sameBytes(bytesOf(was), bytesOf(content))) continue;
      await this.mkdirs(`${this.dir}/${path.split("/").slice(0, -1).join("/")}`);
      await this.fs.promises.writeFile(`${this.dir}/${path}`, content);
    }
    for (const path of Object.keys(there))
      if (!(path in files)) await this.fs.promises.unlink(`${this.dir}/${path}`);
    await this.pruneEmpty(this.dir);
  }

  private async pruneEmpty(dir: string): Promise<boolean> {
    let empty = true;
    for (const name of await this.fs.promises.readdir(dir)) {
      if (dir === this.dir && name === ".git") {
        empty = false;
        continue;
      }
      const full = `${dir}/${name}`;
      if ((await this.fs.promises.stat(full)).isDirectory() && (await this.pruneEmpty(full))) {
        await this.fs.promises.rmdir(full);
      } else empty = false;
    }
    return empty;
  }

  async readTree(want: (path: string) => boolean = () => true): Promise<TreeFiles> {
    const paths = (await this.list()).filter(want);
    return Object.fromEntries(
      await Promise.all(paths.map(async (path) => [path, await this.read(path)] as const)),
    );
  }

  /** One file in the working tree. */
  async readFile(path: string): Promise<string | Uint8Array | undefined> {
    return (await this.exists(`${this.dir}/${path}`)) ? this.read(path) : undefined;
  }

  private async storedAt(ref: string, cache: object = {}): Promise<Map<string, Stored>> {
    const stored = new Map<string, Stored>();
    const { TREE } = this.git;
    try {
      await this.git.walk({
        ...this.base,
        cache,
        trees: [TREE({ ref })],
        map: async (path, [entry]) => {
          if (!entry || path === ".") return true;
          const type = await entry.type();
          if (type === "blob" || type === "commit")
            stored.set(path, {
              oid: await entry.oid(),
              mode: (await entry.mode()).toString(8).padStart(6, "0"),
              type,
            });
          return true;
        },
      });
    } catch (error) {
      friendly(error);
    }
    return stored;
  }

  async treeAt(ref: string, want: (path: string) => boolean = () => true): Promise<TreeFiles> {
    const files: TreeFiles = {};
    // One cache for the walk and the reads, or each file opens GitHub's pack again.
    const cache = {};
    for (const [path, { oid, type }] of await this.storedAt(ref, cache)) {
      if (type !== "blob" || !want(path)) continue;
      const { blob } = await this.git.readBlob({ ...this.base, cache, oid });
      files[path] = isBinary(path) ? blob : new TextDecoder().decode(blob);
    }
    return files;
  }

  async hasCommits() {
    try {
      await this.git.resolveRef({ ...this.base, ref: "HEAD" });
      return true;
    } catch {
      return false;
    }
  }

  async status(): Promise<GitChange[]> {
    const rows = await this.git.statusMatrix(this.base);
    const changes: GitChange[] = [];
    // head and workdir: 0 absent, 1 same as HEAD, 2 different. stage adds 3: differs from both.
    for (const [path, head, workdir, stage] of rows) {
      const staged = stage === 1 ? false : stage === 0 ? head === 1 : true;
      const unstaged = workdir === 0 ? stage !== 0 : workdir === 1 ? stage !== 1 : stage !== 2;
      if (!staged && !unstaged) continue;
      const kind: ChangeKind =
        head === 0 ? "added" : workdir === 0 || stage === 0 ? "deleted" : "modified";
      changes.push({ path, kind, staged, unstaged });
    }
    return changes;
  }

  async stage(paths: string[]) {
    const there = await Promise.all(paths.map((path) => this.exists(`${this.dir}/${path}`)));
    const changed = paths.filter((_, i) => there[i]);
    if (changed.length) await this.git.add({ ...this.base, filepath: changed });
    for (const [i, path] of paths.entries())
      if (!there[i]) await this.git.remove({ ...this.base, filepath: path });
  }

  async unstage(paths: string[]) {
    const ref = (await this.hasCommits()) ? "HEAD" : undefined;
    for (const path of paths) {
      if (ref) await this.git.resetIndex({ ...this.base, filepath: path, ref });
      else await this.git.remove({ ...this.base, filepath: path });
    }
  }

  /** Commits what's staged; with nothing staged, every change (like VS Code's smart commit). */
  async commit(message: string, timestamp?: number) {
    const changes = await this.status();
    if (!changes.length) throw new GitError("There are no changes to commit.");
    if (!changes.some((c) => c.staged)) await this.stage(changes.map((c) => c.path));
    const author = {
      ...this.author,
      ...(timestamp && { timestamp: Math.floor(timestamp / 1000) }),
    };
    try {
      return await this.git.commit({ ...this.base, message, author });
    } catch (error) {
      friendly(error);
    }
  }

  async log(ref = "HEAD", depth = 200): Promise<GitCommit[]> {
    if (!(await this.hasCommits())) return [];
    const entries = await this.git.log({ ...this.base, ref, depth });
    return entries.map(({ oid, commit }) => ({
      oid,
      message: commit.message.trim(),
      author: commit.author.name,
      time: commit.author.timestamp * 1000,
      parents: commit.parent,
    }));
  }

  async currentBranch() {
    return (await this.git.currentBranch({ ...this.base, fullname: false })) ?? undefined;
  }

  async head() {
    return (await this.hasCommits())
      ? await this.git.resolveRef({ ...this.base, ref: "HEAD" })
      : undefined;
  }

  branches() {
    return this.git.listBranches(this.base);
  }

  async tips(): Promise<Record<string, string>> {
    const tips: Record<string, string> = {};
    for (const branch of await this.branches())
      tips[branch] = await this.git.resolveRef({ ...this.base, ref: branch });
    return tips;
  }

  async createBranch(name: string, checkout = true) {
    if (!(await this.hasCommits())) throw new GitError("Commit once before making a branch.");
    try {
      await this.git.branch({ ...this.base, ref: name.trim(), checkout });
    } catch (error) {
      friendly(error);
    }
  }

  async deleteBranch(name: string) {
    if (name === (await this.currentBranch()))
      throw new GitError("Switch to another branch before deleting this one.");
    await this.git.deleteBranch({ ...this.base, ref: name });
  }

  async renameBranch(from: string, to: string) {
    try {
      await this.git.renameBranch({ ...this.base, oldref: from, ref: to.trim() });
    } catch (error) {
      friendly(error);
    }
  }

  /** A branch, or a commit (which leaves HEAD detached). Unsaved changes are lost. */
  async checkout(ref: string) {
    try {
      await this.git.checkout({ ...this.base, ref, force: true });
    } catch (error) {
      friendly(error);
    }
    return this.readTree();
  }

  async merge(theirs: string, allowUnrelatedHistories = false): Promise<MergeResult> {
    const ours = await this.currentBranch();
    if (!ours) throw new GitError("Switch to a branch before merging.");
    try {
      const [here, there] = await Promise.all([
        this.git.resolveRef({ ...this.base, ref: ours }),
        this.git.resolveRef({ ...this.base, ref: theirs }),
      ]);
      const bases = await this.git.findMergeBase({ ...this.base, oids: [here, there] });
      if (bases.includes(there)) return { alreadyMerged: true, fastForward: false };
      const fastForward = bases.includes(here);
      if (fastForward)
        await this.git.writeRef({
          ...this.base,
          ref: `refs/heads/${ours}`,
          value: there,
          force: true,
        });
      else if (bases.length === 1 || (!bases.length && allowUnrelatedHistories))
        await this.commitMerge(ours, theirs, here, there, bases[0]);
      else
        throw new GitError(
          bases.length
            ? "These branches have been merged both ways, so they can't be merged here."
            : "These branches have no commit in common, so they can't be merged.",
        );
      await this.git.checkout({ ...this.base, ref: ours, force: true });
      return { alreadyMerged: false, fastForward };
    } catch (error) {
      friendly(error);
    }
  }

  /** Commits the merged files without touching the working tree, so a conflict changes nothing. */
  private async commitMerge(
    ours: string,
    theirs: string,
    here: string,
    there: string,
    base: string | undefined,
  ) {
    const [mine, other] = await Promise.all([this.storedAt(here), this.storedAt(there)]);
    const { files, conflicts } = this.mergeTrees(
      base ? await this.treeAt(base) : {},
      await this.treeAt(here),
      await this.treeAt(there),
    );
    if (conflicts.length) throw new GitError(conflictText(conflicts));
    // Another repo inside this one has no files to merge.
    const merged = new Map([...mine].filter(([, { type }]) => type === "commit"));
    for (const [path, content] of Object.entries(files))
      merged.set(path, {
        type: "blob",
        mode: mine.get(path)?.mode ?? other.get(path)?.mode ?? FILE_MODE,
        oid: await this.git.writeBlob({ ...this.base, blob: bytesOf(content) }),
      });
    await this.git.commit({
      ...this.base,
      ref: `refs/heads/${ours}`,
      tree: await this.writeFolder(merged),
      parent: [here, there],
      author: this.author,
      message: `Merge branch '${theirs}' into ${ours}`,
    });
  }

  private async writeFolder(stored: Map<string, Stored>): Promise<string> {
    const files: { path: string; mode: string; oid: string; type: "blob" | "commit" | "tree" }[] =
      [];
    const folders = new Map<string, Map<string, Stored>>();
    for (const [path, file] of stored) {
      const slash = path.indexOf("/");
      if (slash < 0) {
        files.push({ path, ...file });
        continue;
      }
      const name = path.slice(0, slash);
      const inside = folders.get(name) ?? new Map<string, Stored>();
      folders.set(name, inside.set(path.slice(slash + 1), file));
    }
    for (const [path, inside] of folders)
      files.push({ path, mode: TREE_MODE, oid: await this.writeFolder(inside), type: "tree" });
    return this.git.writeTree({ ...this.base, tree: files });
  }

  /** The linked GitHub repo, as `owner/name`. */
  async remoteRepo(): Promise<string | undefined> {
    const url = (await this.git.getConfig({ ...this.base, path: `remote.${REMOTE}.url` })) as
      | string
      | undefined;
    const name = /^https:\/\/github\.com\/(.+)\.git$/.exec(url ?? "")?.[1];
    return name && parseRepo(name) ? name : undefined;
  }

  private remoteBranches() {
    return this.git
      .listBranches({ ...this.base, remote: REMOTE })
      .then((branches) => branches.filter((b) => b !== "HEAD"));
  }

  private async forgetRemoteBranches() {
    for (const branch of await this.git.listBranches({ ...this.base, remote: REMOTE }))
      await this.git.deleteRef({ ...this.base, ref: `refs/remotes/${REMOTE}/${branch}` });
  }

  /** Links a GitHub repo, or none. Branches and commits here stay. */
  async setRemote(repo: string | undefined) {
    if (repo === (await this.remoteRepo())) return;
    await this.git.deleteRemote({ ...this.base, remote: REMOTE });
    await this.forgetRemoteBranches();
    await this.markPublicOk(undefined);
    if (repo)
      await this.git.addRemote({ ...this.base, remote: REMOTE, url: repoUrl(repo), force: true });
  }

  /** Whether someone already agreed to push to this repo while it's public. */
  async publicOk(repo: string) {
    return (await this.git.getConfig({ ...this.base, path: "sprocket.publicrepo" })) === repo;
  }

  async markPublicOk(repo: string | undefined) {
    await this.git.setConfig({ ...this.base, path: "sprocket.publicrepo", value: repo });
  }

  private async linked() {
    const repo = await this.remoteRepo();
    if (!repo) throw new GitError("Choose a GitHub repo first.");
    return repo;
  }

  private async remoteTip(branch: string) {
    try {
      return await this.git.resolveRef({ ...this.base, ref: `refs/remotes/${REMOTE}/${branch}` });
    } catch {
      return undefined;
    }
  }

  private counted?: { key: string; ahead: number; behind: number };

  private async countApart(ours: string | undefined, theirs: string | undefined) {
    const key = `${ours}:${theirs}`;
    if (this.counted?.key === key) return this.counted;
    const reach = async (ref: string | undefined) =>
      new Set(ref ? (await this.git.log({ ...this.base, ref })).map((c) => c.oid) : []);
    const [here, there] =
      ours === theirs ? [new Set(), new Set()] : [await reach(ours), await reach(theirs)];
    const only = (a: Set<unknown>, b: Set<unknown>) => [...a].filter((oid) => !b.has(oid)).length;
    this.counted = { key, ahead: only(here, there), behind: only(there, here) };
    return this.counted;
  }

  async remoteState(): Promise<RemoteState | undefined> {
    const repo = await this.remoteRepo();
    if (!repo) return undefined;
    const [branch, here, there] = await Promise.all([
      this.currentBranch(),
      this.branches(),
      this.remoteBranches(),
    ]);
    const tip = branch && (await this.remoteTip(branch));
    const { ahead, behind } = branch
      ? await this.countApart(await this.head(), tip || undefined)
      : { ahead: 0, behind: 0 };
    return {
      repo,
      ahead,
      behind,
      published: !!tip,
      branches: there.filter((b) => !here.includes(b)),
    };
  }

  /** Learns what's on GitHub. Nothing here changes but the counts. */
  async fetch(http: HttpClient) {
    await this.linked();
    try {
      const result = await this.git.fetch({
        ...this.base,
        http,
        remote: REMOTE,
        remoteRef: "HEAD",
        prune: true,
      });
      // An empty repo has no branches, and git leaves the old ones.
      if (!result.fetchHead) await this.forgetRemoteBranches();
    } catch (error) {
      friendly(error);
    }
  }

  /** Never forces: a branch that moved on GitHub has to be pulled first. */
  async push(http: HttpClient) {
    const repo = await this.linked();
    const branch = await this.currentBranch();
    if (!branch) throw new GitError("Switch to a branch before pushing.");
    if (!(await this.hasCommits())) throw new GitError("Commit once before pushing.");
    try {
      await this.git.push({
        ...this.base,
        http,
        remote: REMOTE,
        ref: branch,
        remoteRef: `refs/heads/${branch}`,
        force: false,
      });
    } catch (error) {
      const e = error as { code?: string; data?: { prettyDetails?: string } };
      const details = e.data?.prettyDetails ?? "";
      if (
        e.code === "PushRejectedError" ||
        /fetch first|non-fast-forward|failed to update ref|cannot lock ref/.test(details)
      ) {
        await this.fetch(http).catch(() => {});
        throw new GitError(`${repo} has commits you don't have. Pull first, then push.`);
      }
      if (e.code === "GitPushError")
        throw new GitError(`GitHub didn't take the push:${details.replace(/\s*\n\s*- /g, " ")}`);
      friendly(error);
    }
  }

  /**
   * Fetches and merges the same branch from GitHub. With no commits here, the branch starts from
   * GitHub's instead. `check` throws on files that aren't a working project, which undoes the merge.
   * Resolves to the project's new files, or nothing when the project stays as it is.
   */
  async pull(
    http: HttpClient,
    check: (files: TreeFiles) => void = () => {},
  ): Promise<TreeFiles | undefined> {
    const repo = await this.linked();
    const branch = await this.currentBranch();
    if (!branch) throw new GitError("Switch to a branch before pulling.");
    await this.fetch(http);
    const before = await this.head();
    if (!before) return this.startFrom(repo, branch, check);
    const theirs = await this.remoteTip(branch);
    if (!theirs) throw new GitError(`${repo} has no ${branch} branch. Push to add it.`);
    const bases = await this.git.findMergeBase({ ...this.base, oids: [before, theirs] });
    const unrelated = bases.length === 0;
    if (unrelated && "sprocket.json" in (await this.treeAt(theirs)))
      throw new GitError(
        `${repo} has a different project. To open it, make a new project, choose this repo, and pull before you commit.`,
      );
    const result = await this.merge(`${REMOTE}/${branch}`, unrelated);
    if (result.alreadyMerged) return undefined;
    const files = await this.readTree();
    try {
      check(files);
    } catch (error) {
      await this.git.writeRef({
        ...this.base,
        ref: `refs/heads/${branch}`,
        value: before,
        force: true,
      });
      await this.checkout(branch);
      throw new GitError(notAProject(repo, error));
    }
    return files;
  }

  private async startFrom(repo: string, branch: string, check: (files: TreeFiles) => void) {
    const branches = await this.remoteBranches();
    const main = await this.git
      .resolveRef({ ...this.base, ref: `refs/remotes/${REMOTE}/HEAD`, depth: 2 })
      .then((ref) => ref.replace(`refs/remotes/${REMOTE}/`, ""))
      .catch(() => undefined);
    const from = [branch, main, branches[0]].find((b) => b && branches.includes(b));
    if (!from) throw new GitError(`${repo} is empty. Commit, then push to it.`);
    const tip = (await this.remoteTip(from))!;
    const files = await this.treeAt(tip);
    const project = "sprocket.json" in files;
    if (project) {
      try {
        check(files);
      } catch (error) {
        throw new GitError(notAProject(repo, error));
      }
    }
    await this.git.branch({ ...this.base, ref: from, object: tip });
    await this.checkout(from);
    return project ? files : undefined;
  }

  /** Puts files back as they were in the last commit; new files are deleted. */
  async discard(paths: string[]) {
    const head = await this.head();
    const known = head ? await this.storedAt(head) : new Map<string, Stored>();
    const back = paths.filter((path) => known.has(path));
    if (back.length)
      await this.git.checkout({ ...this.base, ref: head!, filepaths: back, force: true });
    for (const path of paths) {
      if (known.has(path)) continue;
      if (await this.exists(`${this.dir}/${path}`)) {
        await this.git.remove({ ...this.base, filepath: path });
        await this.fs.promises.unlink(`${this.dir}/${path}`);
      }
    }
    await this.pruneEmpty(this.dir);
    return this.readTree();
  }

  /** The working tree becomes that commit's files; HEAD stays, so it shows as changes. */
  async restoreFrom(ref: string) {
    const files = Object.entries(await this.treeAt(ref));
    await this.writeTree(Object.fromEntries(files.filter(([path]) => this.owns(path))));
    return this.readTree();
  }

  async stashPush(message?: string) {
    const changes = await this.status();
    if (!changes.length) throw new GitError("There are no changes to stash.");
    // Stash keeps the index, so new files need staging to come along.
    await this.stage(changes.filter((c) => c.kind === "added").map((c) => c.path));
    try {
      await this.git.stash({ ...this.base, op: "push", ...(message && { message }) });
    } catch (error) {
      friendly(error);
    }
    return this.readTree();
  }

  async stashPop(index = 0) {
    try {
      await this.git.stash({ ...this.base, op: "pop", refIdx: index });
    } catch (error) {
      friendly(error);
    }
    return this.readTree();
  }

  async stashDrop(index = 0) {
    await this.git.stash({ ...this.base, op: "drop", refIdx: index });
  }

  async stashes(): Promise<GitStash[]> {
    try {
      const list = await this.git.stash({ ...this.base, op: "list" });
      return (Array.isArray(list) ? list : []).map((line, index) => ({
        index,
        message: String(line).replace(/^stash@\{\d+\}:\s*/, ""),
      }));
    } catch {
      return [];
    }
  }

  /** Files that differ between two commits, or from nothing for the first. */
  async changesBetween(from: string | undefined, to: string): Promise<GitChange[]> {
    const before = from ? await this.treeAt(from) : {};
    const after = await this.treeAt(to);
    const paths = new Set([...Object.keys(before), ...Object.keys(after)]);
    const changes: GitChange[] = [];
    for (const path of [...paths].sort()) {
      const a = before[path];
      const b = after[path];
      if (a !== undefined && b !== undefined && sameBytes(bytesOf(a), bytesOf(b))) continue;
      const kind: ChangeKind = a === undefined ? "added" : b === undefined ? "deleted" : "modified";
      changes.push({ path, kind, staged: false, unstaged: false });
    }
    return changes;
  }
}
