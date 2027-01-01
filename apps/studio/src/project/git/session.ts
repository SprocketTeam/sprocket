import type { RepoSnapshot, SourceControlState } from "@sprocket/lang";
import { createRequest } from "../../extensions/requests.ts";
import { gitHttp, githubStatus } from "../../github/client.ts";
import { assetsOf, getAssetBytes } from "../assets.ts";
import { storeAssetFiles, type AssetFiles } from "../files.ts";
import type { Project } from "../model.ts";
import { store } from "../store.ts";
import {
  AUTHOR,
  GitError,
  Repo,
  type GitChange,
  type GitCommit,
  type GitFs,
  type GitStash,
  type MergeResult,
  type RemoteState,
} from "./repo.ts";
import { mergeProjects } from "./merge.ts";
import { withMoves } from "./moves.ts";
import {
  filesToProject,
  indexFiles,
  isBinaryPath,
  isProjectFile,
  projectToFiles,
  type TreeFiles,
  type TreeIndex,
} from "./tree.ts";

export interface GitState {
  ready: boolean;
  /** Undefined while HEAD is a commit rather than a branch. */
  branch?: string;
  head?: string;
  branches: string[];
  changes: GitChange[];
  log: GitCommit[];
  stashes: GitStash[];
  tips: Record<string, string>;
  /** The linked GitHub repo. */
  remote?: RemoteState;
  busy: boolean;
  error?: string;
}

const EMPTY: GitState = {
  tips: {},
  ready: false,
  branches: [],
  changes: [],
  log: [],
  stashes: [],
  busy: false,
};

export const gitState = createRequest<GitState>(EMPTY);

export type GitEvent =
  | { kind: "commit"; oid: string; message: string }
  | { kind: "checkout"; ref: string }
  | { kind: "branch"; name: string }
  | { kind: "merge"; branch: string; result: MergeResult }
  | { kind: "stash" | "unstash" | "discard" | "restore" };

const eventListeners = new Set<(event: GitEvent) => void>();
/** For extensions and lessons: what someone just did in Source Control. */
export function onGitEvent(listener: (event: GitEvent) => void) {
  eventListeners.add(listener);
  return () => eventListeners.delete(listener);
}
const emit = (event: GitEvent) => {
  for (const listener of eventListeners) listener(event);
};

let tools: Promise<{ git: typeof import("isomorphic-git"); fs: GitFs }> | undefined;
function loadTools() {
  tools ??= (async () => {
    const { Buffer } = await import("buffer");
    (globalThis as { Buffer?: unknown }).Buffer ??= Buffer;
    const [git, { default: LightningFS }] = await Promise.all([
      import("isomorphic-git"),
      import("@isomorphic-git/lightning-fs"),
    ]);
    return { git, fs: new LightningFS("sprocket-git") };
  })();
  return tools;
}

const repos = new Map<string, Promise<Repo>>();
const openRepo = async (workspace: string) => {
  const { git, fs } = await loadTools();
  return new Repo(git, fs, `/${workspace}`, isProjectFile, mergeProjects);
};
function repoFor(workspace: string) {
  let repo = repos.get(workspace);
  if (!repo) {
    repo = (async () => {
      const made = await openRepo(workspace);
      await made.init();
      return made;
    })();
    repos.set(workspace, repo);
  }
  return repo;
}

async function assetBytes(workspace: string, project: Project): Promise<AssetFiles> {
  const files: AssetFiles = {};
  for (const asset of assetsOf(project)) {
    const blob = await getAssetBytes(workspace, asset.id);
    if (blob) files[asset.id] = new Uint8Array(await blob.arrayBuffer());
  }
  return files;
}

const isProjectText = (path: string) => isProjectFile(path) && !isBinaryPath(path);

