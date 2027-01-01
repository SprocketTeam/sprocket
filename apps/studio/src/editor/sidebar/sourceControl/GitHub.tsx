import {
  RiArrowDownLine,
  RiArrowUpLine,
  RiGithubFill,
  RiMoreLine,
  RiRefreshLine,
} from "@remixicon/react";
import { useEffect } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { githubStatus, refreshGitHub } from "../../../github/client.ts";
import type { GitState } from "../../../project/git/session.ts";
import { CommandMenuItem } from "../../../ui/CommandMenuItem.tsx";
import { ConfirmDialog } from "../../../ui/ConfirmDialog.tsx";
import { Hint } from "../../../ui/Hint.tsx";
import {
  autoFetch,
  connect,
  fetchRemote,
  githubQuestion,
  openRepo,
  pickRepo,
  pull,
  push,
} from "./githubActions.ts";

function GitHubMenu({ login, linked }: { login: string | null; linked: boolean }) {
  return (
    <DropdownMenu>
      <Hint label="More options">
        <DropdownMenuTrigger
          render={<Button size="icon-sm" variant="ghost" aria-label="More GitHub options" />}
        >
          <RiMoreLine />
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" className="min-w-52">
        {login ? (
          <>
            <CommandMenuItem dropdown id="github.chooseRepo" />
            <CommandMenuItem dropdown id="github.chooseRepos" />
          </>
        ) : (
          <CommandMenuItem dropdown id="github.connect" />
        )}
        {(linked || login) && <DropdownMenuSeparator />}
        {linked && <CommandMenuItem dropdown id="github.unlinkRepo" />}
        {login && <CommandMenuItem dropdown id="github.disconnect" />}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The linked repo, with Pull and Push. GitHub is optional: this shows only where it's set up. */
export function RemoteBar({ state }: { state: GitState }) {
  const status = githubStatus.useValue();
  const { remote, branch, head, busy, changes } = state;
  const login = status?.login ?? null;
  const repo = remote?.repo;
  useEffect(() => void refreshGitHub(), []);
  useEffect(() => {
    if (repo && login) autoFetch(repo);
  }, [repo, login]);
  if (!status?.available) return null;
  if (!remote)
    return (
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          className="min-w-0 flex-1 justify-start gap-1.5 px-1.5 text-xs text-muted-fg"
          onClick={login ? pickRepo : connect}
        >
          <RiGithubFill />
          <span className="truncate">{login ? "Choose Repo…" : "Connect GitHub…"}</span>
        </Button>
        {login && <GitHubMenu login={login} linked={false} />}
      </div>
    );

  const { ahead, behind, published } = remote;
  const noBranch = branch ? undefined : "You're not on a branch.";
  const cantPull =
    noBranch ?? (head && changes.length ? "Commit or stash your changes first." : undefined);
  const cantPush =
    noBranch ??
    (!head
      ? "Commit once before pushing."
      : behind
        ? "GitHub has newer commits. Pull first."
        : published && !ahead
          ? "Nothing to push."
          : undefined);
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          className="min-w-0 flex-1 justify-start gap-1.5 px-1.5 text-xs"
          tooltip="Open on GitHub"
          onClick={() => openRepo(remote.repo)}
        >
          <RiGithubFill />
          <span className="truncate">{remote.repo}</span>
        </Button>
        <div className="flex items-center">
          {login && (
            <Button
              size="icon-sm"
              variant="ghost"
              tooltip="Fetch"
              disabled={busy}
              onClick={fetchRemote}
            >
              <RiRefreshLine className={busy ? "animate-spin" : undefined} />
            </Button>
          )}
          <GitHubMenu login={login} linked />
        </div>
      </div>
      {login ? (
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            variant={behind && !cantPull ? "default" : "secondary"}
            disabled={busy}
            disabledWhy={cantPull}
            onClick={pull}
          >
            <RiArrowDownLine /> Pull{behind > 0 && ` (${behind})`}
          </Button>
          <Button variant="secondary" disabled={busy} disabledWhy={cantPush} onClick={push}>
            <RiArrowUpLine /> {published || !head ? "Push" : "Publish"}
            {/* Publish Branch */}
            {published && ahead > 0 && ` (${ahead})`}
          </Button>
        </div>
      ) : (
        <Button variant="secondary" onClick={connect}>
          <RiGithubFill /> Connect GitHub
        </Button>
      )}
    </div>
  );
}

export function GitHubConfirm() {
  const question = githubQuestion.useValue();
  return (
    <ConfirmDialog
      open={!!question}
      onOpenChange={(open) => !open && githubQuestion.set(null)}
      title={question?.title ?? ""}
      description={question?.description}
      action={question?.action ?? ""}
      onConfirm={() => {
        githubQuestion.set(null);
        question?.run();
      }}
    />
  );
}
