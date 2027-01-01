import {
  RiArrowGoBackLine,
  RiLoader4Line,
  RiGitBranchLine,
  RiErrorWarningLine,
  RiFileCopyLine,
  RiProhibited2Line,
  RiSparklingLine,
} from "@remixicon/react";
import { statusBarItems, plural, STUDIO_COMMANDS_FOR_EXTENSIONS } from "@sprocket/lang";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@sprocket/ui/chrome/tooltip";
import { cn } from "@sprocket/ui/lib/utils";
import { useEffect, useState } from "react";
import { statusOverride, useStatusOverrides } from "../../extensions/statusItems.ts";
import { useExtensions } from "../../extensions/installed.ts";
import { nodeInScene } from "../../project/spawned.ts";
import { questionProblem } from "../../project/question.ts";
import { gitState, peekBranch, shortRef, watchGit } from "../../project/git/session.ts";
import { exporting } from "../projects/exportAction.ts";
import { switchBranch } from "../sidebar/sourceControl/gitActions.ts";
import { useStudio } from "../../project/store.ts";
import { runsLive } from "../../project/appProject.ts";
import { COMMANDS, runCommand } from "./commands.ts";
import { ownerName } from "./workspaces.ts";
import { EXTENSION_ICONS } from "../../extensions/icons.ts";
import { runExtensionCommand } from "../../extensions/host.ts";
import { openSettings, showPanel } from "./dock/dock.ts";
import { showProblems } from "./problems.ts";
import { statusNote } from "./statusNote.ts";
import { NotificationTray } from "./NotificationTray.tsx";
import { ToastStack } from "./ToastStack.tsx";
import { CommandMenuItem } from "../../ui/CommandMenuItem.tsx";
import { copyText } from "../../ui/copy.ts";
import { Hint } from "../../ui/Hint.tsx";
import { BUILT_IN_PARTS } from "../../extensions/builtInParts.tsx";
import { StatusItem } from "./StatusItem.tsx";

export function StatusBar() {
  // An app is always running, so Run mode is only shown for games.
  const running = useStudio((s) => s.running && !runsLive(s.project));
  const problems = useStudio((s) =>
    Object.values(s.analyses).reduce(
      (n, a) => n + a.checked.diagnostics.length,
      questionProblem(s.project) ? 1 : 0,
    ),
  );
  const selected = useStudio((s) => nodeInScene(s, s.selectedId)?.name);
  const active = useExtensions();
  const overrides = useStatusOverrides();

  const contributed = (side: "left" | "right") =>
    statusBarItems(active, side).flatMap(({ extension, item }) => {
      const o = statusOverride(overrides, extension, item.id);
      if (o?.visible === false) return [];
      const Icon = item.icon && EXTENSION_ICONS[item.icon];
      return [
        <StatusItem
          key={`${extension}:${item.id}`}
          label={o?.tooltip ?? item.tooltip}
          onClick={itemCommand(extension, item.command)}
        >
          {Icon && <Icon className="size-3.5" />}
          {o?.text ?? item.text}
        </StatusItem>,
      ];
    });

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <footer
            className={cn(
              "flex h-8 shrink-0 items-center gap-1 overflow-hidden whitespace-nowrap border-t px-1 text-[11px] md:h-6",
              running ? "border-success bg-success text-success-fg" : "bg-card text-muted-fg",
            )}
          />
        }
      >
        <div className="flex h-full min-w-0 flex-1 items-center gap-1 overflow-hidden">
          <StatusItem onClick={() => showProblems()} label="Show problems">
            <RiErrorWarningLine
              className={cn("size-3.5", problems > 0 && !running && "text-warning")}
            />
            <span className="md:hidden">{problems}</span>
            <span className="hidden md:inline">
              {problems === 0 ? "No problems" : plural(problems, "problem")}
            </span>
          </StatusItem>
          {running && (
            <span role="status" className="flex shrink-0 items-center gap-1 px-1.5">
              Run mode
            </span>
          )}
          <ExitItem />
          <BranchItem />
          {contributed("left")}
        </div>
        <div className="flex h-full shrink-0 items-center gap-1">
          <PreventedNote />
          <ExportingNote />
          {BUILT_IN_PARTS.map(({ id, statusBar: Part }) => Part && <Part key={id} />)}
          {selected && (
            <Hint label="Reveal in Inspector">
              <button
                type="button"
                onClick={() => showPanel("inspector")}
                className="hidden h-full items-center px-1.5 hover:bg-fg/10 md:flex"
              >
                {selected}
              </button>
            </Hint>
          )}
          {contributed("right")}
          {import.meta.env.DEV && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label="AI"
                    aria-disabled
                    className="flex h-full items-center px-1.5 opacity-60 outline-none focus-visible:bg-fg/10"
                  />
                }
              >
                <RiSparklingLine className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent side="top">AI (coming soon)</TooltipContent>
            </Tooltip>
          )}
          <NotificationTray />
        </div>
        <ToastStack />
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-52">
        <ContextMenuItem onClick={() => showProblems()}>
          <RiErrorWarningLine /> Show Problems
        </ContextMenuItem>
        <ContextMenuSeparator />
        <CommandMenuItem id={running ? "stop" : "run"} />
        <CommandMenuItem id="panel.toggle" />
        <ContextMenuSeparator />
        <ContextMenuItem
          disabledWhy={!selected ? "Select a node first" : undefined}
          onClick={() => selected && copyText(selected)}
        >
          <RiFileCopyLine /> Copy Selected Node Name
        </ContextMenuItem>
        <CommandMenuItem id="settings.open" />
      </ContextMenuContent>
    </ContextMenu>
  );
}

