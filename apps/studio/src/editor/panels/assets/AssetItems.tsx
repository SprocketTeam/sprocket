import {
  RiBriefcase4Line,
  RiFileCodeLine,
  RiFolder3Line,
  RiFontSize,
  RiPuzzleLine,
  RiVolumeUpLine,
} from "@remixicon/react";
import { Badge } from "@sprocket/ui/chrome/badge";
import { cn } from "@sprocket/ui/lib/utils";
import {
  ASSET_DRAG_TYPE,
  assetNameProblem,
  assetRef,
  formatSize,
  isFont,
  isSound,
} from "../../../project/assets.ts";
import { BACKPACK_DRAG_TYPE } from "../../../project/backpackNodes.ts";
import {
  BACKPACK_FULL,
  isNodeItem,
  renameInBackpack,
  type BackpackItem,
} from "../../../project/backpackStore.ts";
import { folderNameProblem, placeOf } from "../../../project/folders.ts";
import {
  isMainScene,
  isPrefab,
  sceneKind,
  sceneNameProblem,
  scriptNameProblem,
  type Asset,
  type Folder,
  type Scene,
  type ScriptRef,
} from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import { AssetImg } from "../../../ui/AssetImg.tsx";
import { carryProps } from "../../../ui/carryProps.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { SoundPreviewButton } from "../../../ui/SoundPreviewButton.tsx";
import { NodeIcon, SceneIcon } from "../../scene/NodeIcon.tsx";
import { PrefabMark } from "../../scene/PrefabBar.tsx";
import { notify } from "../../shell/notifications.ts";
import { AssetItem } from "./AssetItem.tsx";
import type { AssetsContext } from "./assetsContext.ts";
import { openAsset } from "./openAsset.ts";
import { BACKPACK } from "./places.ts";
import { SoundMeta } from "./SoundMeta.tsx";
import { whereNote } from "./whereNote.tsx";

const CORNER = "absolute top-1.5 right-1.5";

const count = (text: React.ReactNode, className?: string) => (
  <span className={cn("shrink-0 text-2xs text-muted-fg tabular-nums", className)}>{text}</span>
);

const mainBadge = (grid: boolean) => (
  <Badge variant="secondary" className={cn("h-4 px-1 text-2xs", grid ? CORNER : "ml-auto")}>
    Main
  </Badge>
);

export function BackpackFolderItem({ ctx }: { ctx: AssetsContext }) {
  const { grid, go, dnd } = ctx;
  return (
    <AssetItem
      ctx={ctx}
      id={BACKPACK}
      name="Backpack"
      markId={`item:${BACKPACK}`}
      onOpen={() => go(BACKPACK)}
      {...dnd.placeDrop(`item:${BACKPACK}`, BACKPACK)}
      art={
        <RiBriefcase4Line className={cn("shrink-0 text-muted-fg", grid ? "size-10" : "size-3.5")} />
      }
    />
  );
}

export function BackpackEntry({ ctx, item }: { ctx: AssetsContext; item: BackpackItem }) {
  const { grid, renaming } = ctx;
  const node = isNodeItem(item);
  return (
    <AssetItem
      ctx={ctx}
      id={item.id}
      name={item.name}
      rename={{
        problem: (name) => (name.trim() ? undefined : "Enter a name."),
        save: (name) => {
          if (!renameInBackpack(item.id, name)) notify({ ...BACKPACK_FULL, kind: "warning" });
        },
      }}
      onOpen={() => openAsset(ctx, item.id)}
      {...carryProps({
        disabled: !node || renaming === item.id,
        fill: (data) => {
          data.effectAllowed = "copy";
          data.setData(BACKPACK_DRAG_TYPE, item.id);
        },
      })}
      art={
        node ? (
          <NodeIcon type={item.node.type} className={grid ? "size-7" : undefined} />
        ) : (
          <RiPuzzleLine
            aria-hidden
            className={cn("shrink-0 text-muted-fg", grid ? "size-7" : "size-3.5")}
          />
        )
      }
    />
  );
}

export function FolderItem({ ctx, folder }: { ctx: AssetsContext; folder: Folder }) {
  const { project, grid, renaming, dnd, counts } = ctx;
  const { id, name, parent } = folder;
  const where = whereNote(ctx, parent);
  return (
    <AssetItem
      ctx={ctx}
      id={id}
      name={name}
      rename={{
        problem: (next) => folderNameProblem(store.state.project, id, parent, next),
        save: (next) => store.renameFolder(id, next),
      }}
      onOpen={() => openAsset(ctx, id)}
      {...dnd.dragProps(id, renaming === id)}
      {...dnd.dropProps(id, placeOf(project, parent), true)}
      art={
        <RiFolder3Line className={cn("shrink-0 text-muted-fg", grid ? "size-10" : "size-3.5")} />
      }
      note={where}
      end={!where && count(counts.get(id) ?? 0, "ml-auto")}
    />
  );
}

