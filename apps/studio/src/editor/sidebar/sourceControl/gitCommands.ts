import {
  RiAddLine,
  RiArrowDownLine,
  RiArrowGoBackLine,
  RiArrowUpLine,
  RiCheckLine,
  RiDeleteBinLine,
  RiEditLine,
  RiExternalLinkLine,
  RiGitBranchLine,
  RiGitMergeLine,
  RiGitRepositoryLine,
  RiGithubFill,
  RiInboxArchiveLine,
  RiInboxUnarchiveLine,
  RiLinkUnlinkM,
  RiRefreshLine,
  RiSubtractLine,
} from "@remixicon/react";
import { githubStatus, refreshGitHub } from "../../../github/client.ts";
import { git, gitState, refreshGit, type GitState } from "../../../project/git/session.ts";
import { commitChanges } from "./staging.ts";
import type { Command } from "../../shell/commands.ts";
import { notify, showError } from "../../shell/notifications.ts";
import { askText } from "../../shell/quickPick.ts";
import { showStatusNote } from "../../shell/statusNote.ts";
import { pickBranchName, pickDelete, pickMerge, quiet, switchBranch } from "./gitActions.ts";
import {
  chooseOnGitHub,
  connect,
  disconnect,
  fetchRemote,
  githubQuestion,
  openRepo,
  pickRepo,
  pull,
  push,
  unlink,
} from "./githubActions.ts";

// Git loads a little after the studio, so until then these show and check once it has.
const when = (test: (state: GitState) => boolean) => () => {
  const state = gitState.get();
  return !state.ready || test(state);
};

const withGit = (test: (state: GitState) => boolean, no: string, work: (s: GitState) => unknown) =>
  async function run() {
    if (!gitState.get().ready) await refreshGit();
    const state = gitState.get();
    if (!state.ready)
      showError({ title: "Source Control", detail: state.error ?? "Git didn't load." });
    else if (!test(state)) showStatusNote(no);
    else await work(state);
  };

function gitCommand(
  id: string,
  title: string,
  icon: Command["icon"],
  test: (state: GitState) => boolean,
  no: string,
  work: (state: GitState) => unknown,
  keywords?: string,
): Command {
  const run = withGit(test, no, work);
  return {
    id: `git.${id}`,
    title,
    group: "Source Control",
    icon,
    keywords: `git ${keywords ?? ""}`,
    when: when(test),
    disabledWhy: () => no,
    run,
  };
}

const available = () => githubStatus.get()?.available !== false;

/** Runs what needs a GitHub account, or connects one first. */
async function withGitHub(work: () => void) {
  if (!githubStatus.get()) await refreshGitHub();
  const status = githubStatus.get();
  if (!status?.available)
    notify({ title: "GitHub isn't available", detail: "Try again in a moment.", kind: "warning" });
  else if (status.login) work();
  else connect();
}

const paths = (state: GitState, which: "staged" | "unstaged") =>
  state.changes.filter((c) => c[which]).map((c) => c.path);

