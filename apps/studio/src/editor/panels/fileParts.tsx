import { deleteFiles } from "../shell/deleteFiles.ts";
import {
  RiCodeLine,
  RiPuzzleLine,
  RiDeleteBinLine,
  RiEditLine,
  RiFileCodeLine,
  RiFileCopyLine,
  RiFolder3Line,
  RiFoldersLine,
  RiFolderTransferLine,
  RiHome4Line,
  RiToggleLine,
} from "@remixicon/react";
import {
  ContextMenuCheckboxItem,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { canDrop, childFolders } from "../../project/folders.ts";
import { attachedTo, findFile, type Folder, type Project } from "../../project/model.ts";
import { serverProblem } from "./serverProblem.ts";
import { store, useStudio } from "../../project/store.ts";
import { openScript } from "../shell/dock/dock.ts";
import { InlineRename } from "../../ui/InlineRename.tsx";
import { useRowKeys } from "../../ui/rowKeys.ts";

/** Every folder as "Parent / Child", in tree order, for the Move to Folder menus. */
function folderPaths(project: Project, parent?: string, prefix = ""): [Folder, string][] {
  return childFolders(project, parent).flatMap((f): [Folder, string][] => [
    [f, prefix + f.name],
    ...folderPaths(project, f.id, `${prefix}${f.name} / `),
  ]);
}

export function MoveToFolder({
  id,
  name,
  current,
  items = [{ id, name }],
}: {
  id: string;
  name: string;
  current?: string;
  items?: { id: string; name: string }[];
}) {
  const project = useStudio((s) => s.project);
  const paths = folderPaths(project);
  const go = (folder: string | undefined) =>
    store.together(() => {
      for (const item of items) store.moveToFolder(item.id, { folder }, item.name);
    });
  const fits = (folder: string) => items.every((i) => canDrop(project, i.id, { folder }));
  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger>
        <RiFolderTransferLine /> Move to Folder
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="min-w-44">
        <ContextMenuItem
          disabledWhy={current === undefined ? "It's already there" : undefined}
          onClick={() => go(undefined)}
        >
          <RiFoldersLine /> Top Level
        </ContextMenuItem>
        {paths.length > 0 && <ContextMenuSeparator />}
        {paths.map(([f, path]) => (
          <ContextMenuItem
            key={f.id}
            disabledWhy={
              f.id === current
                ? "It's already there"
                : fits(f.id)
                  ? undefined
                  : "It can't go in this folder"
            }
            onClick={() => go(f.id)}
          >
            <RiFolder3Line /> {path}
          </ContextMenuItem>
        ))}
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}

/** A script file's menu, the same in Assets and the Explorer. */
export function ScriptFileMenuItems({
  id,
  name,
  isMain,
  folder,
  onRename,
  extra,
}: {
  id: string;
  name: string;
  isMain: boolean;
  folder: string | undefined;
  onRename: () => void;
  extra?: React.ReactNode;
}) {
  const keys = useRowKeys();
  const autoload = useStudio((s) => !!findFile(s.project, id)?.autoload);
  const server = useStudio((s) => !!findFile(s.project, id)?.server);
  const attached = useStudio((s) => attachedTo(s.project, id).length > 0);
  const code = useStudio((s) => !!findFile(s.project, id)?.code);
  const problem = code ? store.blocksProblem(id) : undefined;
  return (
    <>
      <ContextMenuItem onClick={() => openScript(id)}>
        <RiFileCodeLine /> Open
        <ContextMenuShortcut>{keys.open}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem
        disabledWhy={
          isMain
            ? "Already the main file."
            : server
              ? "It runs on the server, not in the game."
              : undefined
        }
        onClick={() => store.setMainFile(id)}
      >
        <RiHome4Line /> Set as Main File
      </ContextMenuItem>
      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <RiToggleLine /> Options
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="min-w-40">
          <ContextMenuCheckboxItem
            checked={autoload}
            disabledWhy={isMain ? "The main file always runs." : undefined}
            onCheckedChange={(on) => store.setAutoload(id, on)}
          >
            Autoload
          </ContextMenuCheckboxItem>
          <ContextMenuCheckboxItem
            checked={server}
            disabledWhy={serverProblem(isMain, attached)}
            onCheckedChange={(on) => store.setServer(id, on)}
          >
            Run on Server
          </ContextMenuCheckboxItem>
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuSeparator />
      <ContextMenuItem onClick={onRename}>
        <RiEditLine /> Rename
        <ContextMenuShortcut>{keys.rename}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem
        disabledWhy={problem}
        onClick={() => store.convertScript(id, code ? "blocks" : "code")}
      >
        {code ? <RiPuzzleLine /> : <RiCodeLine />} Open as {code ? "Blocks" : "Code"}
      </ContextMenuItem>
      {extra}
      <MoveToFolder id={id} name={`${name}.ts`} current={folder} />
      <ContextMenuItem onClick={() => void navigator.clipboard.writeText(`${name}.ts`)}>
        <RiFileCopyLine /> Copy Name
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onClick={() => deleteFiles([id])}>
        <RiDeleteBinLine /> Delete Script
        <ContextMenuShortcut>Delete</ContextMenuShortcut>
      </ContextMenuItem>
    </>
  );
}

export function RenameInput({
  name,
  problem,
  onDone,
}: {
  name: string;
  problem: (name: string) => string | undefined;
  onDone: (name: string | null) => void;
}) {
  return (
    <InlineRename value={name} problem={problem} onCommit={onDone} onCancel={() => onDone(null)} />
  );
}