const NOTE_SHOWN_MS = 2000;

function ExportingNote() {
  const busy = exporting.useValue();
  return (
    <span role="status" className={cn("flex items-center gap-1", busy && "px-1.5")}>
      {busy && (
        <>
          <RiLoader4Line className="size-3.5 animate-spin" />
          Exporting…
        </>
      )}
    </span>
  );
}

function PreventedNote() {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = statusNote.subscribe(() => {
      const prevented = statusNote.get();
      if (!prevented) return;
      setShown(prevented.text);
      clearTimeout(timer);
      timer = setTimeout(() => setShown(null), NOTE_SHOWN_MS);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, []);
  return (
    <>
      <span role="status" className="sr-only">
        {shown}
      </span>
      {shown && (
        <StatusItem label="Change in Settings" onClick={openSettings}>
          <RiProhibited2Line className="size-3.5" />
          <span className="hidden sm:inline">{shown}</span>
        </StatusItem>
      )}
    </>
  );
}

function itemCommand(extension: string, id: string | undefined) {
  if (!id) return undefined;
  if (STUDIO_COMMANDS_FOR_EXTENSIONS.includes(id)) {
    const command = COMMANDS.find((c) => c.id === id);
    return command && (() => command.run());
  }
  return () => runExtensionCommand(extension, id);
}

function useBranch() {
  const git = gitState.useValue();
  const workspace = useStudio((s) => s.workspace);
  const [peeked, setPeeked] = useState<{ workspace: string; name?: string }>();
  useEffect(() => {
    if (git.ready) return;
    let live = true;
    // After startup: git's tools are a separate download.
    const later = setTimeout(
      () =>
        void peekBranch(workspace)
          .then((found) => {
            if (!live) return;
            setPeeked({
              workspace,
              name: found && (found.branch ?? (found.head && shortRef(found.head))),
            });
          })
          .catch(() => {}),
      1000,
    );
    return () => {
      live = false;
      clearTimeout(later);
    };
  }, [workspace, git.ready]);
  const name = peeked?.workspace === workspace ? peeked.name : undefined;
  // A repo with commits keeps its status fresh, for the uncommitted-changes mark.
  useEffect(() => {
    if (!name || git.ready) return;
    const idle = setTimeout(watchGit, 3000);
    return () => clearTimeout(idle);
  }, [name, git.ready]);
  if (git.ready) return git.head ? (git.branch ?? shortRef(git.head)) : undefined;
  return name;
}

/** The way out of a project an extension opened, like a lesson. */
function ExitItem() {
  const owned = useStudio((s) => s.owner !== null);
  if (!owned) return null;
  return (
    <StatusItem label="Go back to your own project" onClick={() => runCommand("workspace.exit")}>
      <RiArrowGoBackLine className="size-3.5" />
      Exit {ownerName()}
    </StatusItem>
  );
}

function BranchItem() {
  const branch = useBranch();
  const git = gitState.useValue();
  if (!branch) return null;
  const dirty = git.ready && git.changes.length > 0;
  const { behind = 0, ahead = 0, published = false } = git.remote ?? {};
  return (
    <StatusItem
      onClick={() => void switchBranch()}
      className="min-w-0 shrink"
      label={dirty ? `${branch}, with uncommitted changes. Switch Branch` : "Switch Branch"}
    >
      <RiGitBranchLine className="size-3.5" />
      <span className="truncate">
        {branch}
        {dirty && "*"}
      </span>
      {behind > 0 && <span className="shrink-0 tabular-nums">↓{behind}</span>}
      {published && ahead > 0 && <span className="shrink-0 tabular-nums">↑{ahead}</span>}
    </StatusItem>
  );
}