export const GIT_COMMANDS: Command[] = [
  gitCommand(
    "commit",
    "Commit…",
    RiCheckLine,
    (s) => s.changes.length > 0,
    "No changes",
    () =>
      askText({
        title: "Commit",
        placeholder: "Commit message",
        icon: RiCheckLine,
        done: (message) =>
          quiet(commitChanges(message).then(() => showStatusNote("Committed the changes"))),
      }),
    "save",
  ),
  gitCommand(
    "stageAll",
    "Stage All Changes",
    RiAddLine,
    (s) => s.changes.some((c) => c.unstaged),
    "No changes to stage",
    (s) => quiet(git.stage(paths(s, "unstaged"))),
    "add",
  ),
  gitCommand(
    "unstageAll",
    "Unstage All Changes",
    RiSubtractLine,
    (s) => s.changes.some((c) => c.staged),
    "Nothing is staged",
    (s) => quiet(git.unstage(paths(s, "staged"))),
    "reset",
  ),
  gitCommand(
    "discardAll",
    "Discard All Changes…",
    RiArrowGoBackLine,
    (s) => s.changes.some((c) => c.unstaged),
    "No changes to discard",
    (s) =>
      githubQuestion.set({
        title: "Discard all changes?",
        description: "Everything goes back to the last commit. You can restore it from Timeline.",
        action: "Discard",
        run: () => quiet(git.discard(paths(s, "unstaged"))),
      }),
    "revert undo",
  ),
  {
    id: "git.switchBranch",
    title: "Switch Branch…",
    group: "Source Control",
    icon: RiGitBranchLine,
    keywords: "git checkout",
    run: () => void switchBranch(),
  },
  gitCommand(
    "createBranch",
    "Create Branch…",
    RiAddLine,
    () => true,
    "",
    () => pickBranchName("Create Branch", git.createBranch),
    "new",
  ),
  gitCommand(
    "mergeBranch",
    "Merge Branch…",
    RiGitMergeLine,
    (s) => !!s.branch && s.branches.length > 1,
    "No other branches",
    () => pickMerge(),
  ),
  gitCommand(
    "renameBranch",
    "Rename Branch…",
    RiEditLine,
    (s) => !!s.branch,
    "You're not on a branch",
    ({ branch }) => pickBranchName(`Rename ${branch}`, (to) => git.renameBranch(branch!, to)),
  ),
  gitCommand(
    "deleteBranch",
    "Delete Branch…",
    RiDeleteBinLine,
    (s) => s.branches.some((b) => b !== s.branch),
    "No other branches",
    () => pickDelete(),
    "remove",
  ),
  gitCommand(
    "stash",
    "Stash Changes",
    RiInboxArchiveLine,
    (s) => s.changes.length > 0,
    "No changes to stash",
    () => quiet(git.stash()),
  ),
  gitCommand(
    "popStash",
    "Pop Stash",
    RiInboxUnarchiveLine,
    (s) => s.stashes.length > 0,
    "No stashes",
    () => quiet(git.unstash()),
    "unstash apply",
  ),
  ...(
    [
      ["pull", "Pull", RiArrowDownLine, () => pull()],
      ["push", "Push", RiArrowUpLine, () => push()],
      ["fetch", "Fetch", RiRefreshLine, () => fetchRemote()],
    ] as const
  ).map(([id, title, icon, work]): Command => {
    const command = gitCommand(
      id,
      title,
      icon,
      (s) => !!s.remote,
      "No repo chosen",
      () => void withGitHub(work),
      "github remote sync publish",
    );
    return { ...command, when: () => available() && !!command.when?.() };
  }),
  {
    id: "github.connect",
    title: "Connect GitHub…",
    group: "GitHub",
    icon: RiGithubFill,
    keywords: "sign in link account",
    when: () => available() && !githubStatus.get()?.login,
    run: () => void withGitHub(() => showStatusNote("GitHub is already connected")),
  },
  {
    id: "github.chooseRepo",
    get title() {
      return gitState.get().remote ? "Change Repo…" : "Choose Repo…";
    },
    group: "GitHub",
    icon: RiGitRepositoryLine,
    keywords: "link connect create new repository remote origin publish",
    when: available,
    run: pickRepo,
  },
  {
    id: "github.openRepo",
    title: "Open Repo on GitHub",
    group: "GitHub",
    icon: RiExternalLinkLine,
    keywords: "repository view browser",
    when: () => available() && !!gitState.get().remote,
    run: () => {
      const repo = gitState.get().remote?.repo;
      if (repo) openRepo(repo);
    },
  },
  {
    id: "github.chooseRepos",
    title: "Choose Repos on GitHub…",
    group: "GitHub",
    icon: RiExternalLinkLine,
    keywords: "repository access permissions install",
    when: available,
    run: () => void withGitHub(() => chooseOnGitHub()),
  },
  {
    id: "github.unlinkRepo",
    title: "Disconnect Repo",
    group: "GitHub",
    icon: RiLinkUnlinkM,
    keywords: "unlink remove repository remote",
    when: () => !!gitState.get().remote,
    run: () => unlink(),
  },
  {
    id: "github.disconnect",
    get title() {
      return `Disconnect ${githubStatus.get()?.login ?? "GitHub"}…`;
    },
    group: "GitHub",
    icon: RiLinkUnlinkM,
    destructive: true,
    keywords: "sign out unlink account",
    when: () => !!githubStatus.get()?.login,
    run: () => {
      const login = githubStatus.get()?.login;
      if (login) disconnect(login);
    },
  },
];
