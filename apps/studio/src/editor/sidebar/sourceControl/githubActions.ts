import {
  RiAddLine,
  RiExternalLinkLine,
  RiGitRepositoryLine,
  RiGithubFill,
  RiGlobalLine,
  RiLockLine,
} from "@remixicon/react";
import {
  connectGitHub,
  createRepo,
  disconnectGitHub,
  GitHubError,
  githubStatus,
  listRepos,
  openPage,
  refreshGitHub,
  repoInfo,
} from "../../../github/client.ts";
import { parseRepo, repoFrom, type RepoList } from "../../../github/names.ts";
import { createRequest } from "../../../extensions/requests.ts";
import { git, gitState } from "../../../project/git/session.ts";
import { store } from "../../../project/store.ts";
import { notify, showError } from "../../shell/notifications.ts";
import {
  askText,
  quickPicks,
  showQuickPick,
  updateQuickPick,
  type QuickPick,
} from "../../shell/quickPick.ts";
import { showsGitErrors } from "./gitActions.ts";

const APPROVED_APPS = "https://github.com/settings/apps/authorizations";

export interface GitHubQuestion {
  title: string;
  description: string;
  action: string;
  run: () => void;
}
export const githubQuestion = createRequest<GitHubQuestion | null>(null);

/** Runs something that needs GitHub, showing what went wrong. Git's own errors show in the view. */
function attempt(title: string, work: () => Promise<unknown>) {
  void work().catch((error: unknown) => failed(title, error));
}

function failed(title: string, error: unknown) {
  const detail = error instanceof Error ? error.message : String(error);
  if (showsGitErrors() && gitState.get().error === detail) return;
  const problem = error instanceof GitHubError ? error.problem : undefined;
  const actions =
    problem === "access" && githubStatus.get()?.installUrl
      ? [{ label: "Add on GitHub", run: chooseOnGitHub }]
      : problem === "connect"
        ? [{ label: "Connect GitHub", run: connect }]
        : undefined;
  showError({ title, detail, actions });
}

// Someone finishes on GitHub in another tab or the browser, then comes back here.
let watching: AbortController | undefined;
function refreshOnReturn() {
  watching?.abort();
  watching = new AbortController();
  const { signal } = watching;
  window.addEventListener("focus", () => void refreshGitHub(), { signal });
  document.addEventListener("visibilitychange", () => void refreshGitHub(), { signal });
  setTimeout(() => signal.aborted || watching?.abort(), 15 * 60 * 1000);
}
githubStatus.subscribe(() => {
  if (githubStatus.get()?.login) watching?.abort();
});

export const connect = () =>
  attempt("Couldn't connect GitHub", async () => {
    refreshOnReturn();
    await connectGitHub();
  });

export const chooseOnGitHub = () => {
  const url = githubStatus.get()?.installUrl;
  if (url) attempt("Couldn't open GitHub", () => openPage(url));
};

export const openRepo = (repo: string) =>
  attempt("Couldn't open GitHub", () => openPage(`https://github.com/${repo}`));

export const disconnect = (login: string) =>
  githubQuestion.set({
    title: `Disconnect ${login}?`,
    description:
      "Sprocket loses access to this GitHub account. Your repos stay on GitHub, and you can connect again.",
    action: "Disconnect",
    run: endConnection,
  });

const endConnection = () =>
  attempt("Couldn't disconnect GitHub", async () => {
    if (await disconnectGitHub()) return;
    notify({
      title: "Disconnected from GitHub",
      detail: "GitHub didn't answer. To end Sprocket's access there too, revoke it on GitHub.",
      kind: "warning",
      actions: [{ label: "Open GitHub", run: () => void openPage(APPROVED_APPS).catch(() => {}) }],
    });
  });

const FETCH_EVERY_MS = 5 * 60 * 1000;
const fetched = new Map<string, number>();
const fetchKey = (repo: string) => `${store.state.workspace}:${repo}`;

/** Keeps the counts fresh while Source Control shows a repo. */
export function autoFetch(repo: string) {
  const key = fetchKey(repo);
  if (Date.now() - (fetched.get(key) ?? 0) < FETCH_EVERY_MS) return;
  fetched.set(key, Date.now());
  void git.fetchQuietly();
}

async function link(repo: string) {
  fetched.set(fetchKey(repo), Date.now());
  await git.setRemote(repo);
  await git.fetch();
}

// Shown right away next time, while the list is fetched again.
let known: { login: string; list: RepoList } | undefined;

/** Opens at once; the repos fill in when GitHub answers. */
export function pickRepo() {
  const cached = () =>
    known && known.login === githubStatus.get()?.login ? known.list : undefined;
  const loading: QuickPick = { ...repoPick(cached()), loading: true };
  showQuickPick(loading);
  void (async () => {
    if (!githubStatus.get()) await refreshGitHub();
    const login = githubStatus.get()?.login;
    if (login) known = { login, list: await listRepos() };
    updateQuickPick(loading, repoPick(cached()));
  })().catch((error: unknown) => {
    // Closed already: nobody is waiting for the list.
    if (!updateQuickPick(loading, repoPick(cached()))) return;
    quickPicks.clear();
    failed("Couldn't list your repos", error);
  });
}