/** A scene with subscenes or files in it opens like a folder, unless it's a prefab; `self` is that scene, listed inside it. */
export function SceneItem({
  ctx,
  scene,
  self,
}: {
  ctx: AssetsContext;
  scene: Scene;
  self?: boolean;
}) {
  const { project, grid, renaming, sceneId, dnd, counts } = ctx;
  const { id, name } = scene;
  const current = id === sceneId;
  const isMain = isMainScene(project, id);
  const prefab = isPrefab(project, scene);
  const inside = self ? 0 : (counts.get(id) ?? 0);
  return (
    <AssetItem
      ctx={ctx}
      id={id}
      name={name}
      aria-current={current || undefined}
      className={cn(current && "font-medium")}
      rename={{
        problem: (next) => sceneNameProblem(store.state.project, id, next),
        save: (next) => store.renameScene(id, next),
      }}
      onOpen={() => openAsset(ctx, id)}
      {...dnd.dragProps(id, renaming === id)}
      {...dnd.dropProps(id, scene.parent ?? placeOf(project, scene.folder), "items")}
      art={<SceneIcon type={sceneKind(scene)} className={grid ? "size-7" : undefined} />}
      corner={
        <>
          {grid && inside > 0 && count(inside, "absolute top-1.5 left-1.5")}
          {prefab && <PrefabMark className={grid ? `${CORNER} size-3.5` : undefined} />}
          {grid && isMain && mainBadge(grid)}
        </>
      }
      note={whereNote(ctx, scene.parent ?? scene.folder)}
      end={
        <>
          {isMain && mainBadge(grid)}
          {inside > 0 && count(inside, isMain ? undefined : "ml-auto")}
        </>
      }
    />
  );
}

export function ScriptItem({
  ctx,
  scriptRef: { scene, node, script, file, base },
}: {
  ctx: AssetsContext;
  scriptRef: ScriptRef;
}) {
  const { project, grid, renaming, mainFileId, dnd } = ctx;
  const { id, name } = script;
  const where = file
    ? undefined
    : base
      ? `every ${base}`
      : `${node.name}${scene.name ? ` (${scene.name})` : ""}`;
  const item = (
    <AssetItem
      ctx={ctx}
      id={id}
      name={name}
      shownName={`${name}.ts`}
      mono
      rename={
        file && {
          problem: (next) => scriptNameProblem(store.state.project, id, next),
          save: (next) => store.renameScript(id, next),
        }
      }
      onOpen={() => openAsset(ctx, id)}
      {...(file && dnd.dragProps(id, renaming === id))}
      {...(file && dnd.dropProps(id, placeOf(project, file.folder), false))}
      art={<RiFileCodeLine className={cn("shrink-0 text-info", grid ? "size-7" : "size-3.5")} />}
      corner={file && id === mainFileId && mainBadge(grid)}
      note={file && whereNote(ctx, file.folder)}
      end={where && <span className="ml-auto truncate text-2xs text-muted-fg">{where}</span>}
    />
  );
  return grid && where ? <Hint label={where}>{item}</Hint> : item;
}

/** An image, a sound, or a font. */
export function UploadItem({ ctx, asset }: { ctx: AssetsContext; asset: Asset }) {
  const { project, grid, renaming, dnd } = ctx;
  const { id, name } = asset;
  const sound = isSound(asset);
  const Icon = sound ? RiVolumeUpLine : RiFontSize;
  return (
    <AssetItem
      ctx={ctx}
      id={id}
      name={name}
      rename={{
        problem: (next) => assetNameProblem(store.state.project, id, next),
        save: (next) => store.renameAsset(id, next),
      }}
      onOpen={() => openAsset(ctx, id)}
      {...dnd.dragProps(id, renaming === id, (data) => {
        data.setData(ASSET_DRAG_TYPE, id);
        data.setData("text/plain", assetRef(id));
      })}
      {...dnd.dropProps(id, placeOf(project, asset.folder), false)}
      art={
        sound || isFont(asset) ? (
          <>
            <Icon className={cn("shrink-0 text-muted-fg", grid ? "size-6" : "size-4")} />
            {sound && grid && (
              <SoundPreviewButton
                id={id}
                size="icon-sm"
                className="absolute right-1 bottom-1 bg-background/80 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 focus-visible:opacity-100"
              />
            )}
          </>
        ) : (
          <AssetImg
            src={assetRef(id)}
            alt=""
            draggable={false}
            className={
              grid ? "size-full object-contain" : "size-4 shrink-0 rounded-sm object-contain"
            }
          />
        )
      }
      note={
        <>
          {whereNote(ctx, asset.folder)}
          {sound && grid && <SoundMeta asset={asset} grid />}
        </>
      }
      end={
        sound ? (
          <>
            <SoundPreviewButton
              id={id}
              className="ml-auto opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 focus-visible:opacity-100"
            />
            <SoundMeta asset={asset} />
          </>
        ) : (
          count(formatSize(asset.size), "ml-auto pl-1")
        )
      }
    />
  );
}