let committed: { workspace: string; oid: string; index: TreeIndex } | undefined;
/** Where the last commit has everything; the same until the next commit. */
async function indexAtHead(repo: Repo, workspace: string): Promise<TreeIndex> {
  const oid = await repo.head();
  if (!oid) return new Map();
  if (committed?.workspace !== workspace || committed.oid !== oid)
    committed = { workspace, oid, index: indexFiles(await repo.treeAt(oid, isProjectText)) };
  return committed.index;
}

let queue: Promise<unknown> = Promise.resolve();
/** One git operation at a time; each starts from the project as it is right then. */
function run<T>(work: (repo: Repo, workspace: string) => Promise<T>): Promise<T> {
  const next = queue.then(async () => {
    const workspace = store.state.workspace;
    const repo = await repoFor(workspace);
    const login = githubStatus.get()?.login;
    // GitHub's own address for an account that keeps its email private.
    repo.author = login ? { name: login, email: `${login}@users.noreply.github.com` } : AUTHOR;
    const { project } = store.state;
    const [assets, before, head] = await Promise.all([
      assetBytes(workspace, project),
      repo.readTree(isProjectFile),
      indexAtHead(repo, workspace),
    ]);
    // The commit's order and names first, so undoing a change leaves nothing changed.
    await repo.writeTree(projectToFiles(project, assets, head, indexFiles(before)), before);
    return work(repo, workspace);
  });
  queue = next.catch(() => {});
  return next;
}

/** The repo's own files, to keep it with a lesson's project (ADR 0118); undefined before its first commit. */
export function packRepo(workspace: string): Promise<AssetFiles | undefined> {
  const next = queue.then(async () => {
    const repo = await repoFor(workspace);
    return (await repo.head()) ? repo.pack() : undefined;
  });
  queue = next.catch(() => {});
  return next;
}

/** Puts a repo from `packRepo` in place of this project's. */
export function unpackRepo(workspace: string, files: AssetFiles): Promise<void> {
  const next = queue.then(async () => {
    repos.delete(workspace);
    if (committed?.workspace === workspace) committed = undefined;
    await (await openRepo(workspace)).unpack(files);
  });
  queue = next.catch(() => {});
  return next;
}

/** Deletes a removed project's repo, once the git work already going is done. */
export function deleteRepo(workspace: string) {
  const next = queue.then(async () => {
    if (!workspace || workspace === store.state.workspace) return;
    repos.delete(workspace);
    await (await openRepo(workspace)).remove();
  });
  // Leftover files of a project that's gone hurt nothing.
  queue = next.catch(() => {});
  return queue;
}

/** The changes, with each renamed or moved file beside the one it was. */
async function changesOf(repo: Repo, workspace: string): Promise<GitChange[]> {
  const changes = await repo.status();
  const kinds = new Set(changes.map((c) => c.kind));
  if (!kinds.has("added") || !kinds.has("deleted")) return changes;
  const [before, after] = await Promise.all([
    indexAtHead(repo, workspace),
    repo.readTree(isProjectText),
  ]);
  return withMoves(changes, before, indexFiles(after));
}

async function readState(repo: Repo, workspace: string): Promise<Omit<GitState, "busy">> {
  const [branch, head, branches, changes, log, stashes, tips, remote] = await Promise.all([
    repo.currentBranch(),
    repo.head(),
    repo.branches(),
    changesOf(repo, workspace),
    repo.log(),
    repo.stashes(),
    repo.tips(),
    repo.remoteState(),
  ]);
  return { ready: true, branch, head, branches, changes, log, stashes, tips, remote };
}

/** The branch, without writing the project into the repo; nothing before the first commit. */
export async function peekBranch(workspace: string) {
  const repo = await repoFor(workspace);
  if (!(await repo.head())) return undefined;
  return { branch: await repo.currentBranch(), head: await repo.head() };
}

/** The project as the last commit has it, read without writing the working tree; nothing before the first commit. */
export async function projectAtHead(workspace: string) {
  const repo = await repoFor(workspace);
  const head = await repo.head();
  if (!head) return undefined;
  return { head, project: filesToProject(await repo.treeAt(head)).project };
}

