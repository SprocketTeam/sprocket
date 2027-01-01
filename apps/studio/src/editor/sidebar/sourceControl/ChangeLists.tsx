import { RiAddLine, RiArrowGoBackLine, RiInboxArchiveLine, RiSubtractLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { Button } from "@sprocket/ui/chrome/button";
import { SidebarMenu, SidebarMenuItem } from "@sprocket/ui/chrome/sidebar";
import type { GitChange } from "../../../project/git/repo.ts";
import { rowCount } from "../../../project/git/moves.ts";
import { git } from "../../../project/git/session.ts";
import { RowList } from "@sprocket/ui/chrome/row-list";
import { ChangeRows } from "./ChangeRows.tsx";
import { quiet } from "./gitActions.ts";
import { Row } from "./Row.tsx";
import { STATUS } from "./rowStyles.ts";

export function ChangeLists({
  ready,
  staged,
  unstaged,
  stashes,
  head,
  staging,
}: {
  ready: boolean;
  staged: GitChange[];
  unstaged: GitChange[];
  stashes: { index: number; message: string }[];
  head?: string;
  staging: boolean;
}) {
  if (ready && !staged.length && !unstaged.length && !stashes.length)
    return (
      <Empty className="p-3">
        <EmptyDescription>No changes</EmptyDescription>
      </Empty>
    );
  return (
    <RowList aria-label="Changes" className="min-h-0">
      <SidebarMenu className="px-1 pb-2">
        {staged.length > 0 && (
          <GroupLabel
            count={rowCount(staged)}
            actions={
              <FileAction
                label="Unstage all"
                onClick={() => quiet(git.unstage(staged.map((c) => c.path)))}
              >
                <RiSubtractLine />
              </FileAction>
            }
          >
            Staged
          </GroupLabel>
        )}
        <ChangeRows
          changes={staged}
          diff={{ from: head, to: "working" }}
          title="Staged"
          menu={(paths) => (
            <ContextMenuItem onClick={() => quiet(git.unstage(paths))}>
              Unstage Changes
            </ContextMenuItem>
          )}
          actions={(paths) => (
            <FileAction label="Unstage" onClick={() => quiet(git.unstage(paths))}>
              <RiSubtractLine />
            </FileAction>
          )}
        />
        {staged.length > 0 && unstaged.length > 0 && (
          <GroupLabel
            count={rowCount(unstaged)}
            actions={
              <FileAction
                label="Stage all"
                onClick={() => quiet(git.stage(unstaged.map((c) => c.path)))}
              >
                <RiAddLine />
              </FileAction>
            }
          >
            Changes
          </GroupLabel>
        )}
        <ChangeRows
          changes={unstaged}
          diff={{ from: head, to: "working" }}
          title="Working Tree"
          menu={(paths) => (
            <>
              {staging && (
                <ContextMenuItem onClick={() => quiet(git.stage(paths))}>
                  Stage Changes
                </ContextMenuItem>
              )}
              <ContextMenuItem variant="destructive" onClick={() => quiet(git.discard(paths))}>
                Discard Changes
              </ContextMenuItem>
            </>
          )}
          actions={(paths) => (
            <>
              <FileAction label="Discard changes" onClick={() => quiet(git.discard(paths))}>
                <RiArrowGoBackLine />
              </FileAction>
              {staging && (
                <FileAction label="Stage" onClick={() => quiet(git.stage(paths))}>
                  <RiAddLine />
                </FileAction>
              )}
            </>
          )}
        />
        {stashes.length > 0 && <GroupLabel count={stashes.length}>Stashes</GroupLabel>}
        {stashes.map((stash) => (
          <ContextMenu key={stash.index}>
            <ContextMenuTrigger render={<SidebarMenuItem />}>
              <Row
                id={`stash:${stash.index}`}
                label={stash.message || `Stash ${stash.index}`}
                onClick={() => quiet(git.unstash(stash.index))}
                actions={
                  <FileAction label="Drop stash" onClick={() => quiet(git.dropStash(stash.index))}>
                    <RiSubtractLine />
                  </FileAction>
                }
              >
                <RiInboxArchiveLine className="size-4 shrink-0 text-muted-fg" />
                <span className="min-w-0 flex-1 truncate">
                  {stash.message || `Stash ${stash.index}`}
                </span>
                <span className={cn(STATUS, "ml-auto")} />
              </Row>
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuItem onClick={() => quiet(git.unstash(stash.index))}>
                Pop Stash
              </ContextMenuItem>
              <ContextMenuItem
                variant="destructive"
                onClick={() => quiet(git.dropStash(stash.index))}
              >
                Drop Stash
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
        ))}
      </SidebarMenu>
    </RowList>
  );
}

export function GroupLabel({
  children,
  count,
  actions,
}: {
  children: string;
  count?: number;
  actions?: React.ReactNode;
}) {
  return (
    <li className="group/file relative flex h-6 items-center px-2 pt-1 text-[11px] font-medium text-muted-fg">
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {count !== undefined && <span className={STATUS}>{count}</span>}
      {actions && (
        <div className="absolute inset-y-0 right-7 hidden items-center group-focus-within/file:flex group-hover/file:flex">
          {actions}
        </div>
      )}
    </li>
  );
}

export function FileAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button size="icon-xs" variant="ghost" tooltip={label} aria-label={label} onClick={onClick}>
      {children}
    </Button>
  );
}