function repoPick(list: RepoList | undefined): QuickPick {
  return {
    title: "Choose Repo",
    placeholder: "Search repos, or type a new name",
    items: (query) => {
      const status = githubStatus.get();
      if (status && !status.login)
        return [{ id: "connect", label: "Connect GitHub…", icon: RiGithubFill, run: connect }];
      const repos = list?.repos ?? [];
      const login = status?.login ?? "";
      const current = gitState.get().remote?.repo;
      const q = query.trim().toLowerCase();
      const wanted = q && login ? repoFrom(query, login) : undefined;
      const isNew = wanted && !repos.some((r) => r.fullName.toLowerCase() === wanted.toLowerCase());
      return [
        ...reposByOwner(repos, login)
          .filter((r) => r.fullName.toLowerCase().includes(q))
          .map((r) => {
            const { owner, name } = parseRepo(r.fullName) ?? { owner: "Repos", name: r.fullName };
            return {
              id: r.fullName,
              label: name,
              detail: `${r.private ? "Private" : "Public"}${r.canPush ? "" : ", read-only"}`,
              icon: r.private ? RiLockLine : RiGitRepositoryLine,
              group: owner,
              checked: r.fullName === current,
              run: () => attempt("Couldn't use that repo", () => link(r.fullName)),
            };
          }),
        ...(isNew || !q
          ? [
              {
                id: "create",
                label: isNew ? `Create ${wanted}…` : "Create New Repo…",
                icon: RiAddLine,
                group: MORE,
                run: () => (isNew ? pickVisibility(wanted) : nameRepo(login)),
              },
            ]
          : []),
        {
          id: "github",
          label: "Choose Repos on GitHub…",
          detail: list?.more
            ? "Not every repo fits here"
            : "Sprocket can only use the repos you choose there",
          icon: RiExternalLinkLine,
          group: MORE,
          run: chooseOnGitHub,
        },
      ];
    },
  };
}

const MORE = "More";

/** The person's own repos first, then each organization's. */
export function reposByOwner<T extends { fullName: string }>(repos: readonly T[], login: string) {
  const rank = (r: T) => {
    const owner = r.fullName.split("/")[0]!.toLowerCase();
    return owner === login.toLowerCase() ? "" : owner;
  };
  return repos.toSorted((a, b) => rank(a).localeCompare(rank(b)));
}

const nameRepo = (login: string) =>
  askText({
    title: "Create Repo",
    placeholder: "Name, or organization/name",
    icon: RiAddLine,
    problem: (name) =>
      repoFrom(name, login) ? undefined : "Use letters, numbers, hyphens, underscores, and dots",
    done: (name) => pickVisibility(repoFrom(name, login)!),
  });

function pickVisibility(repo: string) {
  const { owner, name } = parseRepo(repo)!;
  const create = (isPrivate: boolean) =>
    attempt("Couldn't create the repo", async () => {
      const { fullName } = await createRepo(owner, name, isPrivate);
      await git.setRemote(fullName);
      notify({
        title: `Created ${fullName}`,
        detail: "Push to add this project.",
        kind: "success",
      });
    });
  showQuickPick({
    title: `Create ${repo}`,
    placeholder: "Who can see it?",
    items: [
      {
        id: "private",
        label: "Private",
        detail: "Only people with access",
        icon: RiLockLine,
        run: () => create(true),
      },
      {
        id: "public",
        label: "Public",
        detail: "Anyone on the internet",
        icon: RiGlobalLine,
        run: () => create(false),
      },
    ],
  });
}

export const push = () =>
  attempt("Couldn't push", async () => {
    const repo = gitState.get().remote?.repo;
    if (!repo) return;
    const info = await repoInfo(repo);
    if (info.private || (await git.publicOk(repo))) return git.push();
    githubQuestion.set({
      title: "Push to a public repo?",
      description: `${repo} is public. Anyone can see and copy the whole project: its scripts, images, sounds, and every earlier commit.`,
      action: "Push",
      run: () =>
        attempt("Couldn't push", async () => {
          await git.markPublicOk(repo);
          await git.push();
        }),
    });
  });

export function pull() {
  const { head, remote } = gitState.get();
  const run = () => attempt("Couldn't pull", git.pull);
  if (head || !remote) return run();
  githubQuestion.set({
    title: `Pull ${remote.repo}?`,
    description:
      "If it has a Sprocket project, that project replaces this one. You can bring this one back from Timeline.",
    action: "Pull",
    run,
  });
}

export const fetchRemote = () => attempt("Couldn't fetch", git.fetch);
export const unlink = () => attempt("Couldn't disconnect the repo", () => git.setRemote(undefined));