export function refreshGit() {
  return run(async (repo, workspace) => {
    gitState.set({ ...(await readState(repo, workspace)), busy: false });
  }).catch((error: unknown) => gitState.set({ ...gitState.get(), error: String(error) }));
}

async function apply(workspace: string, files: TreeFiles, label: string) {
  const { project, assets } = filesToProject(files);
  await storeAssetFiles(workspace, project, assets);
  store.restoreProject(project, label);
}

/** Runs an action, then shows fresh state; a GitError's message is for people. */
function act<T>(work: (repo: Repo, workspace: string) => Promise<T>): Promise<T> {
  gitState.set({ ...gitState.get(), busy: true, error: undefined });
  return run(async (repo, workspace) => {
    try {
      return await work(repo, workspace);
    } finally {
      gitState.set({ ...(await readState(repo, workspace)), busy: false });
    }
  }).catch((error: unknown) => {
    const message = error instanceof GitError ? error.message : `Git failed: ${String(error)}`;
    gitState.set({ ...gitState.get(), busy: false, error: message });
    throw new GitError(message);
  });
}

function requireClean(repo: Repo) {
  return repo.status().then((changes) => {
    if (changes.length) throw new GitError("Commit or stash your changes first.");
  });
}

export const git = {
  commit: (message: string) =>
    act(async (repo) => {
      if (!message.trim()) throw new GitError("Write a message that says what changed.");
      const oid = (await repo.commit(message.trim()))!;
      emit({ kind: "commit", oid, message: message.trim() });
      return oid;
    }),
  stage: (paths: string[]) => act((repo) => repo.stage(paths)),
  unstage: (paths: string[]) => act((repo) => repo.unstage(paths)),
  discard: (paths: string[]) =>
    act(async (repo, workspace) => {
      await apply(workspace, await repo.discard(paths), "Discarded changes");
      emit({ kind: "discard" });
    }),
  checkout: (ref: string) =>
    act(async (repo, workspace) => {
      await requireClean(repo);
      // Files that don't open leave everything as it was.
      filesToProject(await repo.treeAt(ref, isProjectText));
      await apply(workspace, await repo.checkout(ref), `Switched to ${shortRef(ref)}`);
      emit({ kind: "checkout", ref });
    }),
  createBranch: (name: string) =>
    act(async (repo) => {
      await repo.createBranch(name);
      emit({ kind: "branch", name: name.trim() });
    }),
  deleteBranch: (name: string) => act((repo) => repo.deleteBranch(name)),
  renameBranch: (from: string, to: string) => act((repo) => repo.renameBranch(from, to)),
  merge: (branch: string) =>
    act(async (repo, workspace) => {
      await requireClean(repo);
      const result = await repo.merge(branch);
      await apply(workspace, await repo.readTree(), `Merged ${branch}`);
      emit({ kind: "merge", branch, result });
      return result;
    }),
  restoreFrom: (oid: string) =>
    act(async (repo, workspace) => {
      await apply(workspace, await repo.restoreFrom(oid), `Restored ${shortRef(oid)}`);
      emit({ kind: "restore" });
    }),
  stash: (message?: string) =>
    act(async (repo, workspace) => {
      await apply(workspace, await repo.stashPush(message), "Stashed changes");
      emit({ kind: "stash" });
    }),
  unstash: (index = 0) =>
    act(async (repo, workspace) => {
      await requireClean(repo);
      await apply(workspace, await repo.stashPop(index), "Brought back stashed changes");
      emit({ kind: "unstash" });
    }),
  setRemote: (repo: string | undefined) => act((r) => r.setRemote(repo)),
  publicOk: (repo: string) => run((r) => r.publicOk(repo)),
  markPublicOk: (repo: string) => run((r) => r.markPublicOk(repo)),
  fetch: () => act((repo) => repo.fetch(gitHttp)),
  /** A fetch nobody asked for: what goes wrong isn't shown. */
  fetchQuietly: () =>
    run(async (repo, workspace) => {
      await repo.fetch(gitHttp);
      gitState.set({ ...gitState.get(), ...(await readState(repo, workspace)) });
    }).catch(() => {}),
  push: () => act((repo) => repo.push(gitHttp)),
  /** With no commits here yet, GitHub's project replaces this one; it can be undone in Timeline. */
  pull: () =>
    act(async (repo, workspace) => {
      if (await repo.head()) await requireClean(repo);
      const files = await repo.pull(gitHttp, (pulled) => void filesToProject(pulled));
      if (files) await apply(workspace, files, "Pulled from GitHub");
    }),
  dropStash: (index = 0) => act((repo) => repo.stashDrop(index)),
  changesIn: (commit: GitCommit) =>
    run(async (repo) => {
      const parent = commit.parents[0];
      const [changes, before, after] = await Promise.all([
        repo.changesBetween(parent, commit.oid),
        parent ? repo.treeAt(parent, isProjectText) : {},
        repo.treeAt(commit.oid, isProjectText),
      ]);
      return withMoves(changes, indexFiles(before), indexFiles(after));
    }),
  /** Where a script is in the repo, and where the last commit had it, for opening its diff. */
  scriptPath: (scriptId: string) =>
    run(async (repo, workspace) => {
      const key = `script:${scriptId}`;
      const now = indexFiles(await repo.readTree(isProjectText));
      const baseKey = [...now.keys()].find(
        (k) => k.startsWith("baseScript:") && k.endsWith(`/${scriptId}`),
      );
      const path = (now.get(key) ?? now.get(baseKey ?? ""))?.path;
      const before = await indexAtHead(repo, workspace);
      return path && { path, from: (before.get(key) ?? before.get(baseKey ?? ""))?.path };
    }),
  /** A file's text at a commit, or "working" for the project now; undefined if absent. */
  fileAt: (ref: string | undefined, path: string) =>
    ref === undefined
      ? Promise.resolve(undefined)
      : run(async (repo) =>
          ref === "working"
            ? repo.readFile(path)
            : (await repo.treeAt(ref, (at) => at === path))[path],
        ),
  projectAt: (ref: string) =>
    run(async (repo) =>
      ref === "working" ? store.state.project : filesToProject(await repo.treeAt(ref)).project,
    ),
};

