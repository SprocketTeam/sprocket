import {
  RiAddBoxLine,
  RiBox3Line,
  RiBrushLine,
  RiDeleteBinLine,
  RiDownloadLine,
  RiEditLine,
  RiEyeLine,
  RiFileCopy2Line,
  RiFileCopyLine,
  RiFolderAddLine,
  RiFolderOpenLine,
  RiImageAddLine,
  RiScissorsCutLine,
  RiUserSmileLine,
} from "@remixicon/react";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
} from "@sprocket/ui/chrome/context-menu";
import { projectPrefabWord, projectSceneWord } from "../../../project/appProject.ts";
import { assetRef, findAsset, isImage, isSound } from "../../../project/assets.ts";
import { addPrefabFromBackpack } from "../../../project/backpackNodes.ts";
import { getBackpack, isNodeItem } from "../../../project/backpackStore.ts";
import { findFolder, placeOf } from "../../../project/folders.ts";
import { findFile, isPrefab, locateNode } from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { SceneMenuItems } from "../../scene/SceneMenu.tsx";
import { pickImages } from "../../projects/images.ts";
import { deleteFiles, deleteFromBackpack } from "../../shell/deleteFiles.ts";
import { openSlicer } from "../../shell/dock/dock.ts";
import { useRowKeys } from "../../../ui/rowKeys.ts";
import { MoveToFolder, ScriptFileMenuItems } from "../fileParts.tsx";
import { ClipboardItems } from "../hierarchy/FilesMenuParts.tsx";
import { openPreview } from "../preview.ts";
import { downloadAsset, duplicateAsset } from "./assetFiles.ts";
import type { AssetsContext } from "./assetsContext.ts";
import { openAsset } from "./openAsset.ts";

/** Cut, Copy, and Paste of one item. A folder takes what's pasted on it. */
function ItemClipboard({ ctx, id, folder }: { ctx: AssetsContext; id: string; folder?: string }) {
  return (
    <ClipboardItems
      onCut={() => store.cutFiles([id])}
      onCopy={() => store.copyFiles([id])}
      onPaste={() => ctx.paste(folder)}
    />
  );
}

/** The right-click menu of one item. */
export function ItemMenu({
  ctx,
  id,
  newFolder,
}: {
  ctx: AssetsContext;
  id: string;
  newFolder: (parent?: string) => void;
}) {
  const keys = useRowKeys();
  const { project } = ctx;
  const scene = project.scenes.find((s) => s.id === id);
  const file = findFile(project, id);
  if (findFolder(project, id)) return <FolderMenu ctx={ctx} id={id} newFolder={newFolder} />;
  if (scene) {
    const { name, folder } = scene;
    return (
      <ContextMenuContent className="min-w-52">
        {ctx.place !== id && !!ctx.counts.get(id) && (
          <>
            <ContextMenuItem onClick={() => ctx.go(id)}>
              <RiFolderOpenLine /> Open Folder
              {!isPrefab(project, scene) && <ContextMenuShortcut>{keys.open}</ContextMenuShortcut>}
            </ContextMenuItem>
            <ContextMenuSeparator />
          </>
        )}
        <SceneMenuItems
          scene={scene}
          inAssets
          onRename={() => ctx.setRenaming(id)}
          extra={
            <>
              <ItemClipboard ctx={ctx} id={id} />
              <MoveToFolder id={id} name={name} current={placeOf(project, folder)} />
            </>
          }
        />
      </ContextMenuContent>
    );
  }
  if (file)
    return (
      <ContextMenuContent className="min-w-52">
        <ScriptFileMenuItems
          id={id}
          name={file.name}
          isMain={id === ctx.mainFileId}
          folder={placeOf(project, file.folder)}
          onRename={() => ctx.setRenaming(id)}
          extra={<ItemClipboard ctx={ctx} id={id} />}
        />
      </ContextMenuContent>
    );
  return findAsset(project, id) ? (
    <UploadMenu ctx={ctx} id={id} />
  ) : (
    <PackedMenu ctx={ctx} id={id} />
  );
}

