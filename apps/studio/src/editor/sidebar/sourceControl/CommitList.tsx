import { RiArrowRightSLine, RiHistoryLine } from "@remixicon/react";
import { useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Collapsible, CollapsibleContent } from "@sprocket/ui/chrome/collapsible";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { RowList } from "@sprocket/ui/chrome/row-list";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import {
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@sprocket/ui/chrome/sidebar";
import type { GitChange, GitCommit } from "../../../project/git/repo.ts";
import { git, shortRef } from "../../../project/git/session.ts";
import { ago, useNow } from "../../../time.ts";
import { copyText } from "../../../ui/copy.ts";
import { Hint, PointerHint } from "../../../ui/Hint.tsx";
import { quiet } from "./gitActions.ts";
import { ChangeRows } from "./ChangeRows.tsx";
export function CommitList({
  log,
  head,
  branch,
}: {
  log: GitCommit[];
  head?: string;
  branch?: string;
}) {
  const now = useNow();
  if (!log.length) {
    return (
      <Empty className="p-3">
        <EmptyDescription>No commits yet</EmptyDescription>
      </Empty>
    );
  }
  return (
    <SidebarMenu className="px-1 pb-2">
      {log.map((commit) => (
        <CommitItem
          key={commit.oid}
          commit={commit}
          label={commit.oid === head ? (branch ?? "HEAD") : undefined}
          now={now}
        />
      ))}
    </SidebarMenu>
  );
}

export function CommitItem({
  commit,
  label,
  now,
}: {
  commit: GitCommit;
  label?: string;
  now: number;
}) {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<GitChange[] | null>(null);
  const toggle = () => {
    setOpen(!open);
    if (!files) void git.changesIn(commit).then(setFiles, () => setFiles([]));
  };
  return (
    <SidebarMenuItem>
      <ContextMenu>
        <ContextMenuTrigger render={<div />}>
          <PointerHint
            label={`${commit.author}, ${ago(commit.time, now)} (${new Date(commit.time).toLocaleString()})`}
          >
            <SidebarMenuButton
              size="sm"
              className="gap-2 text-xs"
              aria-expanded={open}
              onClick={toggle}
            >
              <RiArrowRightSLine
                className={cn("size-3.5! shrink-0 transition-transform", open && "rotate-90")}
              />
              <span className="truncate">{commit.message || "No message"}</span>
              {label && (
                <Badge variant="secondary" className="h-4 shrink-0 px-1 text-[10px]">
                  {label}
                </Badge>
              )}
            </SidebarMenuButton>
          </PointerHint>
          <DropdownMenu>
            <Hint label="Commit actions">
              <DropdownMenuTrigger
                render={
                  <SidebarMenuAction showOnHover aria-label={`Actions for “${commit.message}”`} />
                }
              >
                <RiHistoryLine />
              </DropdownMenuTrigger>
            </Hint>
            <DropdownMenuContent align="end" className="min-w-52">
              <DropdownMenuItem onClick={() => quiet(git.restoreFrom(commit.oid))}>
                Restore This Version
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => quiet(git.checkout(commit.oid))}>
                Check Out (Detached)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onClick={() => quiet(git.restoreFrom(commit.oid))}>
            Restore This Version
          </ContextMenuItem>
          <ContextMenuItem onClick={() => quiet(git.checkout(commit.oid))}>
            Check Out (Detached)
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => copyText(commit.oid)}>Copy Commit Hash</ContextMenuItem>
          <ContextMenuItem
            disabledWhy={!commit.message ? "It has no message" : undefined}
            onClick={() => copyText(commit.message)}
          >
            Copy Message
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <Collapsible open={open}>
        <CollapsibleContent>
          <SidebarMenu className="pl-4">
            {files?.length ? (
              <li>
                <RowList aria-label="Files in this commit">
                  <SidebarMenu>
                    <ChangeRows
                      changes={files}
                      diff={{ from: commit.parents[0], to: commit.oid }}
                      title={commit.message || shortRef(commit.oid)}
                    />
                  </SidebarMenu>
                </RowList>
              </li>
            ) : files ? (
              <li>
                <Empty className="p-2">
                  <EmptyDescription>No changes</EmptyDescription>
                </Empty>
              </li>
            ) : null}
          </SidebarMenu>
        </CollapsibleContent>
      </Collapsible>
    </SidebarMenuItem>
  );
}