export const shortRef = (ref: string) => (/^[0-9a-f]{40}$/.test(ref) ? ref.slice(0, 7) : ref);

let watching = false;
/** Keeps status fresh while something shows it. */
export function watchGit() {
  if (watching) return;
  watching = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let project = store.state.project;
  let workspace = store.state.workspace;
  const stop = store.subscribe(() => {
    if (store.state.project === project && store.state.workspace === workspace) return;
    if (store.state.workspace !== workspace) gitState.set(EMPTY);
    project = store.state.project;
    workspace = store.state.workspace;
    clearTimeout(timer);
    timer = setTimeout(() => void refreshGit(), 300);
  });
  // The store outlives a hot reload, so a reloaded module would listen twice.
  import.meta.hot?.dispose(() => {
    stop();
    clearTimeout(timer);
  });
  void refreshGit();
}

/** Fresh state, for checks that read git. */
export async function repoSnapshot(): Promise<RepoSnapshot> {
  await refreshGit();
  const state = gitState.get();
  return {
    ...(state.branch && { branch: state.branch }),
    branches: state.branches,
    clean: state.changes.length === 0,
    commits: state.log.map((c) => c.oid),
    tips: state.tips,
  };
}

/** What extensions see of the repo. */
export async function sourceControlState(): Promise<SourceControlState> {
  await refreshGit();
  const { branch, branches, changes, log } = gitState.get();
  return {
    ...(branch && { branch }),
    branches,
    changes: changes.map(({ path, kind, staged }) => ({ path, kind, staged })),
    commits: log
      .slice(0, 50)
      .map(({ oid, message, time, parents }) => ({ oid, message, time, parents })),
  };
}