function FolderMenu({
  ctx,
  id,
  newFolder,
}: {
  ctx: AssetsContext;
  id: string;
  newFolder: (parent?: string) => void;
}) {
  const keys = useRowKeys();
  const { project, go, setRenaming } = ctx;
  const folder = findFolder(project, id)!;
  return (
    <ContextMenuContent className="min-w-52">
      <ContextMenuItem onClick={() => go(folder.id)}>
        <RiFolderOpenLine /> Open
        <ContextMenuShortcut>{keys.open}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem onClick={() => newFolder(folder.id)}>
        <RiFolderAddLine /> New Folder
      </ContextMenuItem>
      <ContextMenuItem onClick={() => void pickImages(folder.id)}>
        <RiImageAddLine /> Upload Files
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onClick={() => setRenaming(folder.id)}>
        <RiEditLine /> Rename
        <ContextMenuShortcut>{keys.rename}</ContextMenuShortcut>
      </ContextMenuItem>
      <ItemClipboard ctx={ctx} id={folder.id} folder={folder.id} />
      <MoveToFolder id={folder.id} name={folder.name} current={placeOf(project, folder.parent)} />
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onClick={() => deleteFiles([folder.id])}>
        <RiDeleteBinLine /> Delete Folder
        <ContextMenuShortcut>Delete</ContextMenuShortcut>
      </ContextMenuItem>
    </ContextMenuContent>
  );
}

function UploadMenu({ ctx, id }: { ctx: AssetsContext; id: string }) {
  const keys = useRowKeys();
  const { setRenaming } = ctx;
  const asset = findAsset(ctx.project, id)!;
  const kind = isImage(asset) ? "Image" : isSound(asset) ? "Sound" : "Font";
  const sprite = useStudio((s) => {
    const node = locateNode(s.project, s.selectedId)?.node;
    return node?.type === "Sprite" ? node : undefined;
  });
  return (
    <ContextMenuContent className="min-w-52">
      {isImage(asset) ? (
        <>
          <ContextMenuItem
            disabledWhy={sprite ? undefined : "Select a sprite first."}
            onClick={() => sprite && store.setProp(sprite.id, "image", assetRef(asset.id))}
          >
            <RiUserSmileLine /> {sprite ? `Use on ${sprite.name}` : "Use on Selected Sprite"}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => openAsset(ctx, asset.id)}>
            <RiBrushLine /> Edit in Sprite Editor
            <ContextMenuShortcut>{keys.open}</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem onClick={() => openPreview({ kind: "asset", id: asset.id })}>
            <RiEyeLine /> Preview
          </ContextMenuItem>
          <ContextMenuItem onClick={() => openSlicer(asset.id)}>
            <RiScissorsCutLine /> Slice into Frames
          </ContextMenuItem>
          <ContextMenuSeparator />
        </>
      ) : (
        <>
          <ContextMenuItem onClick={() => openAsset(ctx, id)}>
            <RiEyeLine /> Preview
            <ContextMenuShortcut>{keys.open}</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuSeparator />
        </>
      )}
      <ContextMenuItem onClick={() => setRenaming(asset.id)}>
        <RiEditLine /> Rename
        <ContextMenuShortcut>{keys.rename}</ContextMenuShortcut>
      </ContextMenuItem>
      <ItemClipboard ctx={ctx} id={asset.id} />
      <ContextMenuItem onClick={() => void duplicateAsset(asset)}>
        <RiFileCopy2Line /> Duplicate
      </ContextMenuItem>
      <MoveToFolder id={asset.id} name={asset.name} current={placeOf(ctx.project, asset.folder)} />
      <ContextMenuItem onClick={() => void navigator.clipboard.writeText(asset.name)}>
        <RiFileCopyLine /> Copy Name
      </ContextMenuItem>
      <ContextMenuItem onClick={() => void downloadAsset(asset)}>
        <RiDownloadLine /> Download
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onClick={() => deleteFiles([asset.id])}>
        <RiDeleteBinLine /> Delete {kind}…<ContextMenuShortcut>Delete</ContextMenuShortcut>
      </ContextMenuItem>
    </ContextMenuContent>
  );
}

function PackedMenu({ ctx, id }: { ctx: AssetsContext; id: string }) {
  const keys = useRowKeys();
  const { setRenaming } = ctx;
  const item = getBackpack().find((packed) => packed.id === id);
  if (!item) return null;
  return (
    <ContextMenuContent className="min-w-52">
      {isNodeItem(item) && (
        <>
          <ContextMenuItem onClick={() => openAsset(ctx, item.id)}>
            <RiAddBoxLine /> Add to {projectSceneWord(ctx.project, { capital: true })}
            <ContextMenuShortcut>{keys.open}</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem onClick={() => void addPrefabFromBackpack(item.id)}>
            <RiBox3Line /> Add to {projectPrefabWord(ctx.project, { plural: true, capital: true })}
          </ContextMenuItem>
          <ContextMenuSeparator />
        </>
      )}
      <ContextMenuItem onClick={() => setRenaming(item.id)}>
        <RiEditLine /> Rename
        <ContextMenuShortcut>{keys.rename}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onClick={() => deleteFromBackpack([item.id])}>
        <RiDeleteBinLine /> Delete…
        <ContextMenuShortcut>Delete</ContextMenuShortcut>
      </ContextMenuItem>
    </ContextMenuContent>
  );
}
