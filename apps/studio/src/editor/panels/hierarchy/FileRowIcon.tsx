import {
  RiBracesLine,
  RiFileCodeLine,
  RiFolder3Line,
  RiFolderOpenLine,
  RiFontSize,
  RiPaintBrushLine,
  RiVolumeUpLine,
} from "@remixicon/react";
import { assetRef } from "../../../project/assets.ts";
import type { FileRow } from "../../../project/folders.ts";
import { sceneKind } from "../../../project/model.ts";
import { AssetImg } from "../../../ui/AssetImg.tsx";
import { SceneIcon } from "../../scene/NodeIcon.tsx";

export function FileRowIcon({ row }: { row: FileRow }) {
  switch (row.kind) {
    case "folder":
    case "bases":
    case "base":
      return row.open ? (
        <RiFolderOpenLine className="size-3.5 shrink-0 text-muted-fg" />
      ) : (
        <RiFolder3Line className="size-3.5 shrink-0 text-muted-fg" />
      );
    case "scene":
    case "builtIn":
      return <SceneIcon type={sceneKind(row.scene)} />;
    case "file":
    case "baseScript":
      return <RiFileCodeLine className="size-3.5 shrink-0 text-info" />;
    case "style":
      return <RiPaintBrushLine className="size-3.5 shrink-0 text-success" />;
    case "manifest":
      return <RiBracesLine className="size-3.5 shrink-0 text-warning" />;
    case "sound":
      return <RiVolumeUpLine className="size-3.5 shrink-0 text-muted-fg" />;
    case "font":
      return <RiFontSize className="size-3.5 shrink-0 text-muted-fg" />;
    case "image":
      return (
        <AssetImg
          src={assetRef(row.id)}
          alt=""
          draggable={false}
          className="size-3.5 shrink-0 rounded-sm object-contain"
        />
      );
  }
}
