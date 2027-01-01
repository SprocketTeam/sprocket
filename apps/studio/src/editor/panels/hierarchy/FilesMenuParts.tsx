import {
  RiClipboardLine,
  RiFileAddLine,
  RiFileCopyLine,
  RiFileCodeLine,
  RiFolderAddLine,
  RiFunctionAddLine,
  RiImageAddLine,
  RiPaintBrushLine,
  RiSettingsLine,
  RiScissorsCutLine,
} from "@remixicon/react";
import {
  ContextMenuItem,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { projectSceneWord } from "../../../project/appProject.ts";
import type { ScriptKind } from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { useSetting } from "../../../settings.ts";
import { pickImages } from "../../projects/images.ts";
import { shortcut } from "../../shell/commands.ts";
import { renameNew } from "./filesModel.ts";
import { ViewMenu } from "./ViewMenu.tsx";

export const FilesViewMenu = () => <ViewMenu shown={[["files.showHidden", "Hidden Files"]]} />;

/** The New items every file menu shares: Files' and Assets' empty space and a folder's menu. */
export function NewItems({
  folder,
  onOpen,
  onAdded = renameNew,
  inBackpack,
}: {
  folder?: string;
  onOpen?: () => void;
  onAdded?: (id: string) => void;
  inBackpack?: boolean;
}) {
  const word = useStudio((s) => projectSceneWord(s.project, { capital: true }));
  const kind = useSetting("files.newScripts");
  const other: ScriptKind = kind === "code" ? "blocks" : "code";
  const noNew = inBackpack ? "The Backpack only holds saved items." : undefined;
  const add = (id: string | undefined) => {
    if (!id) return;
    onOpen?.();
    onAdded(id);
  };
  return (
    <>
      <ContextMenuSub>
        <ContextMenuSubTrigger disabledWhy={noNew}>
          <RiFileAddLine /> New File
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="min-w-44">
          <ContextMenuItem onClick={() => add(store.addFile(folder))}>
            <RiFileAddLine /> Script
          </ContextMenuItem>
          <ContextMenuItem onClick={() => add(store.addFile(folder, other))}>
            <RiFileCodeLine /> {other === "code" ? "Code Script" : "Blocks Script"}
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              const id = store.addScene();
              if (id && folder !== undefined) {
                const name = store.state.project.scenes.find((s) => s.id === id)?.name ?? word;
                store.moveToFolder(id, { folder }, name);
              }
              add(id);
            }}
          >
            <RiFunctionAddLine /> {word}
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              const id = store.addStyle({ folder });
              store.inspectStyle(id);
              onOpen?.();
              renameNew(id);
            }}
          >
            <RiPaintBrushLine /> Style
          </ContextMenuItem>
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuItem disabledWhy={noNew} onClick={() => add(store.addFolder(folder))}>
        <RiFolderAddLine /> New Folder
      </ContextMenuItem>
      <ContextMenuItem
        disabledWhy={noNew}
        onClick={() => {
          onOpen?.();
          void pickImages(folder);
        }}
      >
        <RiImageAddLine /> Upload Files
      </ContextMenuItem>
    </>
  );
}

export function ProjectSettingsItem() {
  return (
    <ContextMenuItem onClick={() => store.inspectProject()}>
      <RiSettingsLine /> Project Settings
    </ContextMenuItem>
  );
}

export function ClipboardItems({
  count = 1,
  onCut,
  onCopy,
  onPaste,
  noCut,
  noCopy,
}: {
  count?: number;
  onCut?: () => void;
  onCopy?: () => void;
  onPaste: () => void;
  noCut?: boolean;
  noCopy?: boolean;
}) {
  const many = count > 1;
  return (
    <>
      {onCut && (
        <ContextMenuItem disabledWhy={noCut ? "This can't be cut" : undefined} onClick={onCut}>
          <RiScissorsCutLine /> {many ? `Cut ${count} Items` : "Cut"}
          <ContextMenuShortcut>{shortcut("Mod+X")}</ContextMenuShortcut>
        </ContextMenuItem>
      )}
      {onCopy && (
        <ContextMenuItem disabledWhy={noCopy ? "This can't be copied" : undefined} onClick={onCopy}>
          <RiFileCopyLine /> {many ? `Copy ${count} Items` : "Copy"}
          <ContextMenuShortcut>{shortcut("Mod+C")}</ContextMenuShortcut>
        </ContextMenuItem>
      )}
      <ContextMenuItem
        disabledWhy={!store.canPasteFiles ? "Copy or cut a file first" : undefined}
        onClick={onPaste}
      >
        <RiClipboardLine /> Paste
        <ContextMenuShortcut>{shortcut("Mod+V")}</ContextMenuShortcut>
      </ContextMenuItem>
    </>
  );
}
