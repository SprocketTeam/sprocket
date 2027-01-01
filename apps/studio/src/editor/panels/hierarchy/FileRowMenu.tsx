import { deleteFiles } from "../../shell/deleteFiles.ts";
import { RiDeleteBinLine, RiEditLine, RiFileCopyLine, RiFolderOpenLine } from "@remixicon/react";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
} from "@sprocket/ui/chrome/context-menu";
import type { FileRow } from "../../../project/folders.ts";
import { SceneMenu } from "../../scene/SceneMenu.tsx";
import { revealInAssets } from "../../scene/sceneMenu.ts";
import { useRowKeys } from "../../../ui/rowKeys.ts";
import { MoveToFolder, ScriptFileMenuItems } from "../fileParts.tsx";
import { ClipboardItems, FilesViewMenu, NewItems } from "./FilesMenuParts.tsx";
import { isItem, nameOf } from "./filesModel.ts";

export function FileRowMenu({
  row,
  group,
  main,
  onRename,
  onOpenFolder,
  onRemoveRows,
  onCut,
  onCopy,
  onPaste,
}: {
  row: FileRow;
  group: FileRow[];
  main: string | undefined;
  onRename: () => void;
  onOpenFolder: () => void;
  onRemoveRows: (rows: FileRow[]) => void;
  onCut: (rows: FileRow[]) => void;
  onCopy: (rows: FileRow[]) => void;
  onPaste: () => void;
}) {
  const keys = useRowKeys();
  const name = nameOf(row);
  const one = [row];
  if (group.length > 1) {
    const doable = group.filter(isItem);
    const items = group.filter(isItem);
    const places = new Set(items.map((r) => r.parent));
    return (
      <ContextMenuContent className="min-w-52">
        <ClipboardItems
          count={items.length}
          noCut={!items.length}
          noCopy={!items.length}
          onCut={() => onCut(group)}
          onCopy={() => onCopy(group)}
          onPaste={onPaste}
        />
        <MoveToFolder
          id={items[0]?.id ?? row.id}
          name={name}
          current={places.size === 1 ? [...places][0] : ""}
          items={items.map((r) => ({ id: r.id, name: nameOf(r) }))}
        />
        <ContextMenuSeparator />
        <ContextMenuItem
          onClick={() => void navigator.clipboard.writeText(group.map(nameOf).join("\n"))}
        >
          <RiFileCopyLine /> Copy {group.length} Names
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          variant="destructive"
          disabledWhy={!doable.length ? "This can't be deleted" : undefined}
          onClick={() => onRemoveRows(group)}
        >
          <RiDeleteBinLine /> Delete {doable.length} Items
          <ContextMenuShortcut>Delete</ContextMenuShortcut>
        </ContextMenuItem>
      </ContextMenuContent>
    );
  }
  switch (row.kind) {
    case "folder":
      return (
        <ContextMenuContent className="min-w-52">
          <NewItems folder={row.id} onOpen={() => onOpenFolder()} />
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => onRename()}>
            <RiEditLine /> Rename
            <ContextMenuShortcut>{keys.rename}</ContextMenuShortcut>
          </ContextMenuItem>
          <ClipboardItems onCut={() => onCut(one)} onCopy={() => onCopy(one)} onPaste={onPaste} />
          <MoveToFolder id={row.id} name={name} current={row.parent} />
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" onClick={() => deleteFiles([row.id])}>
            <RiDeleteBinLine /> Delete Folder
            <ContextMenuShortcut>Delete</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      );
    case "builtIn":
      return (
        <SceneMenu
          scene={row.scene}
          inAssets
          onRename={onRename}
          extra={
            <>
              <ContextMenuSeparator />
              <FilesViewMenu />
            </>
          }
        />
      );
    case "scene":
      return (
        <SceneMenu
          scene={row.scene}
          inAssets
          onRename={() => onRename()}
          extra={
            <>
              <ClipboardItems
                onCut={() => onCut(one)}
                onCopy={() => onCopy(one)}
                onPaste={onPaste}
              />
              <MoveToFolder id={row.id} name={name} current={row.parent} />
            </>
          }
        />
      );
    case "file":
      return (
        <ContextMenuContent className="min-w-52">
          <ScriptFileMenuItems
            id={row.id}
            name={row.file.name}
            isMain={row.id === main}
            folder={row.parent}
            onRename={() => onRename()}
            extra={
              <ClipboardItems
                onCut={() => onCut(one)}
                onCopy={() => onCopy(one)}
                onPaste={onPaste}
              />
            }
          />
        </ContextMenuContent>
      );
    case "style":
      return (
        <ContextMenuContent className="min-w-52">
          <ContextMenuItem onClick={() => onRename()}>
            <RiEditLine /> Rename
            <ContextMenuShortcut>{keys.rename}</ContextMenuShortcut>
          </ContextMenuItem>
          <ClipboardItems onCut={() => onCut(one)} onCopy={() => onCopy(one)} onPaste={onPaste} />
          <MoveToFolder id={row.id} name={name} current={row.parent} />
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" onClick={() => onRemoveRows(one)}>
            <RiDeleteBinLine /> Delete Style
            <ContextMenuShortcut>Delete</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      );
    case "image":
    case "sound":
    case "font":
      return (
        <ContextMenuContent className="min-w-52">
          <ContextMenuItem onClick={() => revealInAssets(row.id)}>
            <RiFolderOpenLine /> Reveal in Assets
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => onRename()}>
            <RiEditLine /> Rename
            <ContextMenuShortcut>{keys.rename}</ContextMenuShortcut>
          </ContextMenuItem>
          <ClipboardItems onCut={() => onCut(one)} onCopy={() => onCopy(one)} onPaste={onPaste} />
          <MoveToFolder id={row.id} name={name} current={row.parent} />
          <ContextMenuItem onClick={() => void navigator.clipboard.writeText(name)}>
            <RiFileCopyLine /> Copy Name
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" onClick={() => onRemoveRows(one)}>
            <RiDeleteBinLine /> Delete {{ image: "Image", sound: "Sound", font: "Font" }[row.kind]}
            <ContextMenuShortcut>Delete</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      );
    default:
      return (
        <ContextMenuContent className="min-w-52">
          <FilesViewMenu />
        </ContextMenuContent>
      );
  }
}
