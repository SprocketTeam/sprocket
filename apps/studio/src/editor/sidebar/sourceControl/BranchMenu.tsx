import { RiGitBranchLine, RiMoreLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { shortRef } from "../../../project/git/session.ts";
import { CommandMenuItem } from "../../../ui/CommandMenuItem.tsx";
import { Hint } from "../../../ui/Hint.tsx";
import { pickBranch } from "./gitActions.ts";
export function BranchButton({ branch, head }: { branch?: string; head?: string }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="min-w-0 flex-1 justify-start gap-1.5 px-1.5 text-xs"
      tooltip="Switch branch"
      onClick={pickBranch}
    >
      <RiGitBranchLine />
      <span className="truncate">
        {branch ?? (head ? `Detached at ${shortRef(head)}` : "main")}
      </span>
    </Button>
  );
}

export function GitMenu() {
  return (
    <DropdownMenu>
      <Hint label="More actions">
        <DropdownMenuTrigger
          render={<Button size="icon-sm" variant="ghost" aria-label="More actions" />}
        >
          <RiMoreLine />
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" className="min-w-48">
        <CommandMenuItem dropdown id="git.switchBranch" />
        <CommandMenuItem dropdown id="git.createBranch" />
        <CommandMenuItem dropdown id="git.mergeBranch" />
        <CommandMenuItem dropdown id="git.renameBranch" />
        <CommandMenuItem dropdown id="git.deleteBranch" />
        <DropdownMenuSeparator />
        <CommandMenuItem dropdown id="git.stash" />
        <CommandMenuItem dropdown id="git.popStash" />
        <DropdownMenuSeparator />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
