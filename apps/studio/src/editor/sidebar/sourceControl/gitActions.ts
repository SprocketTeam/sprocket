import { RiAddLine, RiGitBranchLine, RiGitMergeLine } from "@remixicon/react";
import { git, gitState, refreshGit } from "../../../project/git/session.ts";
import { showError } from "../../shell/notifications.ts";
import {
  askText,
  showQuickPick,
  updateQuickPick,
  type QuickPick,
  type QuickPickItem,
} from "../../shell/quickPick.ts";
import { getSidebar } from "../sidebar.ts";

/** Source Control shows git's own errors, so they need a notification only while it's hidden. */
export function showsGitErrors() {
  const bar = getSidebar();
  return bar.open && bar.view === "scm";
}

/** Runs a git action whose error the view shows. */
export const quiet = (work: Promise<unknown>) =>
  work.catch((error: unknown) => {
    if (showsGitErrors()) return;
    const detail = error instanceof Error ? error.message : String(error);
    showError({ title: "Source Control", detail });
  });

const VALID_BRANCH = /^(?!\/|.*(?:\/\/|\.\.|@\{|\.lock$|\/$))[^\s~^:?*[\\]+$/;

export const pickBranchName = (title: string, done: (name: string) => Promise<unknown>) =>
  askText({
    title,
    placeholder: "Branch name",
    icon: RiGitBranchLine,
    problem: (name) => (VALID_BRANCH.test(name) ? undefined : "Not a valid branch name"),
    done: (name) => quiet(done(name)),
  });

/** Switch Branch from anywhere, loading git first if nothing has shown it yet. */
export async function switchBranch() {
  const pick = branchPick();
  if (gitState.get().ready) return showQuickPick(pick);
  const loading = { ...pick, loading: true };
  showQuickPick(loading);
  await refreshGit();
  updateQuickPick(loading, pick);
}

export const pickBranch = () => showQuickPick(branchPick());

function branchPick(): QuickPick {
  return {
    title: "Switch Branch",
    placeholder: "Pick a branch, or type a name to create one",
    items: (query) => {
      const { ready, branches, branch, remote } = gitState.get();
      if (!ready) return [];
      const q = query.trim();
      const matching = branches.filter((b) => b.toLowerCase().includes(q.toLowerCase()));
      const items: QuickPickItem[] = matching.map((b) => ({
        id: b,
        label: b,
        icon: RiGitBranchLine,
        ...(b === branch && { detail: "current" }),
        run: () => b !== branch && quiet(git.checkout(b)),
      }));
      for (const b of remote?.branches ?? [])
        if (b.toLowerCase().includes(q.toLowerCase()))
          items.push({
            id: `remote:${b}`,
            label: b,
            icon: RiGitBranchLine,
            detail: "on GitHub",
            run: () => quiet(git.checkout(b)),
          });
      if (q && !branches.includes(q) && !remote?.branches.includes(q) && VALID_BRANCH.test(q))
        items.unshift({
          id: "create",
          label: `Create branch ${q}`,
          icon: RiAddLine,
          run: () => quiet(git.createBranch(q)),
        });
      return items;
    },
  };
}

export function pickMerge() {
  const { branches, branch } = gitState.get();
  showQuickPick({
    title: `Merge into ${branch}`,
    placeholder: "Pick a branch to merge",
    items: branches
      .filter((b) => b !== branch)
      .map((b) => ({ id: b, label: b, icon: RiGitMergeLine, run: () => quiet(git.merge(b)) })),
  });
}

export function pickDelete() {
  const { branches, branch } = gitState.get();
  showQuickPick({
    title: "Delete Branch",
    placeholder: "Pick a branch to delete",
    items: branches
      .filter((b) => b !== branch)
      .map((b) => ({
        id: b,
        label: b,
        icon: RiGitBranchLine,
        run: () => quiet(git.deleteBranch(b)),
      })),
  });
}
